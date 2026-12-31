#!/usr/bin/env node
/**
 * Plugin Manager CLI Handler
 * Executed via: npx total-recall plugin-manager <subcommand>
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { liveDependencyInventory } from "./dependency-inventory.mjs";
import { finalizeDependency, migrateDependency } from "./dependency-migration.mjs";
import { creationArgs, supportsManagedLifecycle, resumePrivateArgs } from "./repository-init.mjs";
import { auditAllPluginLifecycles, auditLifecycleCheckout, formatLifecycleReport } from "./lifecycle-audit.mjs";
import { inspectAppBricks, scaffoldApp, upgradeAppBricks } from "./app-scaffold.mjs";
import { discoverUnifiedPlugins, formatDiscoveryReport } from "./discovery.mjs";
import { liveCompositionPreview } from "./composition-preview.mjs";
import { formatPublishReport, publishModelAPlugin } from "./publish-model-a.mjs";
import { auditAllPreviewStatic, auditPreviewStatic, createDevPreviewServer, resolvePreviewTarget } from "./dev-preview.mjs";
import {
  getWorkflowHome,
  listWorkflowHomes,
  removeWorkflowHome,
  upsertWorkflowHome,
} from "./workflow-homes.mjs";
import {
  auditAllPluginVisibilities,
  auditVisibilityCheckout,
  formatVisibilityReport,
  setPluginVisibility,
  verifyGithubIdentity,
} from "./visibility-audit.mjs";

const DELEGATED = [
  "list", "library", "chunks", "refresh", "info", "available", "peers",
  "update", "install", "remove", "share", "unshare",
  "monetize", "license", "on", "off", "on-use",
  "vendor", "bricks", "copies", "replacements"
];

function delegateToCorePlugin(sub, rest) {
  try {
    execFileSync("total-recall", ["plugin", sub, ...rest], { stdio: "inherit" });
  } catch (err) {
    process.exitCode = typeof err?.status === "number" ? err.status : 1;
  }
}

function extractSkillVersion(markdown) {
  if (typeof markdown !== "string") return null;
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const block = match[1];
  const metaMatch = block.match(/^\s*metadata\s*:\s*\r?\n((?:[ \t]+.+\r?\n?)*)/m);
  if (metaMatch) {
    const nested = metaMatch[1].match(/^\s+version\s*:\s*["']?([^"'\r\n]+)["']?/m);
    if (nested?.[1]?.trim()) return nested[1].trim();
  }
  const top = block.match(/^version\s*:\s*["']?([^"'\r\n]+)["']?/m);
  return top?.[1]?.trim() || null;
}

function readSkillAudit(strict = false) {
  const pluginsDir = path.join(os.homedir(), ".agent", "skills", "total-recall", "plugins");
  const missing = [];
  const stale = [];
  let total = 0;

  if (fs.existsSync(pluginsDir)) {
    for (const name of fs.readdirSync(pluginsDir).filter((n) => !n.startsWith(".")).sort()) {
      const full = path.join(pluginsDir, name);
      if (!fs.statSync(full).isDirectory()) continue;
      const manifestPath = path.join(full, "plugin.json");
      if (!fs.existsSync(manifestPath)) continue;
      total++;
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      const hasSkillsArr = Array.isArray(manifest.skills) && manifest.skills.length > 0;
      const missingSkillFiles = [];
      let skillCorpus = "";
      let versionMismatch = null;

      if (hasSkillsArr) {
        for (const s of manifest.skills) {
          if (!s || !s.path) {
            missingSkillFiles.push((s && s.id) || "(unnamed)");
            continue;
          }
          const p = path.join(full, s.path);
          if (!fs.existsSync(p)) {
            missingSkillFiles.push(s.id || s.path);
            continue;
          }
          try {
            const content = fs.readFileSync(p, "utf8");
            skillCorpus += content + "\n";
            const refDir = path.join(path.dirname(p), "references");
            if (fs.existsSync(refDir) && fs.statSync(refDir).isDirectory()) {
              for (const refFile of fs.readdirSync(refDir).filter((f) => f.endsWith(".md"))) {
                skillCorpus += fs.readFileSync(path.join(refDir, refFile), "utf8") + "\n";
              }
            }
            if (s.id === manifest.id && manifest.version) {
              const sv = extractSkillVersion(content);
              if (sv && String(sv) !== String(manifest.version)) {
                versionMismatch = { skill: sv, manifest: String(manifest.version) };
              }
            }
          } catch {
            missingSkillFiles.push(s.id || s.path);
          }
        }
      }

      const hasSkillFile = hasSkillsArr && missingSkillFiles.length === 0;
      const subcommands = Array.isArray(manifest.cli?.subcommands) ? manifest.cli.subcommands : [];
      const undocumentedSubcommands = hasSkillFile
        ? subcommands
            .filter((sub) => typeof sub?.name === "string" && sub.name.trim() && sub.hidden !== true)
            .map((sub) => sub.name.trim())
            .filter((subName) => {
              const escaped = subName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
              return !new RegExp(`(?:^|[^a-zA-Z0-9_-])${escaped}(?=$|[^a-zA-Z0-9_-])`).test(skillCorpus);
            })
        : [];

      const id = manifest.id || name;
      if (!hasSkillsArr || !hasSkillFile) {
        missing.push({ id, hasSkillsArr, hasSkillFile, missingSkillFiles });
      } else if (versionMismatch || undocumentedSubcommands.length > 0) {
        stale.push({ id, versionMismatch, undocumentedSubcommands });
      }
    }
  }

  const ok = missing.length === 0 && (!strict || stale.length === 0);
  return { ok, total, compliant: total - missing.length, missing, staleCount: stale.length, stale };
}

function auditSkills(args) {
  const json = args.includes("--json");
  const report = readSkillAudit(args.includes("--strict"));
  const { ok, total, missing, stale } = report;
  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Plugin skill audit: ${report.compliant}/${report.total} compliant${stale.length ? ` (${stale.length} with skill drift)` : ""}`);
    for (const item of missing) {
      const files = item.missingSkillFiles && item.missingSkillFiles.length
        ? ` missing=[${item.missingSkillFiles.join(", ")}]`
        : "";
      console.log(`  - ${item.id}: manifest.skills=${item.hasSkillsArr} SKILL.md=${item.hasSkillFile}${files}`);
    }
    for (const item of stale) {
      const notes = [];
      if (item.versionMismatch) notes.push(`version skill=${item.versionMismatch.skill} != manifest=${item.versionMismatch.manifest}`);
      if (item.undocumentedSubcommands.length) notes.push(`undocumented=[${item.undocumentedSubcommands.join(", ")}]`);
      console.log(`  ~ ${item.id}: ${notes.join("; ")}`);
    }
  }
  if (!ok) process.exitCode = 1;
}

const DEPENDENCY_OPTIONS = {
  json: { type: "boolean" },
  help: { type: "boolean", short: "h" },
};

function dependencyResult(values, data, lines) {
  if (process.env.TR_PLUGIN_COMMAND_MODE === "composable") return { data };
  console.log(values.json ? JSON.stringify(data, null, 2) : lines.join("\n"));
}

function dependencyFailure(args, error) {
  if (process.env.TR_PLUGIN_COMMAND_MODE === "composable") throw error;
  process.exitCode = 1;
  if (args.includes("--json")) console.log(JSON.stringify({ ok: false, error: error.message }));
  else console.error(`Plugin Manager: ${error.message}`);
}

function auditDependencies(args) {
  try {
    const { values } = parseArgs({ args, options: DEPENDENCY_OPTIONS });
    if (values.help) return console.log("Usage: total-recall plugin-manager dependency-audit [--json]");
    const report = liveDependencyInventory();
    const duplicates = new Set(report.groups.filter(({ duplicated }) => duplicated).map(({ version }) => version));
    const owners = report.owners.map((owner) => {
      const layout = owner.installed?.layout ?? owner.status;
      const version = owner.installed?.version ?? "missing";
      const repeated = duplicates.has(version) ? " (multiple physical targets)" : "";
      return `  ${owner.id}: ${layout} | declared ${Object.values(owner.declared ?? {}).join(", ") || "none"} | installed ${version}${repeated}`;
    });
    return dependencyResult(values, report, [`${report.checkoutCount} owner checkouts for ${report.installedPlugins} installed plugins`, ...owners]);
  } catch (error) {
    return dependencyFailure(args, error);
  }
}

async function changeDependencies(args, finalize = false) {
  const command = finalize ? "dependency-finalize" : "dependency-migrate";
  try {
    const { values } = parseArgs({ args, options: {
      ...DEPENDENCY_OPTIONS,
      plugin: { type: "string" },
      checkout: { type: "string" },
      ...(finalize ? { rollback: { type: "string" } } : {
        "shared-host": { type: "string" },
        "provision-first": { type: "boolean" },
        "allow-store-target": { type: "boolean" },
      }),
      apply: { type: "boolean" },
      quiesced: { type: "boolean" },
    } });
    if (values.help) {
      const flags = finalize ? "--apply --quiesced --rollback PATH" : "[--apply --quiesced (--shared-host REALPATH | --provision-first)]";
      return console.log(`Usage: total-recall plugin-manager ${command} --plugin ID --checkout PATH ${flags} [--json]`);
    }
    if (!values.plugin || !path.isAbsolute(values.checkout ?? "")) throw new Error("Select an installed owner with --plugin ID and --checkout ABSOLUTE_PATH");
    if (finalize && !values.apply) throw new Error("Finalization requires --apply and the recorded --rollback path");
    const report = liveDependencyInventory();
    const checkout = fs.realpathSync(values.checkout);
    const owner = report.owners.find((row) => row.id === values.plugin && row.checkout === checkout);
    if (!owner) throw new Error("No unambiguous installed plugin owner matches the selected ID and checkout");
    const result = finalize ? await finalizeDependency(owner, values) : await migrateDependency(owner, {
      apply: values.apply, quiesced: values.quiesced, sharedHost: values["shared-host"], provisionFirst: values["provision-first"], allowStoreTarget: values["allow-store-target"],
    });
    return dependencyResult(values, { ok: true, ...result }, [
      `${owner.id} ${result.status}: ${checkout}`,
      ...(result.sharedHost ? [`  Shared host: ${result.sharedHost}`] : []),
      ...(result.rollback ? [`  ${finalize ? "Removed rollback" : "Rollback"}: ${result.rollback}`] : []),
    ]);
  } catch (error) {
    return dependencyFailure(args, error);
  }
}

async function createManagedPlugin(args) {
  try {
    if (args.includes('--help') || args.includes('-h') || !args.length) {
      console.log('Plugin Manager create provisions a CLI, registered Total Recall/SSSS brain, Project Manager documents and Code Quality gates, original logo, accessible brand tokens and scoped scaffold before linking or remote creation. Supports --tier <core|open|commercial>, --archetype <capability-app|service-connector|commercial-managed|bundled-core|brick-only|import-bridge>, and --spec <PluginSpec-v1.json|->. Private GitHub is the default (commercial plugins always stay private); --local-only skips GitHub, --no-install skips the runtime link only, and --public explicitly selects public visibility for open/core plugins. A scaffold is not a release.');
      return delegateToCorePlugin('create', ['--help']);
    }
    const forwarded = creationArgs(args);
    const help = execFileSync('total-recall', ['plugin', 'create', '--help'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000,
    });
    if (!supportsManagedLifecycle(help)) throw new Error('Installed Total Recall Core does not support managed plugin lifecycle and branding; update Core before creating a plugin. No scaffold was created.');
    if (forwarded.includes('--github')) {
      const identity = await verifyGithubIdentity();
      if (!identity.ok) {
        throw new Error(`Auth-backed GitHub identity unavailable (${identity.error}). Store github_token via 'total-recall auth secret set github_token --stdin', or explicitly choose --local-only. No scaffold was created.`);
      }
    }
    return delegateToCorePlugin('create', forwarded);
  } catch (error) { return dependencyFailure(args, error); }
}

function auditLifecycle(args) {
  try {
    const { values } = parseArgs({
      args,
      options: {
        ...DEPENDENCY_OPTIONS,
        path: { type: "string" },
        plugin: { type: "string" },
        all: { type: "boolean" },
        "release-receipt": { type: "string" },
      },
    });
    if (values.help) {
      return console.log("Usage: total-recall plugin-manager audit-lifecycle [--path PATH | --plugin ID | --all] [--release-receipt ID] [--json]");
    }
    if (values.all && (values.path !== undefined || values.plugin !== undefined || values["release-receipt"] !== undefined)) {
      throw new Error("--all cannot be combined with --path, --plugin, or --release-receipt");
    }
    if (values.path !== undefined && !values.path.trim()) {
      throw new Error("--path must be a non-empty path");
    }
    if (values.plugin !== undefined && !values.plugin.trim()) {
      throw new Error("--plugin must be a non-empty plugin ID");
    }
    const report = values.all
      ? auditAllPluginLifecycles()
      : auditLifecycleCheckout({
          pathArg: values.path,
          pluginId: values.plugin,
          releaseReceipt: values['release-receipt'],
        });
    if (!report.ok && process.env.TR_PLUGIN_COMMAND_MODE !== "composable") {
      process.exitCode = 1;
    }
    return dependencyResult(values, report, formatLifecycleReport(report));
  } catch (error) {
    return dependencyFailure(args, error);
  }
}

async function auditVisibility(args) {
  try {
    const { values } = parseArgs({
      args,
      options: {
        ...DEPENDENCY_OPTIONS,
        path: { type: "string" },
        plugin: { type: "string" },
        all: { type: "boolean" },
        "local-only": { type: "boolean" },
      },
    });
    if (values.help) {
      return console.log("Usage: total-recall plugin-manager audit-visibility [--plugin ID | --path PATH | --all] [--local-only] [--json]");
    }
    if (values.all && (values.plugin !== undefined || values.path !== undefined)) {
      throw new Error("--all cannot be combined with --plugin or --path");
    }
    if (values.path !== undefined && !values.path.trim()) {
      throw new Error("--path must be a non-empty path");
    }
    if (values.plugin !== undefined && !values.plugin.trim()) {
      throw new Error("--plugin must be a non-empty plugin ID");
    }
    const verifyRemote = !values["local-only"];
    const report = values.all
      ? await auditAllPluginVisibilities({ verifyRemote })
      : await auditVisibilityCheckout({
          pathArg: values.path,
          pluginId: values.plugin,
          verifyRemote,
        });
    if (!report.ok && process.env.TR_PLUGIN_COMMAND_MODE !== "composable") {
      process.exitCode = 1;
    }
    return dependencyResult(values, report, formatVisibilityReport(report));
  } catch (error) {
    return dependencyFailure(args, error);
  }
}

async function changeVisibility(args) {
  try {
    const { values } = parseArgs({
      args,
      options: {
        ...DEPENDENCY_OPTIONS,
        plugin: { type: "string" },
        path: { type: "string" },
        visibility: { type: "string" },
        apply: { type: "string" },
      },
    });
    if (values.help) {
      return console.log("Usage: total-recall plugin-manager set-visibility (--plugin ID | --path PATH) --visibility <private|public> [--apply REVISION] [--json]");
    }
    if (!values.plugin && !values.path) {
      throw new Error("Select an installed plugin with --plugin ID or --path PATH");
    }
    const result = await setPluginVisibility({
      pluginId: values.plugin,
      pathArg: values.path,
      targetVisibility: values.visibility,
      applyRevision: values.apply,
    });
    return dependencyResult(values, { ok: true, ...result }, [
      `${result.pluginId} (${result.repository}): ${result.action} [${result.applied ? "applied" : "preview"}]`,
      `  Revision: ${result.revision}`,
    ]);
  } catch (error) {
    return dependencyFailure(args, error);
  }
}

async function searchManagedPlugins(args) {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        ...DEPENDENCY_OPTIONS,
        tier: { type: "string" },
        channel: { type: "string" },
        "use-case": { type: "string" },
        "bricks-only": { type: "boolean" },
        offline: { type: "boolean" },
        store: { type: "boolean" },
      },
    });
    if (values.help) {
      return console.log("Usage: total-recall plugin-manager search [query...] [--tier core|open|commercial] [--channel installed|bundled|official|community|peer] [--use-case USE] [--bricks-only] [--offline] [--json]");
    }
    const query = positionals.join(" ").trim();
    const report = await discoverUnifiedPlugins({
      query,
      tier: values.tier || null,
      channel: values.channel || null,
      useCase: values["use-case"] || null,
      bricksOnly: Boolean(values["bricks-only"]),
      offline: Boolean(values.offline),
    });
    return dependencyResult(values, report, formatDiscoveryReport(report));
  } catch (error) {
    return dependencyFailure(args, error);
  }
}

async function publishManagedPlugin(args) {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        ...DEPENDENCY_OPTIONS,
        plugin: { type: "string" },
        path: { type: "string" },
        tag: { type: "string" },
        apply: { type: "string" },
      },
    });
    if (values.help) {
      return console.log("Usage: total-recall plugin-manager publish [<plugin-id> | --plugin ID | --path PATH] [--tag vX.Y.Z] [--apply REVISION] [--json]");
    }
    const pluginId = values.plugin || positionals[0] || undefined;
    const result = await publishModelAPlugin({
      pluginId,
      pathArg: values.path,
      tag: values.tag,
      applyRevision: values.apply,
    });
    return dependencyResult(values, result, formatPublishReport(result));
  } catch (error) {
    return dependencyFailure(args, error);
  }
}

function resumePrivate(args) {
  try {
    const { values }=parseArgs({args,options:{...DEPENDENCY_OPTIONS,plugin:{type:'string'},apply:{type:'string'}}});
    if(!values.plugin)throw new Error('Use resume-private --plugin ID [--apply REVISION]');
    const report=auditLifecycleCheckout({pluginId:values.plugin});
    const delegated=resumePrivateArgs(report,values.plugin,values.apply);
    const help=execFileSync('total-recall',['git','provision-private','--help'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15000});
    if(!help.includes('provision-private <checkout-name>'))throw new Error('Git owner provisioning capability unavailable');
    try{
      const output=execFileSync('total-recall',delegated,{cwd:report.checkout,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:120000});
      const result=JSON.parse(output);
      if(!result.ok)throw new Error('Git owner provisioning failed');
      return dependencyResult(values,result,[result.action+': '+result.remote, 'Revision: '+result.revision]);
    }catch(err){
      let failure;try{failure=JSON.parse(err.stdout);}catch{}
      throw new Error(failure?.error||'Git owner provisioning failed');
    }
  }catch(error){return dependencyFailure(args,error);}
}
function runScaffoldApp(args) {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        ...DEPENDENCY_OPTIONS,
        template: { type: "string" },
        target: { type: "string" },
        bricks: { type: "string", multiple: true },
        dir: { type: "string" },
        check: { type: "string" },
        upgrade: { type: "string" },
      },
    });
    if (values.help) {
      return console.log("Usage: total-recall plugin-manager scaffold-app <name> [--template|--target ssss-app|nextjs|react|flask] [--bricks id1,id2] [--dir PATH] [--json]\n       total-recall plugin-manager scaffold-app --check <app-dir> [--json]\n       total-recall plugin-manager scaffold-app --upgrade <app-dir> [--bricks id1,id2] [--json]");
    }
    if (values.check) {
      const report = inspectAppBricks(values.check);
      if (!report.ok && process.env.TR_PLUGIN_COMMAND_MODE !== "composable") process.exitCode = 1;
      return dependencyResult(values, report, [
        `App bricks (${report.app}): ${report.bricks.length} locked`,
        ...report.bricks.map((b) => `  - ${b.id}@${b.lockedVersion}: ${b.status}`),
      ]);
    }
    if (values.upgrade) {
      const upgraded = upgradeAppBricks(values.upgrade, { bricks: values.bricks || [] });
      return dependencyResult(values, upgraded, [
        `Upgraded ${upgraded.bricks.length} brick(s) in "${upgraded.app}" at ${upgraded.dir}`,
        `  Bricks locked: ${upgraded.bricks.map((b) => `${b.id}@${b.version}`).join(", ") || "none"}`,
      ]);
    }
    const appName = positionals[0];
    if (!appName) throw new Error("Provide an app name (e.g. total-recall plugin-manager scaffold-app my-app --template nextjs --bricks stripe,tickets)");
    if (values.template && values.target && values.template !== values.target) {
      throw new Error(`Conflicting --template "${values.template}" and --target "${values.target}"`);
    }
    const result = scaffoldApp({
      name: appName,
      template: values.template || values.target || "ssss-app",
      targetDir: values.dir,
      bricks: values.bricks || [],
    });
    return dependencyResult(values, result, [
      `Scaffolded ${result.template} app "${result.app}" at ${result.dir}`,
      `  Bricks vendored: ${result.bricks.map((b) => `${b.id}@${b.version}`).join(", ") || "none"}`,
      `  Lockfile: ${result.lockfile}`,
    ]);
  } catch (error) {
    return dependencyFailure(args, error);
  }
}

async function runDevPreview(args) {
  try {
    const { values } = parseArgs({
      args,
      options: {
        ...DEPENDENCY_OPTIONS,
        path: { type: "string" },
        plugin: { type: "string" },
        port: { type: "string" },
        check: { type: "boolean" },
        all: { type: "boolean" },
      },
    });
    if (values.help) {
      return console.log("Usage: total-recall plugin-manager dev [--path PATH | --plugin ID | --check --all] [--port N] [--check] [--json]");
    }
    if (values.all && !values.check) {
      throw new Error("--all requires --check");
    }
    if (values.all && (values.path !== undefined || values.plugin !== undefined)) {
      throw new Error("--all cannot be combined with --path or --plugin");
    }
    if (values.check && values.all) {
      const report = auditAllPreviewStatic();
      if (!report.ok && process.env.TR_PLUGIN_COMMAND_MODE !== "composable") process.exitCode = 1;
      return dependencyResult(values, report, [
        `Dev preview fleet static check: ${report.compliant}/${report.total} compliant (${report.failedCount} failed)`,
        `  Present Home surface readiness: phVars=${report.surfaceSummary.usesPhVars}/${report.total}, boundedScroll=${report.surfaceSummary.hasBoundedScroll}/${report.total}, hostSurface=${report.surfaceSummary.usesHostSurface}/${report.total}, responsive=${report.surfaceSummary.responsiveReady}/${report.total}`,
        ...report.results.filter((r) => !r.ok).map((r) => `  [FAIL] ${r.pluginId}: ${r.issues.join("; ")}`),
      ]);
    }
    if (values.check) {
      const target = resolvePreviewTarget({ pathArg: values.path, pluginId: values.plugin });
      const report = auditPreviewStatic(target.checkoutDir, target.manifest);
      if (!report.ok && process.env.TR_PLUGIN_COMMAND_MODE !== "composable") process.exitCode = 1;
      return dependencyResult(values, report, [
        `Dev preview static check (${report.pluginId}): ${report.ok ? "PASS" : "FAIL"}`,
        `  Module: ${report.moduleRel || "missing"} (<${report.tag || "none"}>) · Tokens: ${report.tokenCount} · Chunks: ${report.chunkCount}`,
        ...report.issues.map((i) => `  [FAIL] ${i}`),
        ...report.warnings.map((w) => `  [WARN] ${w}`),
      ]);
    }
    const port = values.port ? Number(values.port) : 0;
    if (Number.isNaN(port) || port < 0 || port > 65535) {
      throw new Error(`Invalid --port "${values.port}". Expected 0-65535.`);
    }
    const instance = await createDevPreviewServer({
      pathArg: values.path,
      pluginId: values.plugin,
      port,
      watch: true,
    });
    const summary = {
      ok: true,
      pluginId: instance.pluginId,
      checkoutDir: instance.checkoutDir,
      url: instance.url,
      port: instance.port,
      staticAudit: instance.staticAudit,
    };
    if (values.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(`Plugin Manager dev preview for "${instance.pluginId}"`);
      console.log(`  URL: ${instance.url}`);
      console.log(`  Checkout: ${instance.checkoutDir}`);
      console.log(`  Static check: ${instance.staticAudit.ok ? "OK" : `${instance.staticAudit.issues.length} issue(s)`}`);
      console.log("  Press Ctrl+C to stop.");
    }
    const shutdown = async () => {
      await instance.close();
      process.exit(0);
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } catch (error) {
    return dependencyFailure(args, error);
  }
}

function runWorkflowHome(args) {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        ...DEPENDENCY_OPTIONS,
        id: { type: "string" },
        name: { type: "string" },
        description: { type: "string" },
        workflows: { type: "string" },
        plugins: { type: "string" },
        accepts: { type: "string" },
        spec: { type: "string" },
        "brain-dir": { type: "string" },
        "allow-overlay": { type: "boolean" },
      },
    });
    if (values.help) {
      return console.log(
        "Usage: total-recall plugin-manager workflow-home <list|create|info|remove> [<id>] [--name NAME] [--description DESC] [--workflows wf1,plugin:op] [--plugins p1,p2] [--accepts type1,type2] [--spec FILE] [--allow-overlay] [--json]"
      );
    }
    const action = positionals[0] || "list";
    const brainDir = values["brain-dir"] || undefined;
    if (action === "list") {
      const items = listWorkflowHomes({ brainDir });
      return dependencyResult(values, { ok: true, count: items.length, workflowHomes: items }, [
        `Workflow-only Homes: ${items.length}`,
        ...items.map((w) => `  - ${w.id} (${w.name}): ${w.workflows.map((x) => x.command).join(", ")}`),
      ]);
    }
    if (action === "info") {
      const id = values.id || positionals[1];
      if (!id) throw new Error("Provide a workflow-home ID (e.g. workflow-home info morning-ops)");
      const found = getWorkflowHome(id, { brainDir });
      if (!found) throw new Error(`Workflow-only Home "${id}" not found`);
      return dependencyResult(values, { ok: true, workflowHome: found }, [
        `${found.id} — ${found.name}`,
        `  Description: ${found.description}`,
        `  Workflows: ${found.workflows.map((x) => x.command).join(", ")}`,
        `  Accepts: ${found.acceptsArtifactTypes.join(", ")}`,
      ]);
    }
    if (action === "create" || action === "upsert") {
      let payload = {};
      if (values.spec) {
        const rawText = values.spec === "-" ? fs.readFileSync(0, "utf8") : fs.readFileSync(values.spec, "utf8");
        payload = JSON.parse(rawText);
      }
      const id = values.id || positionals[1] || payload.id;
      const saved = upsertWorkflowHome(
        {
          ...payload,
          ...(id ? { id } : {}),
          ...(values.name ? { name: values.name } : {}),
          ...(values.description ? { description: values.description } : {}),
          ...(values.workflows ? { workflows: values.workflows } : {}),
          ...(values.plugins ? { plugins: values.plugins } : {}),
          ...(values.accepts ? { acceptsArtifactTypes: values.accepts } : {}),
        },
        { brainDir, allowOverlay: Boolean(values["allow-overlay"]) }
      );
      return dependencyResult(values, saved, [
        `${saved.action === "created" ? "Created" : "Updated"} workflow-only Home "${saved.workflowHome.id}" (${saved.workflowHome.workflows.length} workflow(s), no base plugin required)`,
      ]);
    }
    if (action === "remove" || action === "delete") {
      const id = values.id || positionals[1];
      if (!id) throw new Error("Provide a workflow-home ID to remove");
      const res = removeWorkflowHome(id, { brainDir });
      if (!res.ok) throw new Error(res.error);
      return dependencyResult(values, res, [`Removed workflow-only Home "${res.id}"`]);
    }
    throw new Error(`Unknown workflow-home action "${action}". Expected list, create, info, or remove.`);
  } catch (error) {
    return dependencyFailure(args, error);
  }
}

function runCompositionPreview(args) {
  try {
    const {values,positionals}=parseArgs({args,allowPositionals:true,options:{
      json:{type:"boolean"},owner:{type:"string"},spec:{type:"string"},goal:{type:"string"},
    }});
    const goal=values.goal || positionals.join(" ");
    const spec=values.spec ? JSON.parse(fs.readFileSync(values.spec === "-" ? 0 : values.spec,"utf8")) : null;
    if(!goal&&!values.owner&&!spec) throw new Error("Provide a goal, --owner or --spec");
    const result=liveCompositionPreview({goal,owner:values.owner||null,spec});
    const lines=[
      "Composition preview — "+result.status+" (no execution or installation)",
      ...result.dependencies.map(d=>d.plugin+" · "+d.status+" · installed "+(d.installedVersion||"missing")+" · bundled "+(d.bundledVersion||"no")+" · "+(d.optional?"optional":"required")),
      ...result.workflows.map(w=>(w.command||w.plugin+":"+w.operation)+" · "+w.status),
      ...result.suggestions.flatMap(s=>[s.label,...s.stages.map(t=>"  "+t.purpose+": "+t.plugin+":"+t.operation+" · "+t.status+" · "+(t.externalPin?"external pin "+t.externalPin:"bundled candidate")), ...s.sourceProfiles.map(p=>"  "+p.purpose+": "+p.sources.join(", ")+" · "+(p.versionQualified?"installed version qualified":"version not qualified"))]),
      ...result.semantic.matches.map(m=>"Suggested "+m.command+" · "+m.effect+" · "+(m.callable?"declared callable":"unavailable")),
      result.authorization,
    ];
    return dependencyResult(values,result,lines);
  } catch(error) { return dependencyFailure(args,error); }
}

// Dedicated native reads. Do not expose the general CLI's file, online,
// provisioning, or repository flags to a scoped browser.
export function parseHomeReadArgs(operation, args) {
  if (!Array.isArray(args) || args.some(arg => typeof arg !== "string")) throw new Error("Invalid native Home arguments");
  const input = args.filter(arg=>arg!=="--json");
  if (args.length - input.length > 1) throw new Error("Duplicate output flag");
  if (operation==="home-inventory" && (input.length===0 || (input.length===1 && input[0]==="--catalog"))) return {catalog:input.length===1};
  if (operation==="home-health" && input.length===0) return {};
  if (operation==="home-compose" && input.length===2 && input[0]==="--owner" && /^[a-z][a-z0-9-]{1,62}$/.test(input[1])) return {owner:input[1]};
  throw new Error("Invalid native Home arguments");
}
const homeText=(value,limit=240)=>typeof value==="string"?value.slice(0,limit):"";
const homePlugin = p => ({
  id:homeText(p.id,64), name:homeText(p.name,80), version:homeText(p.version,40),
  description:homeText(p.description,420), license:homeText(p.license,40), tier:homeText(p.tier,20),
  bundled:p.bundled===true, installed:p.installed===true,
  use_cases:(p.use_cases||[]).slice(0,30).map(v=>homeText(v,80)),
  subcommands:(p.subcommands||[]).slice(0,30).map(v=>homeText(typeof v==="string"?v:v?.name,64))
});
async function nativeHomeRead(operation,args) {
  try {
    const input=parseHomeReadArgs(operation,args);
    let result;
    if(operation==="home-health"){
      const a=readSkillAudit();
      result={ok:true,total:a.total,compliant:a.compliant,staleCount:a.staleCount,
        missing:a.missing.map(p=>({id:homeText(p.id,64)})),stale:a.stale.map(p=>({id:homeText(p.id,64)}))};
    }else if(operation==="home-inventory"){
      const a=await discoverUnifiedPlugins({offline:true,channel:input.catalog?null:"installed"});
      result={ok:true,plugins:a.plugins.slice(0,500).map(homePlugin)};
    }else{
      const a=await discoverUnifiedPlugins({offline:true,channel:"installed"});
      if(!a.plugins.some(p=>p.id===input.owner&&p.installed===true)) throw new Error("Select an installed owner");
      const c=liveCompositionPreview({owner:input.owner});
      result={ok:true,status:homeText(c.status,80),reuse:(c.reuse||[]).slice(0,30).map(r=>({plugin:homeText(r.plugin,64),operation:homeText(r.operation,64),status:homeText(r.status,80)})),suggestions:(c.suggestions||[]).slice(0,12).map(p=>({
        label:homeText(p.label,120),stages:(p.stages||[]).slice(0,20).map(s=>({purpose:homeText(s.purpose,160),plugin:homeText(s.plugin,64),status:homeText(s.status,80)}))
      }))};
    }
    return dependencyResult({json:true},result,[]);
  }catch(error){return dependencyFailure(args,error);}
}

const IMPLEMENTED = {
  "home-inventory": args => nativeHomeRead("home-inventory",args),
  "home-health": args => nativeHomeRead("home-health",args),
  "home-compose": args => nativeHomeRead("home-compose",args),
  create: createManagedPlugin,
  "workflow-home": runWorkflowHome,
  "composition-preview": runCompositionPreview,
  search: searchManagedPlugins,
  "scaffold-app": runScaffoldApp,
  dev: runDevPreview,
  "resume-private": resumePrivate,
  publish: publishManagedPlugin,
  "audit-skills": auditSkills,
  "audit-lifecycle": auditLifecycle,
  "audit-visibility": auditVisibility,
  "set-visibility": changeVisibility,
  "dependency-audit": auditDependencies,
  "dependency-migrate": changeDependencies,
  "dependency-finalize": (args) => changeDependencies(args, true),
  ...Object.fromEntries(DELEGATED.map((cmd) => [cmd, (rest) => delegateToCorePlugin(cmd, rest)]))
};

export async function run(argv = []) {
  const args = Array.isArray(argv) ? argv.slice(3) : [];
  const sub = args[0] || "status";
  const json = args.includes("--json");
  const wantsHelp = args.includes("--help") || args.includes("-h");

  if (wantsHelp || sub === "help") {
    const manifest = JSON.parse(fs.readFileSync(new URL("./plugin.json", import.meta.url), "utf8"));
    const commands = new Map(manifest.cli.subcommands.map(command => [command.name, command]));
    const selected = commands.get(sub);
    if (selected || IMPLEMENTED[sub]) {
      console.log(`Usage: total-recall plugin-manager ${sub} [options]\n\n${selected?.description || "Delegate to the corresponding Core plugin operation."}\n\nOptions:\n${(selected?.args || []).map(arg => `  ${arg.flag || arg.name}${arg.type === "boolean" ? "" : " <value>"}  ${arg.label || ""}`).join("\n")}\n  --help, -h  Show this help\n\nCore operation reference: total-recall plugin --help`);
    } else {
      console.log(`Plugin Manager v${manifest.version}\n\nUsage: total-recall plugin-manager <subcommand> [options]\n\nSubcommands:\n${["status", ...Object.keys(IMPLEMENTED)].map(name => `  ${name}  ${commands.get(name)?.description || ""}`).join("\n")}\n\nOptions:\n  --json      Machine-readable output\n  --help, -h  Show this help`);
    }
    return;
  }

  if (sub === "status") {
    const status = { plugin: "plugin-manager", implemented: Object.keys(IMPLEMENTED) };
    if (json) console.log(JSON.stringify(status));
    else console.log(`Plugin Manager: implemented subcommands: ${status.implemented.join(", ")}`);
    return;
  }

  if (IMPLEMENTED[sub]) return IMPLEMENTED[sub](args.slice(1));

  console.error(`Plugin Manager: "${sub}" is not implemented. Run 'total-recall plugin-manager --help' for available subcommands.`);
  process.exitCode = 2;
}
export default run;
