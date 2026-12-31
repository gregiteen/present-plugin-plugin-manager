import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { HOST, inside, readJson } from "./dependency-inventory.mjs";

export const SSSS_CLI = "@gregiteen/ssss-cli";
const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
const SELF_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const SAFE_PLUGIN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const REQUIRED_PROJECT_DOC_SUFFIXES = [
  "AUDIT.md",
  "PRD.md",
  "ARCHITECTURE.md",
  "DEVELOPMENT_PLAN.md",
  "PROJECT_TRACKER.md",
];

export function safeStat(candidate) {
  if (typeof candidate !== "string" || !candidate.trim()) return null;
  try {
    return fs.statSync(candidate);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR" || error?.code === "ELOOP") {
      return null;
    }
    throw error;
  }
}

function safeRealpath(candidate) {
  if (typeof candidate !== "string" || !candidate.trim()) return null;
  try {
    return fs.realpathSync(candidate);
  } catch {
    return null;
  }
}

export function isValidPluginId(pluginId) {
  if (typeof pluginId !== "string") return false;
  if (!SAFE_PLUGIN_ID.test(pluginId)) return false;
  if (pluginId.includes("..") || path.basename(pluginId) !== pluginId) return false;
  return true;
}

export function redactGitUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      if (parsed.username || parsed.password) {
        parsed.username = "";
        parsed.password = "";
        return parsed.toString();
      }
      return trimmed;
    }
    if (parsed.password) {
      parsed.password = "";
      return parsed.toString();
    }
    return trimmed;
  } catch {
    // Handle SCP-style git URLs with embedded password (e.g. user:pass@host:org/repo.git)
    const scpMatch = trimmed.match(/^([^:@/\s]+):([^@\s]+)@([^:\s]+:.+)$/);
    if (scpMatch) {
      return `${scpMatch[1]}@${scpMatch[3]}`;
    }
    return trimmed;
  }
}

export function parseSemver(spec) {
  if (typeof spec !== "string") return null;
  const cleaned = spec.trim().replace(/^[~^=v]+/, "").replace(/^>=\s*/, "");
  const match = cleaned.match(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null,
    raw: `${match[1]}.${match[2]}.${match[3]}${match[4] ? `-${match[4]}` : ""}`,
  };
}

export function compareSemver(aSpec, bSpec) {
  const a = typeof aSpec === "string" ? parseSemver(aSpec) : aSpec;
  const b = typeof bSpec === "string" ? parseSemver(bSpec) : bSpec;
  if (!a || !b) return null;
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  if (a.prerelease === b.prerelease) return 0;
  if (!a.prerelease) return 1;
  if (!b.prerelease) return -1;
  return a.prerelease.localeCompare(b.prerelease);
}

function maxSemver(...specs) {
  let best = null;
  for (const spec of specs) {
    const parsed = parseSemver(spec);
    if (!parsed) continue;
    if (!best || compareSemver(parsed, best) > 0) best = parsed;
  }
  return best?.raw ?? null;
}

export function findDeclaredVersion(pkg, depName) {
  if (!pkg || typeof pkg !== "object") return null;
  for (const field of DEPENDENCY_FIELDS) {
    const section = pkg[field];
    if (section && typeof section === "object" && typeof section[depName] === "string") {
      return section[depName];
    }
  }
  return null;
}

export function resolveExpectedVersions(root = SELF_ROOT) {
  const pkgPath = path.join(root, "package.json");
  const selfPkg = safeStat(pkgPath)?.isFile() ? readJson(pkgPath) : {};

  let installedSsss = null;
  const ssssPkgPath = path.join(root, "node_modules", "@gregiteen", "ssss-cli", "package.json");
  if (safeStat(ssssPkgPath)?.isFile()) {
    try { installedSsss = readJson(ssssPkgPath).version ?? null; } catch { /* ignore */ }
  }

  let installedHost = null;
  const hostPkgPath = path.join(root, "node_modules", HOST, "package.json");
  if (safeStat(hostPkgPath)?.isFile()) {
    try { installedHost = readJson(hostPkgPath).version ?? null; } catch { /* ignore */ }
  }

  return {
    [SSSS_CLI]: maxSemver(findDeclaredVersion(selfPkg, SSSS_CLI), installedSsss),
    [HOST]: maxSemver(findDeclaredVersion(selfPkg, HOST), installedHost),
  };
}

function parseJsonOutput(text) {
  const raw = typeof text === "string" ? text.trim() : "";
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { /* fall through to the last JSON line */ }
  for (const line of raw.split("\n").reverse()) {
    try { return JSON.parse(line.trim()); } catch { /* keep looking */ }
  }
  return null;
}

function defaultTotalRecallJson(args, cwd) {
  try {
    return parseJsonOutput(execFileSync("total-recall", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
      timeout: 15_000,
      stdio: ["ignore", "pipe", "pipe"],
    }));
  } catch (error) {
    // Owner probes (e.g. `ssss status`) report failures as valid JSON on stdout
    // with a non-zero exit. Keep that payload so the audit can name the reason.
    return parseJsonOutput(error?.stdout);
  }
}

function defaultGitRunner(checkout, gitArgs) {
  try {
    const stdout = execFileSync("git", ["-C", checkout, ...gitArgs], {
      encoding: "utf8",
      timeout: 10_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, stdout };
  } catch (error) {
    const stderr = typeof error?.stderr === "string" ? error.stderr.trim() : "";
    return { ok: false, stdout: "", error: stderr || error?.message || "git command failed" };
  }
}

function matchPluginDirectory(candidate, pluginId) {
  if (typeof candidate !== "string" || !path.isAbsolute(candidate)) return null;
  const real = safeRealpath(candidate);
  if (!real || !safeStat(real)?.isDirectory()) return null;
  const manifestPath = path.join(real, "plugin.json");
  if (!safeStat(manifestPath)?.isFile()) return null;
  try {
    const manifest = readJson(manifestPath);
    if (manifest?.id === pluginId) return real;
  } catch {
    // ignore unreadable manifests while searching
  }
  return null;
}

export function resolvePluginCheckout({
  pathArg,
  pluginId,
  cwd = process.cwd(),
  pluginsDir = path.join(os.homedir(), ".agent", "skills", "total-recall", "plugins"),
  installedPlugins,
  registeredBrains,
} = {}) {
  const hasPathArg = pathArg !== undefined;
  const hasPluginId = pluginId !== undefined;

  if (hasPathArg && hasPluginId) {
    throw new Error("Specify either --path or --plugin, not both");
  }
  if (hasPathArg) {
    if (typeof pathArg !== "string" || !pathArg.trim()) {
      throw new Error("--path must be a non-empty path");
    }
    const resolved = path.resolve(cwd, pathArg.trim());
    if (!safeStat(resolved)?.isDirectory()) {
      throw new Error(`Plugin checkout directory not found: ${resolved}`);
    }
    return fs.realpathSync(resolved);
  }
  if (!hasPluginId) {
    return fs.realpathSync(cwd);
  }

  if (typeof pluginId !== "string" || !pluginId.trim()) {
    throw new Error("--plugin must be a non-empty plugin ID");
  }
  const normalizedId = pluginId.trim();
  if (!isValidPluginId(normalizedId)) {
    throw new Error(`Invalid --plugin ID "${pluginId}": must be a single safe identifier segment`);
  }

  // 1. Prefer explicit source checkout or linked dir from installed plugin metadata (absolute paths only).
  const installed = installedPlugins !== undefined ? installedPlugins : defaultTotalRecallJson(["plugin", "list", "--json"]);
  const installedEntry = Array.isArray(installed) ? installed.find((p) => p?.id === normalizedId) : null;
  if (installedEntry) {
    if (["link", "local"].includes(installedEntry.source?.kind) || path.isAbsolute(installedEntry.source?.ref ?? "")) {
      const fromSource = matchPluginDirectory(installedEntry.source?.ref, normalizedId);
      if (fromSource) return fromSource;
    }
    if (installedEntry.linked) {
      const fromLinked = matchPluginDirectory(installedEntry.dir, normalizedId);
      if (fromLinked) return fromLinked;
    }
  }

  // 2. Prefer registered project brain checkouts (absolute paths only).
  const brains = registeredBrains !== undefined ? registeredBrains : defaultTotalRecallJson(["brain", "list", "--json"]);
  if (Array.isArray(brains)) {
    for (const brain of brains) {
      if (brain?.kind !== "project" || brain?.exists === false) continue;
      const fromBrain = matchPluginDirectory(brain.path, normalizedId);
      if (fromBrain) return fromBrain;
    }
  }

  // 3. Fall back to a validated single-segment entry inside pluginsDir matching manifest.id.
  const resolvedPluginsDir = path.resolve(pluginsDir);
  const directCandidate = path.resolve(resolvedPluginsDir, normalizedId);
  if (inside(resolvedPluginsDir, directCandidate)) {
    const fromDirect = matchPluginDirectory(directCandidate, normalizedId);
    if (fromDirect) return fromDirect;
  }

  // 4. Final fallback to an unlinked installed dir if absolute and matching manifest.id.
  if (installedEntry) {
    const fromDir = matchPluginDirectory(installedEntry.dir, normalizedId);
    if (fromDir) return fromDir;
  }

  throw new Error(`Could not resolve checkout for plugin "${normalizedId}"`);
}

function checkPackage(checkout, expected) {
  const pkgPath = path.join(checkout, "package.json");
  const issues = [];
  if (!safeStat(pkgPath)?.isFile()) {
    return {
      ok: false,
      name: null,
      declared: { [SSSS_CLI]: null, [HOST]: null },
      expected,
      issues: ["package.json is missing"],
    };
  }

  let pkg;
  try {
    pkg = readJson(pkgPath);
  } catch (error) {
    return {
      ok: false,
      name: null,
      declared: { [SSSS_CLI]: null, [HOST]: null },
      expected,
      issues: [`package.json is invalid JSON: ${error.message}`],
    };
  }

  if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) {
    issues.push("package.json must be a JSON object");
  }
  if (typeof pkg?.name !== "string" || !pkg.name.trim()) {
    issues.push("package.json is missing a valid name");
  }

  const declared = {
    [SSSS_CLI]: findDeclaredVersion(pkg, SSSS_CLI),
    [HOST]: findDeclaredVersion(pkg, HOST),
  };

  for (const dep of [SSSS_CLI, HOST]) {
    const spec = declared[dep];
    const min = expected[dep];
    if (!spec) {
      issues.push(`package.json is missing ${dep}`);
      continue;
    }
    const parsed = parseSemver(spec);
    if (!parsed) {
      issues.push(`${dep} has non-semver version "${spec}"`);
      continue;
    }
    if (min && compareSemver(parsed, min) < 0) {
      issues.push(`${dep} ${spec} is older than current ${min}`);
    }
  }

  return {
    ok: issues.length === 0,
    name: typeof pkg?.name === "string" ? pkg.name : null,
    declared,
    expected,
    issues,
  };
}

function resolveConfinedFile(checkoutReal, candidatePath) {
  if (!inside(checkoutReal, candidatePath)) {
    return { found: null, escaped: true };
  }
  const stat = safeStat(candidatePath);
  if (!stat?.isFile()) {
    return { found: null, escaped: false };
  }
  const real = safeRealpath(candidatePath);
  if (!real || !inside(checkoutReal, real)) {
    return { found: null, escaped: true };
  }
  return { found: real, escaped: false };
}

function extractFrontmatterVersion(markdown) {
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

function readSkillCorpus(skillFileReal) {
  let text = "";
  try { text += fs.readFileSync(skillFileReal, "utf8") + "\n"; } catch { return ""; }
  const refDir = path.join(path.dirname(skillFileReal), "references");
  if (safeStat(refDir)?.isDirectory()) {
    try {
      for (const entry of fs.readdirSync(refDir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith(".md")) {
          text += fs.readFileSync(path.join(refDir, entry.name), "utf8") + "\n";
        }
      }
    } catch { /* ignore unreadable reference dir */ }
  }
  return text;
}

export function findUndocumentedSubcommands(manifest, skillCorpus) {
  const subcommands = Array.isArray(manifest?.cli?.subcommands) ? manifest.cli.subcommands : [];
  const undocumented = [];
  for (const sub of subcommands) {
    const name = typeof sub?.name === "string" ? sub.name.trim() : "";
    if (!name || sub?.hidden === true) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?:^|[^a-zA-Z0-9_-])${escaped}(?=$|[^a-zA-Z0-9_-])`);
    if (!re.test(skillCorpus)) undocumented.push(name);
  }
  return undocumented;
}

function checkSkills(checkoutReal, manifest, manifestError) {
  const issues = [];
  if (manifestError) {
    return {
      ok: false,
      manifestExists: false,
      hasSkillsArray: false,
      skillFiles: [],
      missingSkillFiles: [],
      undocumentedSubcommands: [],
      versionMismatch: null,
      issues: [manifestError],
    };
  }

  const hasSkillsArray = Array.isArray(manifest?.skills) && manifest.skills.length > 0;
  if (!hasSkillsArray) {
    issues.push("plugin.json must declare a non-empty manifest.skills array");
  }

  const skillFiles = [];
  const missingSkillFiles = [];
  let skillCorpus = "";
  let versionMismatch = null;
  if (hasSkillsArray) {
    for (const entry of manifest.skills) {
      const rel = typeof entry?.path === "string" ? entry.path.trim() : "";
      if (!rel) {
        issues.push("manifest.skills contains an entry without a path");
        continue;
      }
      const direct = path.resolve(checkoutReal, rel);
      const nested = path.resolve(checkoutReal, rel, "SKILL.md");

      const directCheck = resolveConfinedFile(checkoutReal, direct);
      const nestedCheck = directCheck.found ? { found: null, escaped: false } : resolveConfinedFile(checkoutReal, nested);

      if (directCheck.escaped || nestedCheck.escaped) {
        missingSkillFiles.push(rel);
        issues.push(`declared skill file escapes checkout: ${rel}`);
        continue;
      }

      const found = directCheck.found ?? nestedCheck.found;
      if (!found) {
        missingSkillFiles.push(rel);
        issues.push(`declared skill file not found: ${rel}`);
      } else {
        const content = fs.readFileSync(found, "utf8").trim();
        if (!content) {
          missingSkillFiles.push(rel);
          issues.push(`declared skill file is empty: ${rel}`);
        } else {
          skillFiles.push(rel);
          skillCorpus += readSkillCorpus(found) + "\n";
          if (entry?.id === manifest?.id && manifest?.version) {
            const skillVersion = extractFrontmatterVersion(content);
            if (skillVersion && String(skillVersion) !== String(manifest.version)) {
              versionMismatch = { skill: skillVersion, manifest: String(manifest.version), path: rel };
              issues.push(`primary skill ${rel} version ${skillVersion} does not match plugin.json version ${manifest.version}`);
            }
          }
        }
      }
    }
  }

  const undocumentedSubcommands = skillFiles.length > 0
    ? findUndocumentedSubcommands(manifest, skillCorpus)
    : [];
  if (undocumentedSubcommands.length > 0) {
    issues.push(`declared CLI subcommand(s) not documented in plugin skill: ${undocumentedSubcommands.join(", ")}`);
  }

  return {
    ok: issues.length === 0,
    manifestExists: true,
    hasSkillsArray,
    skillFiles,
    missingSkillFiles,
    undocumentedSubcommands,
    versionMismatch,
    issues,
  };
}

function checkBrainAndSsss(checkoutReal, registeredBrains, probe) {
  const issues = [];
  const totalRecallDir = path.join(checkoutReal, ".agent", "skills", "total-recall");
  const hasTotalRecallDir = Boolean(safeStat(totalRecallDir)?.isDirectory());
  if (!hasTotalRecallDir) {
    issues.push("missing .agent/skills/total-recall (run total-recall init --project --yes)");
  }

  const hasMemoryVault = Boolean(safeStat(path.join(totalRecallDir, "memory-vault"))?.isDirectory());
  const hasTotalRecallSkill = Boolean(safeStat(path.join(totalRecallDir, "SKILL.md"))?.isFile());
  const hasSsssSkill = Boolean(safeStat(path.join(checkoutReal, ".agent", "skills", "ssss")));
  const hasSsssVault = hasTotalRecallDir && hasMemoryVault && hasTotalRecallSkill && hasSsssSkill;
  if (hasTotalRecallDir && !hasSsssVault) {
    issues.push("project is missing its memory vault, Total Recall skill or SSSS skill");
  }

  let brainRegistryChecked = false;
  let brainRegistered = false;
  if (!Array.isArray(registeredBrains)) {
    issues.push("unable to verify project brain registration (total-recall brain list --json failed)");
  } else {
    brainRegistryChecked = true;
    brainRegistered = registeredBrains.some((brain) => {
      if (brain?.kind !== "project" || brain?.exists === false) return false;
      if (typeof brain.path !== "string" || !path.isAbsolute(brain.path)) return false;
      const real = safeRealpath(brain.path);
      return real === checkoutReal;
    });
    if (!brainRegistered) {
      issues.push("project brain is not registered in total-recall brain list");
    }
  }

  // Ask the owning CLI to validate the canonical installation, not just paths.
  const ssss = hasTotalRecallDir && brainRegistered
    ? probe(["ssss", "status", "--json"], checkoutReal) : null;
  const ssssVerified = ssss?.ok === true && ssss.skill?.ok === true && ssss.scaffold?.ok === true;
  if (!ssssVerified) {
    const detail = [ssss?.error, ssss?.skill?.error, ssss?.scaffold?.error].filter(Boolean).join("; ");
    issues.push(`canonical SSSS installation not verified (ssss status)${detail ? `: ${detail}` : ""}`);
  }
  return {
    ok: issues.length === 0,
    hasTotalRecallDir,
    hasSsssVault,
    ssssVerified,
    brainRegistered,
    brainRegistryChecked,
    issues,
  };
}

function checkQualityGates(checkoutReal, probe) {
  const report = probe(["code-quality", "gate", "list", "--json"], checkoutReal);
  const gates = report?.ok === true && Array.isArray(report.items) ? report.items : [];
  const configured = gates.length > 0 && gates.every(g => typeof g.id === "string" && g.id.trim());
  return {
    ok: configured,
    gateIds: configured ? gates.map(g => g.id) : [],
    issues: configured ? [] : ["Code Quality gate configuration is missing, empty or unverified"],
  };
}

function checkReleaseEvidence(checkoutReal, probe, id, gateIds) {
  if (!/^cq-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id || ""))
    return {ok:false, receipt:null, issues:["Invalid named Cloudroom release receipt"]};
  const receipt=probe(["code-quality","report","--release-receipt",id,"--json"],checkoutReal);
  const covered=Array.isArray(receipt?.expectedChecks) && gateIds.length>0 &&
    receipt.expectedChecks.length===gateIds.length && new Set(receipt.expectedChecks).size===gateIds.length &&
    gateIds.every(g=>receipt.expectedChecks.includes(g));
  const ok=receipt?.schema===1 && receipt.ok===true && receipt.recorded===true &&
    receipt.releaseQualified===true && receipt.provenance==="local-cloudroom-receipt" &&
    receipt.receiptId===id && /^[a-f0-9]{40}$/.test(receipt.revision||"") &&
    /^[a-f0-9]{40}$/.test(receipt.tree||"") && /^[a-f0-9]{64}$/.test(receipt.receiptSha256||"") &&
    /^[a-f0-9]{64}$/.test(receipt.configDigest||"") && covered;
  return {ok,receipt:ok?receipt:null,issues:ok?[]:["Code Quality did not verify exact recorded release evidence"]};
}

function checkProjectDocs(checkoutReal) {
  const issues = [];
  const candidateRoots = [
    path.join(checkoutReal, "docs", "projects"),
    path.join(checkoutReal, ".agent", "skills", "total-recall", "project-docs"),
  ];
  const validRoots = [];
  for (const candidate of candidateRoots) {
    const stat = safeStat(candidate);
    const real = stat?.isDirectory() ? safeRealpath(candidate) : null;
    if (real && inside(checkoutReal, real)) validRoots.push(real);
  }
  const hasDocsProjectsDir = validRoots.length > 0;

  if (!hasDocsProjectsDir) {
    issues.push("missing docs/projects/ or .agent/skills/total-recall/project-docs/ directory (plugin repo must maintain its own Project Manager 5-doc set)");
    return {
      ok: false,
      hasDocsProjectsDir: false,
      projects: [],
      completeProjects: [],
      issues,
    };
  }

  const projects = [];
  for (const docsProjectsReal of validRoots) {
    const stateEntries = fs.readdirSync(docsProjectsReal, { withFileTypes: true })
      .filter((entry) => !entry.name.startsWith("."))
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const stateEntry of stateEntries) {
      const stateDir = path.join(docsProjectsReal, stateEntry.name);
      const stateReal = safeStat(stateDir)?.isDirectory() ? safeRealpath(stateDir) : null;
      if (!stateReal || !inside(checkoutReal, stateReal)) continue;

      const projectEntries = fs.readdirSync(stateReal, { withFileTypes: true })
        .filter((entry) => !entry.name.startsWith("."))
        .sort((a, b) => a.name.localeCompare(b.name));

      for (const projectEntry of projectEntries) {
        const projectDir = path.join(stateReal, projectEntry.name);
        const projectReal = safeStat(projectDir)?.isDirectory() ? safeRealpath(projectDir) : null;
        if (!projectReal || !inside(checkoutReal, projectReal)) continue;

        const projectName = projectEntry.name;
        const missingDocs = [];
        let hasActionLog = false;
        // Match Project Manager's suite resolution (portfolio.mjs/readSuite).
        const normalizedName = projectName.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
        const files = new Map(fs.readdirSync(projectReal, { withFileTypes: true })
          .sort((a, b) => a.name.localeCompare(b.name))
          .filter(entry => entry.isFile()).map(entry => [entry.name.toUpperCase(), entry.name]));

        for (const suffix of REQUIRED_PROJECT_DOC_SUFFIXES) {
          const kind = suffix.toUpperCase();
          const preferred = `${projectName}_${suffix}`;
          const docName = files.get(preferred.toUpperCase())
            ?? files.get(`${normalizedName}_${kind}`)
            ?? files.get(kind)
            ?? (kind === "PROJECT_TRACKER.MD" ? (files.get("TRACKER.MD") ?? files.get(`${normalizedName}_TRACKER.MD`)) : undefined)
            ?? (kind === "DEVELOPMENT_PLAN.MD" ? (files.get(`${normalizedName}_DEV_PLAN.MD`) ?? files.get("DEV_PLAN.MD")) : undefined);
          if (!docName) {
            missingDocs.push(preferred);
            continue;
          }
          const docPath = path.join(projectReal, docName);
          const { found } = resolveConfinedFile(checkoutReal, docPath);
          if (!found) {
            missingDocs.push(docName);
            continue;
          }
          const content = fs.readFileSync(found, "utf8").trim();
          if (!content) {
            missingDocs.push(docName);
            continue;
          }
          if (suffix === "PROJECT_TRACKER.md") {
            hasActionLog = /^#{1,6}\s+Action\s+Log\b/im.test(content);
          }
        }

        const complete = missingDocs.length === 0 && hasActionLog;
        projects.push({
          state: stateEntry.name,
          name: projectName,
          path: path.relative(checkoutReal, projectReal),
          complete,
          missingDocs,
          hasActionLog,
        });
      }
    }
  }

  const completeProjects = projects.filter((p) => p.complete).map((p) => `${p.state}/${p.name}`);
  if (projects.length === 0) {
    issues.push("no project directories found under docs/projects/<state>/<PROJECT>/");
  } else if (completeProjects.length === 0) {
    const details = projects.map((p) => {
      const parts = [];
      if (p.missingDocs.length > 0) parts.push(`missing ${p.missingDocs.join(", ")}`);
      if (!p.hasActionLog) parts.push("missing Action Log in tracker");
      return `${p.state}/${p.name} (${parts.join("; ")})`;
    });
    issues.push(`no complete Project Manager 5-doc set found under docs/projects/: ${details.join("; ")}`);
  }

  return {
    ok: issues.length === 0,
    hasDocsProjectsDir,
    projects,
    completeProjects,
    issues,
  };
}

function checkHomeUi(checkoutReal, manifest, manifestError) {
  const issues = [];
  if (manifestError) {
    return {
      ok: false,
      isBrick: false,
      declaresUiHome: false,
      uiHome: null,
      hasHomeJs: false,
      hasDesignMd: false,
      issues: [manifestError],
    };
  }

  const isBrick = Boolean(
    manifest?.brick === true ||
    manifest?.kind === "brick" ||
    manifest?.type === "brick" ||
    manifest?.ui === false
  );
  const hasDesignMd = Boolean(resolveConfinedFile(checkoutReal, path.join(checkoutReal, "DESIGN.md")).found);

  if (isBrick) {
    return {
      ok: true,
      isBrick: true,
      declaresUiHome: false,
      uiHome: null,
      hasHomeJs: false,
      hasDesignMd,
      issues: [],
    };
  }

  const uiHome = typeof manifest?.ui?.home === "string" && manifest.ui.home.trim()
    ? manifest.ui.home.trim()
    : null;
  const isWorkflowHome = Boolean(
    manifest?.archetype === "workflow-home" ||
    (manifest?.workflowHome && typeof manifest.workflowHome === "object" && !Array.isArray(manifest.workflowHome))
  );
  if (isWorkflowHome && (!uiHome || uiHome === "default-surface")) {
    const wfList = Array.isArray(manifest?.workflowHome?.workflows) ? manifest.workflowHome.workflows : [];
    if (wfList.length === 0) {
      issues.push("workflow-home manifest must declare a non-empty workflowHome.workflows array");
    }
    return {
      ok: issues.length === 0,
      isBrick: false,
      isWorkflowHome: true,
      declaresUiHome: true,
      uiHome: "default-surface",
      hasHomeJs: false,
      homeModule: null,
      hasHomeModule: true,
      hasDesignMd,
      issues,
    };
  }

  const declaresUiHome = Boolean(uiHome);
  if (!declaresUiHome) {
    issues.push("plugin.json must declare ui.home for non-brick plugins");
  }

  const homeJsCheck = resolveConfinedFile(checkoutReal, path.join(checkoutReal, "ui", "home.js"));
  const hasHomeJs = Boolean(homeJsCheck.found);
  // Legacy filename is informational; the manifest defines the actual Home.
  let homeModule = null;
  let hasHomeModule = false;

  if (declaresUiHome) {
    const elements = Array.isArray(manifest?.ui?.elements) ? manifest.ui.elements : null;
    const homeEl = elements ? elements.find((el) => el?.id === uiHome) : null;
    if (!homeEl) {
      issues.push(`declared ui.home "${uiHome}" has no matching element in ui.elements`);
    } else if (typeof homeEl.module !== "string" || !homeEl.module.trim()) {
      issues.push(`declared ui.home element "${uiHome}" is missing a module path`);
    } else {
      homeModule = homeEl.module.trim();
      const modPath = path.resolve(checkoutReal, homeModule);
      const modCheck = resolveConfinedFile(checkoutReal, modPath);
      hasHomeModule = Boolean(modCheck.found) && !modCheck.escaped;
      if (homeEl.kind !== "panel") issues.push("declared ui.home must identify a panel");
      if (path.isAbsolute(homeModule) || !/\.(?:m?js)$/.test(homeModule)) {
        issues.push("declared ui.home module must be a relative JavaScript module");
      }
      if (modCheck.escaped) {
        issues.push(`declared ui.home module escapes checkout: ${homeEl.module}`);
      } else if (!modCheck.found) {
        issues.push(`declared ui.home module not found: ${homeEl.module}`);
      }
    }
  }

  return {
    ok: issues.length === 0,
    isBrick: false,
    declaresUiHome,
    uiHome,
    hasHomeJs,
    homeModule,
    hasHomeModule,
    hasDesignMd,
    issues,
  };
}

function checkGitRoot(checkoutReal, gitRunner) {
  const res = gitRunner(checkoutReal, ["rev-parse", "--show-toplevel"]);
  if (!res.ok) {
    return { ok: false, toplevel: null, error: res.error || "not a git repository" };
  }
  const rawTop = res.stdout.trim();
  const topReal = safeRealpath(rawTop);
  if (!topReal || topReal !== checkoutReal) {
    return {
      ok: false,
      toplevel: topReal ?? (rawTop || null),
      error: `checkout is not a git repository root (toplevel: ${topReal ?? (rawTop || "unknown")})`,
    };
  }
  return { ok: true, toplevel: topReal, error: null };
}

function checkGitRemote(checkoutReal, gitRunner, gitRoot) {
  if (!gitRoot.ok) {
    return {
      ok: false,
      remote: "origin",
      url: null,
      issues: [`git remote check failed: ${gitRoot.error}`],
    };
  }
  const res = gitRunner(checkoutReal, ["remote", "get-url", "origin"]);
  const rawUrl = res.ok ? res.stdout.trim() : "";
  const url = redactGitUrl(rawUrl);
  const issues = [];
  if (!res.ok || !url) {
    issues.push("git remote 'origin' is not configured");
  }
  return {
    ok: issues.length === 0,
    remote: "origin",
    url: url || null,
    issues,
  };
}

function checkGitStatus(checkoutReal, gitRunner, gitRoot) {
  if (!gitRoot.ok) {
    return {
      ok: false,
      clean: false,
      dirtyEntries: [],
      issues: [`git status failed: ${gitRoot.error}`],
    };
  }
  const res = gitRunner(checkoutReal, ["status", "--porcelain"]);
  if (!res.ok) {
    return {
      ok: false,
      clean: false,
      dirtyEntries: [],
      issues: [`git status failed: ${res.error || "not a git repository"}`],
    };
  }
  const dirtyEntries = res.stdout.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const clean = dirtyEntries.length === 0;
  return {
    ok: clean,
    clean,
    dirtyEntries,
    issues: clean ? [] : [`git working tree has ${dirtyEntries.length} uncommitted change(s)`],
  };
}

function walkOwnedFiles(dir, out = [], base = dir) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") || ["node_modules", "bricks", "dist", "reports"].includes(entry.name)) {
      continue;
    }
    const abs = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) walkOwnedFiles(abs, out, base);
    else if (entry.isFile()) out.push(path.relative(base, abs));
  }
  return out;
}

function parseYamlList(rawVal) {
  const trimmed = rawVal.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return trimmed
      .slice(1, -1)
      .split(",")
      .map((item) => item.trim().replace(/^['"]|['"]$/g, ""))
      .filter(Boolean);
  }
  return [];
}

function parseChunkFrontmatter(markdown) {
  const match = typeof markdown === "string" ? markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/) : null;
  if (!match) return null;
  const lines = match[1].split(/\r?\n/);
  const data = { surfaces: [], operations: [] };
  let activeList = null;

  for (const line of lines) {
    const listItem = line.match(/^\s*-\s+(.+?)\s*$/);
    if (listItem && activeList) {
      const val = listItem[1].replace(/^['"]|['"]$/g, "").trim();
      if (val) data[activeList].push(val);
      continue;
    }
    activeList = null;
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const [, key, rawVal] = kv;
    const val = rawVal.trim();
    if (key === "surfaces" || key === "operations") {
      if (!val) {
        activeList = key;
      } else {
        data[key] = parseYamlList(val);
      }
    } else {
      data[key] = val.replace(/^['"]|['"]$/g, "");
    }
  }
  return data;
}

export function checkConformance(checkoutReal, manifest, manifestError) {
  if (manifestError || !manifest || typeof manifest !== "object") {
    return {
      ok: false,
      issues: [manifestError || "plugin.json is missing or invalid"],
    };
  }

  const issues = [];
  const ownedFiles = walkOwnedFiles(checkoutReal);
  const pkgPath = path.join(checkoutReal, "package.json");
  let pkg = null;
  if (safeStat(pkgPath)?.isFile()) {
    try { pkg = readJson(pkgPath); } catch { /* handled by checkPackage */ }
  }

  // 1. Reject retired legacy card fields/assets.
  const obsoleteFields = ["card", "card_face", "card_layout"].filter((field) => Object.hasOwn(manifest, field));
  const elements = Array.isArray(manifest.ui?.elements) ? manifest.ui.elements : [];
  if (elements.some((el) => ["card", "card-face"].includes(el?.kind))) {
    obsoleteFields.push("ui.elements[card]");
  }
  for (const rel of ownedFiles) {
    if (/^ui\/(card|card-face)\.(?:m?js|css)$/.test(rel.replace(/\\/g, "/"))) {
      obsoleteFields.push(rel);
    }
  }
  if (obsoleteFields.length > 0) {
    issues.push(`retired legacy card declarations or assets present: ${obsoleteFields.join(", ")}`);
  }

  // 2. CLI subcommand effects, stdin-only secrets, and status read binding.
  const subcommands = Array.isArray(manifest.cli?.subcommands) ? manifest.cli.subcommands : [];
  const validEffects = new Set(["read", "write", "destructive", "send"]);
  for (const sub of subcommands) {
    if (!validEffects.has(sub?.effect)) {
      issues.push(`cli subcommand "${sub?.name || "(unnamed)"}" must declare a valid effect (read, write, destructive, send)`);
    }
    if (sub?.terminal_only !== undefined && typeof sub.terminal_only !== "boolean") {
      issues.push(`cli subcommand "${sub?.name || "(unnamed)"}" terminal_only must be a boolean`);
    }
    for (const arg of Array.isArray(sub?.args) ? sub.args : []) {
      if (arg?.secret === true && arg.flag !== undefined) {
        issues.push(`cli secret argument "${sub?.name}.${arg?.name}" must travel over stdin without a flag`);
      }
    }
  }
  if (manifest.status?.command) {
    const bound = subcommands.find((s) => s?.name === manifest.status.command);
    if (!bound) {
      issues.push(`status.command "${manifest.status.command}" is not a declared cli subcommand`);
    } else if (bound.effect && bound.effect !== "read") {
      issues.push(`status.command "${manifest.status.command}" must have effect "read"`);
    }
  }

  // 3. Home UI anti-fabrication, anti-reassurance, and credential input safety.
  const isBrick = Boolean(
    manifest.brick === true ||
    manifest.kind === "brick" ||
    manifest.type === "brick" ||
    manifest.ui === false
  );
  if (!isBrick && typeof manifest.ui?.home === "string") {
    const homeEl = elements.find((el) => el?.id === manifest.ui.home);
    if (typeof homeEl?.module === "string" && homeEl.module.trim()) {
      const modCheck = resolveConfinedFile(checkoutReal, path.resolve(checkoutReal, homeEl.module.trim()));
      if (modCheck.found) {
        const homeSource = fs.readFileSync(modCheck.found, "utf8");
        if (/(?<!\.)\b(?:hostname|loadAvg|usedPercent|uptimeSeconds)\s*:\s*(?:["'][^"']+["']|\[\s*\d|\d)/.test(homeSource)) {
          issues.push("Home module initializes live telemetry fields with seeded literal values");
        }
        if (/(?:\|\||\?\?)\s*['"](?:Up to date|Synced|Repository Active|ONLINE|Healthy|Connected|All good|OK)['"]/.test(homeSource)) {
          issues.push("Home module uses reassuring success defaults for unverified readings");
        }
        const hasAuth = manifest.auth?.plugin === "auth" && manifest.auth.session_verification === true;
        const credentialPanel = Array.isArray(homeEl.events) && homeEl.events.includes("save-token") &&
          Boolean(homeEl.props?.view) && Array.isArray(manifest.secrets) && manifest.secrets.length === 1;
        const ownsCredentialStore = manifest.id === "auth" && hasAuth &&
          Array.isArray(homeEl.events) && homeEl.events.includes("auth-inventory") && homeEl.events.includes("auth-credential-mutate");
        if (!credentialPanel && !ownsCredentialStore && /type\s*=\s*["']password["']|input\.type\s*=\s*["']password["']/.test(homeSource)) {
          issues.push("Home module renders a raw password input instead of routing credentials through Auth");
        }
      }
    }
  }

  // 4. SSSS page-block operation coverage whenever ui/chunks/ is present.
  const chunksDir = path.join(checkoutReal, "ui", "chunks");
  const chunkFiles = ownedFiles.filter((rel) => /^ui\/chunks\/[^/]+\.md$/.test(rel.replace(/\\/g, "/")));
  if (!isBrick && (safeStat(chunksDir)?.isDirectory() || chunkFiles.length > 0)) {
    const coveredOps = new Set();
    let pageBlockCount = 0;
    for (const rel of chunkFiles) {
      const full = resolveConfinedFile(checkoutReal, path.join(checkoutReal, rel));
      if (!full.found) continue;
      const fm = parseChunkFrontmatter(fs.readFileSync(full.found, "utf8"));
      if (!fm || fm.type !== "ui-chunk:chunk") {
        issues.push(`SSSS UI chunk ${rel} is missing type: ui-chunk:chunk frontmatter`);
        continue;
      }
      if (fm.plugin !== manifest.id) {
        issues.push(`SSSS UI chunk ${rel} declares plugin "${fm.plugin}" instead of "${manifest.id}"`);
        continue;
      }
      if (fm.surfaces.includes("page")) {
        pageBlockCount++;
        for (const op of fm.operations) coveredOps.add(op);
      }
    }
    if (pageBlockCount === 0) {
      issues.push("ui/chunks/ contains no validated page-surface SSSS blocks");
    } else if (subcommands.length > 0) {
      // The owning terminal CLI is the only callable surface for explicitly
      // terminal-only operations. Keep the page-block requirement for all others.
      const uncovered = subcommands.filter((s) => s?.terminal_only !== true)
        .map((s) => s?.name).filter((name) => name && !coveredOps.has(name));
      if (uncovered.length > 0) {
        issues.push(`ui/chunks/ page blocks omit declared cli operations: ${uncovered.join(", ")}`);
      }
    }
  }

  // 5. Secret isolation (no ambient process.env.<KEY>; resolve via Auth).
  const secrets = Array.isArray(manifest.secrets) ? manifest.secrets : [];
  if (secrets.length > 0) {
    const runtimeJsFiles = ownedFiles.filter((rel) => {
      const norm = rel.replace(/\\/g, "/");
      return /\.(?:m?js)$/.test(norm) && !norm.startsWith("test/") && !norm.startsWith("docs/");
    });
    for (const secret of secrets) {
      const key = typeof secret?.key === "string" ? secret.key.trim() : "";
      if (!key) continue;
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const envRe = new RegExp(`process\\.env(?:\\.${escaped}|\\[\\s*["']${escaped}["']\\s*\\])`);
      for (const rel of runtimeJsFiles) {
        const full = resolveConfinedFile(checkoutReal, path.join(checkoutReal, rel));
        if (full.found && envRe.test(fs.readFileSync(full.found, "utf8"))) {
          issues.push(`declared secret "${key}" is read from ambient process.env in ${rel}`);
          break;
        }
      }
    }
    if (manifest.id !== "auth") {
      const usesAuth = runtimeJsFiles.some((rel) => {
        const full = resolveConfinedFile(checkoutReal, path.join(checkoutReal, rel));
        return Boolean(full.found && /auth['"],\s*['"]secret|auth\s+secret|loadPluginModule\(\s*['"]auth['"]/.test(fs.readFileSync(full.found, "utf8")));
      });
      if (!usesAuth) {
        issues.push("plugin declares secrets[] without resolving credentials through Auth");
      }
    }
  }

  // 6. Declared ecosystem reuse contract.
  if (manifest.reuse !== undefined) {
    const cmds = manifest.reuse?.commands;
    const owned = manifest.reuse?.owned;
    const validCmds = Array.isArray(cmds) && cmds.every(
      (c) => typeof c === "string" && /^(?:present|prsnt|total-recall)\s+\S/.test(c),
    );
    if (typeof owned !== "string" || !owned.trim() || !validCmds) {
      issues.push("manifest.reuse must declare non-empty owned string and commands[] starting with 'present ' or 'total-recall '");
    } else if (
      manifest.id !== "auth" &&
      secrets.length > 0 &&
      !cmds.some((c) => /^(?:present|prsnt|total-recall)\s+auth\s+secret\b/.test(c))
    ) {
      issues.push("plugin declaring secrets[] with manifest.reuse must include 'present auth secret' in reuse.commands");
    }
  }

  // 7. Standalone host-free capability/ brick contract when present.
  const capDir = path.join(checkoutReal, "capability");
  if (safeStat(capDir)?.isDirectory() || manifest.capability !== undefined) {
    const entryRel = typeof manifest.capability?.entry === "string" && manifest.capability.entry.trim()
      ? manifest.capability.entry.trim()
      : "capability/index.mjs";
    const entryCheck = resolveConfinedFile(checkoutReal, path.resolve(checkoutReal, entryRel));
    if (entryCheck.escaped || !entryCheck.found) {
      issues.push(`declared capability entry not found inside checkout: ${entryRel}`);
    } else {
      const capSrc = fs.readFileSync(entryCheck.found, "utf8");
      if (/total-recall|TOTAL_RECALL_BIN|auth\s+secret/.test(capSrc)) {
        issues.push(`standalone capability ${entryRel} references Total Recall host or Auth CLI`);
      }
      if (/example\.com|example\.org|localhost:\d+/.test(capSrc)) {
        issues.push(`standalone capability ${entryRel} contains placeholder domains or localhost ports`);
      }
      if (/process\.argv|process\.exitCode/.test(capSrc)) {
        issues.push(`standalone capability ${entryRel} accesses process.argv or process.exitCode`);
      }
      if (!/export\s+(?:async\s+)?(?:function|const|class)\b|export\s*\{/.test(capSrc)) {
        issues.push(`standalone capability ${entryRel} exports no callable symbol`);
      }
    }
    if (safeStat(path.join(capDir, "ui"))?.isDirectory()) {
      issues.push("capability/ui must not exist inside a standalone capability brick");
    }
  }

  // 8. Static closed/commercial vs open tier-license coherence.
  const isPaid = Boolean(manifest.monetization?.model && manifest.monetization.model !== "free");
  const isClosed = manifest.distribution?.license === "closed" || isPaid;
  if (isClosed) {
    if (manifest.license !== "UNLICENSED") {
      issues.push(`closed or monetized plugin must set manifest.license="UNLICENSED" (found ${JSON.stringify(manifest.license)})`);
    }
    if (pkg && pkg.private !== true) {
      issues.push("closed or monetized plugin must set package.json \"private\": true");
    }
  }
  if (manifest.license === "UNLICENSED" && (manifest.distribution?.license === "open" || manifest.distribution?.tier === "core")) {
    issues.push("UNLICENSED plugin cannot declare distribution.license=\"open\" or distribution.tier=\"core\"");
  }

  // 9. Present Home clean-substrate isolation (zero cross-plugin telemetry pushes onto Present Home).
  if (manifest.id !== "present-home" && manifest.id !== "vibebrain-remote") {
    const reuseCmds = Array.isArray(manifest.reuse?.commands) ? manifest.reuse.commands : [];
    if (reuseCmds.some((c) => typeof c === "string" && /\b(?:present-home|vibebrain-remote)\s+canvas\b/i.test(c))) {
      issues.push("Present Home clean-substrate violation: manifest.reuse.commands must not invoke the Present Home canvas operation; keep plugin telemetry inside this plugin's own Home");
    }
    const substratePatterns = [
      /\b(?:present-home|vibebrain-remote)\s+canvas\b/i,
      /["'](?:present-home|vibebrain-remote)["']\s*,\s*["']canvas["']/i,
      /\/api\/(?:present-home|vibebrain-remote)\/canvas\b/i,
      /["'`][^"'`\n]*present-canvas\.json\b/i,
      /\.promoteToHome\s*\(/,
      /\bpromoteToHome\s*\?\.\s*\(/,
    ];
    const runtimeFiles = ownedFiles.filter((rel) => {
      const norm = rel.replace(/\\/g, "/");
      return /\.(?:m?js)$/.test(norm) && !norm.startsWith("test/") && !norm.startsWith("docs/");
    });
    for (const rel of runtimeFiles) {
      const full = resolveConfinedFile(checkoutReal, path.join(checkoutReal, rel));
      if (!full.found) continue;
      const src = fs.readFileSync(full.found, "utf8");
      if (substratePatterns.some((pat) => pat.test(src))) {
        issues.push(`Present Home clean-substrate violation in ${rel}: non-present-home plugins must keep telemetry in their own Plugin Home and never push to Present Home canvas or promoteToHome`);
      }
    }
  }

  return {
    ok: issues.length === 0,
    issues,
  };
}

export function auditLifecycleCheckout({
  pathArg,
  pluginId,
  cwd = process.cwd(),
  pluginsDir,
  installedPlugins,
  registeredBrains,
  expectedVersions,
  releaseReceipt,
  gitRunner = defaultGitRunner,
  probe = defaultTotalRecallJson,
} = {}) {
  const brains = registeredBrains !== undefined
    ? registeredBrains
    : defaultTotalRecallJson(["brain", "list", "--json"]);

  const checkout = resolvePluginCheckout({
    pathArg,
    pluginId,
    cwd,
    pluginsDir,
    installedPlugins,
    registeredBrains: brains,
  });

  const manifestPath = path.join(checkout, "plugin.json");
  let manifest = null;
  let manifestError = null;
  if (!safeStat(manifestPath)?.isFile()) {
    manifestError = "plugin.json is missing";
  } else {
    try {
      manifest = readJson(manifestPath);
      if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
        manifestError = "plugin.json must be a JSON object";
      }
    } catch (error) {
      manifestError = `plugin.json is invalid JSON: ${error.message}`;
    }
  }

  const expected = expectedVersions ?? resolveExpectedVersions();
  const gitRoot = checkGitRoot(checkout, gitRunner);
  const checks = {
    package: checkPackage(checkout, expected),
    skills: checkSkills(checkout, manifest, manifestError),
    brainAndSsss: checkBrainAndSsss(checkout, brains, probe),
    qualityGates: checkQualityGates(checkout, probe),
    projectDocs: checkProjectDocs(checkout),
    homeUi: checkHomeUi(checkout, manifest, manifestError),
    conformance: checkConformance(checkout, manifest, manifestError),
    gitRemote: checkGitRemote(checkout, gitRunner, gitRoot),
    gitStatus: checkGitStatus(checkout, gitRunner, gitRoot),
  };

  if (releaseReceipt !== undefined)
    checks.releaseEvidence=checkReleaseEvidence(checkout,probe,releaseReceipt,checks.qualityGates.gateIds);

  const failedChecks = Object.entries(checks)
    .filter(([, result]) => !result.ok)
    .map(([name]) => name);

  return {
    ok: failedChecks.length === 0,
    pluginId: manifest?.id ?? pluginId ?? path.basename(checkout),
    checkout,
    releaseEvidenceVerified: checks.releaseEvidence?.ok === true,
    checks,
    failedChecks,
  };
}

export function auditAllPluginLifecycles({
  pluginsDir = path.join(os.homedir(), ".agent", "skills", "total-recall", "plugins"),
  registeredBrains,
  expectedVersions,
  gitRunner = defaultGitRunner,
  probe = defaultTotalRecallJson,
} = {}) {
  const brains = registeredBrains !== undefined
    ? registeredBrains
    : defaultTotalRecallJson(["brain", "list", "--json"]);
  const expected = expectedVersions ?? resolveExpectedVersions();

  const results = [];
  const checkSummary = {};
  if (safeStat(pluginsDir)?.isDirectory()) {
    const entries = fs.readdirSync(pluginsDir).filter((name) => !name.startsWith(".")).sort();
    for (const name of entries) {
      const candidate = path.join(pluginsDir, name);
      const real = safeRealpath(candidate);
      if (!real || !safeStat(real)?.isDirectory()) continue;
      if (!safeStat(path.join(real, "plugin.json"))?.isFile()) continue;
      const report = auditLifecycleCheckout({
        pathArg: real,
        registeredBrains: brains,
        expectedVersions: expected,
        gitRunner,
        probe,
      });
      results.push(report);
      for (const [checkName, checkResult] of Object.entries(report.checks)) {
        if (!checkSummary[checkName]) checkSummary[checkName] = { pass: 0, fail: 0 };
        if (checkResult.ok) checkSummary[checkName].pass += 1;
        else checkSummary[checkName].fail += 1;
      }
    }
  }

  const compliant = results.filter((r) => r.ok).length;
  const failedCount = results.length - compliant;
  return {
    ok: failedCount === 0,
    total: results.length,
    compliant,
    failedCount,
    checkSummary,
    results,
  };
}

export function formatLifecycleReport(report) {
  if (Array.isArray(report?.results)) {
    const lines = [
      `Plugin lifecycle fleet audit: ${report.compliant}/${report.total} compliant (${report.failedCount} failed)`,
    ];
    for (const [checkName, counts] of Object.entries(report.checkSummary || {})) {
      lines.push(`  ${checkName}: ${counts.pass}/${report.total} pass (${counts.fail} fail)`);
    }
    for (const item of report.results.filter((r) => !r.ok)) {
      lines.push(`  [FAIL] ${item.pluginId}: ${item.failedChecks.join(", ")}`);
    }
    return lines;
  }
  const lines = [
    `Plugin lifecycle audit (${report.pluginId}): ${report.ok ? "PASS" : "FAIL"} — ${report.checkout}`,
  ];
  for (const [name, result] of Object.entries(report.checks)) {
    const badge = result.ok ? "PASS" : "FAIL";
    const detail = result.issues?.length ? ` — ${result.issues.join("; ")}` : "";
    lines.push(`  [${badge}] ${name}${detail}`);
  }
  return lines;
}
