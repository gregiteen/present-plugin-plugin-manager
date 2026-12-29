import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const DEFAULT_PLUGINS_DIR = path.join(os.homedir(), ".agent", "skills", "total-recall", "plugins");

export const PREVIEW_VIEWPORTS = Object.freeze({
  desktop: { id: "desktop", label: "Desktop 1440px", width: 1440 },
  tablet: { id: "tablet", label: "Tablet 768px", width: 768 },
  mobile: { id: "mobile", label: "Mobile 390px", width: 390 },
  full: { id: "full", label: "Full Width", width: null },
});

export const PREVIEW_STATES = Object.freeze([
  "ready",
  "empty",
  "secret-missing",
  "provider-error",
  "stale",
]);

const PASSWORD_INPUT_PATTERNS = [
  /<input[^>]+type\s*=\s*["']password["']/i,
  /\btype\s*:\s*["']password["']/i,
  /setAttribute\(\s*["']type["']\s*,\s*["']password["']\s*\)/i,
];

const SOCIAL_PROOF_PATTERNS = [
  /\bstargazers_count\b/i,
  /\bforks_count\b/i,
  /\bwatchers_count\b/i,
  /\bdownload_count\b/i,
];

const PRESENT_HOME_SUBSTRATE_PATTERNS = [
  /\b(?:present-home|vibebrain-remote)\s+canvas\b/i,
  /["'](?:present-home|vibebrain-remote)["']\s*,\s*["']canvas["']/i,
  /\/api\/(?:present-home|vibebrain-remote)\/canvas\b/i,
  /\bpresent-canvas\.json\b/i,
  /\.promoteToHome\s*\(/,
  /\bpromoteToHome\s*\?\.\s*\(/,
];

const PRESENT_HOME_IDS = new Set(["present-home", "vibebrain-remote"]);

export function resolvePreviewTarget({
  pathArg = null,
  pluginId = null,
  cwd = process.cwd(),
  pluginsDir = DEFAULT_PLUGINS_DIR,
} = {}) {
  let checkoutDir;
  if (pathArg) {
    checkoutDir = path.resolve(cwd, pathArg);
  } else if (pluginId) {
    let candidate = path.join(pluginsDir, pluginId);
    if (!fs.existsSync(candidate) && fs.existsSync(pluginsDir)) {
      for (const entry of fs.readdirSync(pluginsDir).filter((n) => !n.startsWith("."))) {
        const entryDir = path.join(pluginsDir, entry);
        const mp = path.join(entryDir, "plugin.json");
        if (!fs.existsSync(mp)) continue;
        try {
          const parsed = JSON.parse(fs.readFileSync(mp, "utf8"));
          if (parsed?.id === pluginId) {
            candidate = entryDir;
            break;
          }
        } catch { /* ignore */ }
      }
    }
    if (!fs.existsSync(candidate)) {
      throw new Error(`Installed plugin "${pluginId}" not found under ${pluginsDir}`);
    }
    checkoutDir = fs.realpathSync(candidate);
  } else {
    checkoutDir = path.resolve(cwd);
  }

  const manifestPath = path.join(checkoutDir, "plugin.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`No plugin.json found at ${checkoutDir}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (!manifest || typeof manifest.id !== "string" || !manifest.id.trim()) {
    throw new Error(`Invalid plugin.json at ${manifestPath}: missing string "id"`);
  }
  return { checkoutDir, manifestPath, manifest };
}

export function parseDesignTokens(designMdText = "") {
  const tokens = {};
  const fmMatch = String(designMdText || "").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) return tokens;

  const lines = fmMatch[1].split(/\r?\n/);
  let currentGroup = null;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (!rawLine.startsWith(" ") && !rawLine.startsWith("\t") && trimmed.endsWith(":")) {
      currentGroup = trimmed.slice(0, -1).trim().toLowerCase();
      continue;
    }
    if (currentGroup === "palette" || currentGroup === "color" || currentGroup === "colors") {
      const m = trimmed.match(/^([a-zA-Z0-9_-]+)\s*:\s*["']?([^"'\n#]+|#[0-9a-fA-F]{3,8})["']?\s*$/);
      if (m) {
        const key = m[1].trim().toLowerCase();
        const val = m[2].trim();
        tokens[`--color-${key}`] = val;
      }
    }
  }
  return tokens;
}

export function formatTokensCss(tokens = {}) {
  const entries = Object.entries(tokens);
  if (entries.length === 0) {
    return ":root {\n  --color-background: #0b1120;\n  --color-surface: #0f172a;\n  --color-border: #334155;\n  --color-text: #e2e8f0;\n  --color-muted: #94a3b8;\n  --color-primary: #3b82f6;\n  --color-accent: #38bdf8;\n  --color-success: #4ade80;\n  --color-warning: #facc15;\n  --color-danger: #f87171;\n}\n";
  }
  const lines = entries.map(([k, v]) => `  ${k}: ${v};`);
  return `:root {\n${lines.join("\n")}\n}\n`;
}

export function auditSurfaceReadiness(moduleSource = "") {
  const src = String(moduleSource || "");
  const usesPhVars = /--ph-[a-z0-9-]+/i.test(src);
  const hasBoundedScroll = /overscroll-behavior\s*:\s*contain/i.test(src);
  const usesHostSurface = /(?:\b(?:this\.)?_?host|\bvalue)\??\.surface\b|\bsurface\??\.(?:theme|onThemeChange|transferArtifact)\b/i.test(src);
  const responsiveReady = !/min-width\s*:\s*(?:[4-9]\d{2}|[1-9]\d{3})px/i.test(src);
  return {
    usesPhVars,
    hasBoundedScroll,
    usesHostSurface,
    responsiveReady,
    ready: usesPhVars && hasBoundedScroll && usesHostSurface && responsiveReady,
  };
}

export function auditPreviewStatic(checkoutDir, manifest) {
  const issues = [];
  const warnings = [];
  const checkedFiles = [];

  const isBrick = Boolean(
    manifest?.brick === true ||
    manifest?.kind === "brick" ||
    manifest?.type === "brick" ||
    manifest?.ui === false
  );
  if (isBrick) {
    return {
      ok: true,
      pluginId: manifest.id,
      isBrick: true,
      tag: null,
      moduleRel: null,
      modulePath: null,
      designRel: manifest?.ui?.design_tokens || "DESIGN.md",
      tokenCount: 0,
      chunkCount: 0,
      surfaceReadiness: { usesPhVars: false, hasBoundedScroll: false, usesHostSurface: false, responsiveReady: true, ready: true },
      checkedFiles,
      issues,
      warnings,
    };
  }

  const homeId = manifest?.ui?.home;
  const isWorkflowHome = Boolean(
    manifest?.archetype === "workflow-home" ||
    (manifest?.workflowHome && typeof manifest.workflowHome === "object" && !Array.isArray(manifest.workflowHome))
  );
  if (isWorkflowHome && (!homeId || homeId === "default-surface")) {
    return {
      ok: true,
      pluginId: manifest.id,
      isWorkflowHome: true,
      tag: "ph-workflow-surface",
      moduleRel: "default-surface",
      modulePath: null,
      designRel: manifest?.ui?.design_tokens || "DESIGN.md",
      tokenCount: 0,
      chunkCount: 0,
      surfaceReadiness: { usesPhVars: true, hasBoundedScroll: true, usesHostSurface: true, responsiveReady: true, ready: true },
      checkedFiles,
      issues,
      warnings,
    };
  }

  const elements = Array.isArray(manifest?.ui?.elements) ? manifest.ui.elements : [];
  const homeEl = elements.find((e) => e && e.id === homeId) || elements[0] || null;

  if (!homeId || !homeEl || !homeEl.module || !homeEl.tag) {
    issues.push("Manifest does not declare a valid ui.home panel element with module and tag.");
  }

  let modulePath = null;
  let moduleSource = "";
  if (homeEl?.module) {
    const resolvedCheckout = fs.realpathSync(checkoutDir);
    const candidate = path.resolve(resolvedCheckout, homeEl.module);
    if (!fs.existsSync(candidate)) {
      issues.push(`Declared Home UI module not found: ${homeEl.module}`);
    } else {
      const realModule = fs.realpathSync(candidate);
      if (!realModule.startsWith(resolvedCheckout + path.sep) && realModule !== resolvedCheckout) {
        issues.push(`Declared Home UI module escapes checkout boundary: ${homeEl.module}`);
      } else {
        modulePath = realModule;
        checkedFiles.push(path.relative(resolvedCheckout, realModule));
        moduleSource = fs.readFileSync(realModule, "utf8");
        if (!moduleSource.includes(homeEl.tag)) {
          issues.push(`Home UI module ${homeEl.module} does not register custom element "${homeEl.tag}".`);
        }
        if (manifest.id !== "auth") {
          for (const pat of PASSWORD_INPUT_PATTERNS) {
            if (pat.test(moduleSource)) {
              issues.push(`Credential isolation violation: ${homeEl.module} contains a password input outside tr-plugin-auth.`);
              break;
            }
          }
        }
        for (const pat of SOCIAL_PROOF_PATTERNS) {
          if (pat.test(moduleSource)) {
            issues.push(`Zero social-proof violation: ${homeEl.module} references forbidden popularity metric (${pat.source}).`);
            break;
          }
        }
        if (!PRESENT_HOME_IDS.has(manifest.id)) {
          for (const pat of PRESENT_HOME_SUBSTRATE_PATTERNS) {
            if (pat.test(moduleSource)) {
              issues.push(`Present Home clean-substrate violation: ${homeEl.module} pushes telemetry or artifacts onto Present Home (${pat.source}); keep all plugin telemetry inside this plugin's own Home.`);
              break;
            }
          }
        }
      }
    }
  }

  const surfaceReadiness = auditSurfaceReadiness(moduleSource);
  if (moduleSource) {
    if (!surfaceReadiness.usesPhVars) {
      warnings.push("Home UI does not inherit Present Home --ph-* surface tokens (light/dark adaptability).");
    }
    if (!surfaceReadiness.hasBoundedScroll) {
      warnings.push("Home UI does not declare overscroll-behavior: contain for bounded Plugin Home scrolling.");
    }
    if (!surfaceReadiness.usesHostSurface) {
      warnings.push("Home UI does not integrate host.surface (light/dark theme sync).");
    }
    if (!surfaceReadiness.responsiveReady) {
      warnings.push("Home UI contains a fixed min-width > 390px that may overflow on mobile.");
    }
  }

  const designRel = manifest?.ui?.design_tokens || "DESIGN.md";
  const designPath = path.resolve(checkoutDir, designRel);
  let tokens = {};
  if (!fs.existsSync(designPath)) {
    issues.push(`Missing design tokens file: ${designRel}`);
  } else {
    checkedFiles.push(designRel);
    const designText = fs.readFileSync(designPath, "utf8");
    tokens = parseDesignTokens(designText);
    if (Object.keys(tokens).length === 0) {
      warnings.push(`${designRel} has no palette tokens in YAML frontmatter.`);
    }
  }

  const chunksDir = path.join(checkoutDir, "ui", "chunks");
  const chunkFiles = fs.existsSync(chunksDir)
    ? fs.readdirSync(chunksDir).filter((f) => f.endsWith(".md")).sort()
    : [];
  if (chunkFiles.length === 0) {
    warnings.push("No SSSS UI chunks found under ui/chunks/*.md.");
  } else {
    for (const f of chunkFiles) checkedFiles.push(path.join("ui", "chunks", f));
  }

  return {
    ok: issues.length === 0,
    pluginId: manifest.id,
    tag: homeEl?.tag || null,
    moduleRel: homeEl?.module || null,
    modulePath,
    designRel,
    tokenCount: Object.keys(tokens).length,
    chunkCount: chunkFiles.length,
    surfaceReadiness,
    checkedFiles,
    issues,
    warnings,
  };
}

export function auditAllPreviewStatic({ pluginsDir = DEFAULT_PLUGINS_DIR } = {}) {
  const results = [];
  const surfaceSummary = {
    usesPhVars: 0,
    hasBoundedScroll: 0,
    usesHostSurface: 0,
    responsiveReady: 0,
    fullySurfaceReady: 0,
  };
  if (fs.existsSync(pluginsDir)) {
    for (const name of fs.readdirSync(pluginsDir).filter((n) => !n.startsWith(".")).sort()) {
      const candidate = path.join(pluginsDir, name);
      if (!fs.existsSync(candidate) || !fs.statSync(candidate).isDirectory()) continue;
      const realDir = fs.realpathSync(candidate);
      const manifestPath = path.join(realDir, "plugin.json");
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        const report = auditPreviewStatic(realDir, manifest);
        results.push(report);
        const sr = report.surfaceReadiness;
        if (sr?.usesPhVars) surfaceSummary.usesPhVars += 1;
        if (sr?.hasBoundedScroll) surfaceSummary.hasBoundedScroll += 1;
        if (sr?.usesHostSurface) surfaceSummary.usesHostSurface += 1;
        if (sr?.responsiveReady) surfaceSummary.responsiveReady += 1;
        if (sr?.ready) surfaceSummary.fullySurfaceReady += 1;
      } catch (error) {
        results.push({
          ok: false,
          pluginId: name,
          issues: [`Failed to inspect plugin.json: ${error.message}`],
          warnings: [],
        });
      }
    }
  }
  const compliant = results.filter((r) => r.ok).length;
  return {
    ok: compliant === results.length,
    total: results.length,
    compliant,
    failedCount: results.length - compliant,
    surfaceSummary,
    results,
  };
}

export function buildStateFixture(stateName = "ready", manifest = { id: "plugin-manager", version: "0.1.6" }) {
  const state = PREVIEW_STATES.includes(stateName) ? stateName : "ready";
  if (state === "empty") {
    return {
      state,
      responses: {
        "audit-skills": { ok: true, total: 0, compliant: 0, missing: [], plugins: [] },
        list: "No plugins installed.",
        search: {
          ok: true,
          query: "",
          channelsStatus: {
            installed: { ok: true, count: 0 },
            official: { ok: true, verified: true, count: 0 },
            community: { ok: true, offline: false, count: 0 },
            peer: { ok: true, offline: false, count: 0 },
          },
          total: 0,
          plugins: [],
        },
        available: "No bundled plugins available.",
        peers: "No mesh peers online.",
        "audit-visibility": { ok: true, total: 0, compliant: 0, violations: [] },
        "audit-lifecycle": { ok: true, pluginId: manifest.id, checks: [] },
        "dependency-audit": { checkoutCount: 0, installedPlugins: 0, owners: [], groups: [] },
      },
    };
  }

  if (state === "secret-missing") {
    return {
      state,
      error: "Auth-backed github_token is not configured. Store it via 'total-recall auth secret set github_token --stdin' before running remote GitHub operations.",
      responses: {
        "audit-skills": { ok: true, total: 2, compliant: 2, missing: [], plugins: [
          { id: "plugin-manager", version: manifest.version || "0.1.6", compliant: true, tier: "core", license: "MIT", brickReady: false },
          { id: "domains", version: "1.0.0", compliant: true, tier: "commercial", license: "UNLICENSED", brickReady: false },
        ] },
        "audit-visibility": { ok: false, error: "Auth-backed github_token unavailable. Run: total-recall auth secret set github_token --stdin" },
      },
    };
  }

  if (state === "provider-error") {
    return {
      state,
      error: "Upstream provider returned HTTP 503 Service Unavailable. Retry or switch to --offline mode.",
      responses: {},
    };
  }

  if (state === "stale") {
    return {
      state,
      responses: {
        "audit-skills": {
          ok: false,
          total: 3,
          compliant: 2,
          missing: [{ id: "legacy-connector", hasSkillsArr: false, hasSkillFile: false, missingSkillFiles: ["SKILL.md"] }],
          plugins: [
            { id: "plugin-manager", version: manifest.version || "0.1.6", compliant: true, tier: "core", license: "MIT", brickReady: false },
            { id: "stripe", version: "0.4.0", compliant: true, tier: "open", license: "MIT", brickReady: true },
            { id: "legacy-connector", version: "0.1.0", compliant: false, missing: true, tier: "open", license: "MIT", brickReady: false },
          ],
        },
        list: "3 plugins installed (1 needs SKILL.md update).",
        search: {
          ok: true,
          query: "",
          channelsStatus: {
            installed: { ok: true, count: 3 },
            official: { ok: true, verified: true, count: 19 },
            community: { ok: false, offline: true, count: 0, error: "Offline preview" },
            peer: { ok: false, offline: true, count: 0 },
          },
          total: 2,
          plugins: [
            { id: "stripe", name: "Stripe", version: "0.4.0", description: "Open-source Stripe payment rails brick.", license: "MIT", tier: "open", installed: true, officialVerified: true, brickReady: true, channels: ["installed", "official"], installHint: "stripe" },
            { id: "domains", name: "Domains", version: "1.0.0", description: "Managed domain registrar & DNS operations.", license: "UNLICENSED", tier: "commercial", installed: false, officialVerified: true, brickReady: false, channels: ["official"], installHint: "official:domains" },
          ],
        },
        "audit-visibility": { ok: false, total: 3, compliant: 2, violations: [{ pluginId: "legacy-connector", issue: "Missing LICENSE file" }] },
        "audit-lifecycle": { ok: false, pluginId: manifest.id, checks: [{ name: "manifest.skills", ok: false, detail: "Stale preview fixture" }] },
        "dependency-audit": { checkoutCount: 3, installedPlugins: 3, owners: [], groups: [{ version: "3.39.1", duplicated: true }] },
      },
    };
  }

  return {
    state: "ready",
    responses: {
      "audit-skills": {
        ok: true,
        total: 4,
        compliant: 4,
        missing: [],
        plugins: [
          { id: "plugin-manager", version: manifest.version || "0.1.6", compliant: true, tier: "core", license: "MIT", brickReady: false },
          { id: "stripe", version: "0.4.0", compliant: true, tier: "open", license: "MIT", brickReady: true },
          { id: "payments", version: "0.2.0", compliant: true, tier: "open", license: "MIT", brickReady: true },
          { id: "domains", version: "1.0.0", compliant: true, tier: "commercial", license: "UNLICENSED", brickReady: false },
        ],
      },
      list: "plugin-manager (linked)\nstripe (linked)\npayments (linked)\ndomains (linked, commercial)",
      search: {
        ok: true,
        query: "",
        channelsStatus: {
          installed: { ok: true, count: 4 },
          official: { ok: true, verified: true, count: 19 },
          community: { ok: true, offline: false, count: 2 },
          peer: { ok: true, offline: false, count: 1 },
        },
        total: 4,
        plugins: [
          { id: "plugin-manager", name: "Plugin Manager", version: manifest.version || "0.1.6", description: "Autonomous plugin lifecycle manager and app scaffolder.", license: "MIT", tier: "core", installed: true, officialVerified: true, brickReady: false, channels: ["installed", "bundled", "official"], installHint: "plugin-manager" },
          { id: "stripe", name: "Stripe", version: "0.4.0", description: "Open-source Stripe payment rails with host-free capability brick.", license: "MIT", tier: "open", installed: true, officialVerified: true, brickReady: true, channels: ["installed", "official"], installHint: "stripe" },
          { id: "domains", name: "Domains", version: "1.0.0", description: "Commercial domain registration and DNS automation.", license: "UNLICENSED", tier: "commercial", installed: true, officialVerified: true, brickReady: false, channels: ["installed", "official"], installHint: "official:domains" },
          { id: "notion-sync", name: "Notion Sync", version: "main", description: "Community Notion workspace sync plugin.", license: "MIT", tier: "open", installed: false, officialVerified: false, brickReady: true, channels: ["community"], installHint: "github:community/tr-plugin-notion-sync@<40-char-sha>", requiresCommitPin: true },
        ],
      },
      available: "19 bundled core plugins available.",
      peers: "1 mesh peer online (cloud-node).",
      info: { id: "plugin-manager", version: manifest.version || "0.1.6", source: "linked", tier: "core", license: "MIT" },
      "audit-visibility": { ok: true, total: 4, compliant: 4, violations: [] },
      "audit-lifecycle": { ok: true, pluginId: manifest.id, checks: [{ name: "manifest", ok: true }, { name: "ui.home", ok: true }, { name: "skills", ok: true }] },
      "dependency-audit": { checkoutCount: 4, installedPlugins: 4, owners: [], groups: [] },
      dev: { ok: true, pluginId: manifest.id, issues: [], warnings: [] },
    },
  };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderFrameHtml({ manifest, tag, state = "ready", surface = "ink-dark" }) {
  const safeState = PREVIEW_STATES.includes(state) ? state : "ready";
  const safeSurface = surface === "sheer-white" ? "sheer-white" : "ink-dark";
  const fixture = buildStateFixture(safeState, manifest);
  const safeTag = String(tag || "div").replace(/[^a-z0-9-]/gi, "");

  return `<!doctype html>
<html lang="en" data-ph-surface="${safeSurface}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(manifest.name || manifest.id)} — Preview Frame</title>
  <link id="tokens-css" rel="stylesheet" href="/tokens.css" />
  <style id="ph-surface-vars">
    :root[data-ph-surface="sheer-white"] {
      --ph-stage-bg: #ffffff;
      --ph-obj-bg: #f8fafc;
      --ph-obj-ink: #0f172a;
      --ph-obj-muted: #475569;
      --ph-obj-border: #cbd5e1;
      --ph-radius: 10px;
    }
    :root[data-ph-surface="ink-dark"] {
      --ph-stage-bg: #0b1120;
      --ph-obj-bg: #0f172a;
      --ph-obj-ink: #e2e8f0;
      --ph-obj-muted: #94a3b8;
      --ph-obj-border: #334155;
      --ph-radius: 10px;
    }
    html, body { margin: 0; padding: 0; background: var(--ph-stage-bg, var(--color-background, #0b1120)); color: var(--ph-obj-ink, var(--color-text, #e2e8f0)); min-height: 100vh; }
  </style>
</head>
<body>
  <${safeTag} id="plugin-root"></${safeTag}>
  <script type="module">
    const fixture = ${JSON.stringify(fixture)};
    const root = document.getElementById("plugin-root");
    let currentSurface = ${JSON.stringify(safeSurface)};
    const themeListeners = new Set();
    const previewArtifacts = [];
    const currentTheme = () => ({ surface: currentSurface, darkMode: currentSurface === "ink-dark", cssVars: "" });

    window.addEventListener("message", (event) => {
      if (event.data?.type === "pm-surface-theme" && (event.data.surface === "sheer-white" || event.data.surface === "ink-dark")) {
        currentSurface = event.data.surface;
        document.documentElement.dataset.phSurface = currentSurface;
        const next = currentTheme();
        for (const fn of themeListeners) { try { fn(next); } catch {} }
      }
    });

    await import("/module.js?v=" + Date.now());
    root.host = {
      surface: {
        sharedAesthetic: true,
        theme: () => currentTheme(),
        onThemeChange(fn) {
          if (typeof fn !== "function") return () => {};
          themeListeners.add(fn);
          return () => themeListeners.delete(fn);
        },
        artifacts: () => [...previewArtifacts],
        async emitArtifact(artifact) {
          previewArtifacts.push(artifact);
          return { ok: true, previewFixture: true, artifact };
        },
        async removeArtifact(id) {
          const idx = previewArtifacts.findIndex((a) => a?.id === id);
          if (idx >= 0) previewArtifacts.splice(idx, 1);
          return { ok: true, previewFixture: true, removed: id };
        },
        async transferArtifact(artifactId, targetPluginId) {
          return { ok: true, previewFixture: true, transferred: artifactId, targetPluginId };
        },
      },
      async run(cmd, args = []) {
        if (fixture.error && (cmd === "audit-visibility" || fixture.state === "provider-error")) {
          throw new Error(fixture.error);
        }
        if (cmd in fixture.responses) return fixture.responses[cmd];
        return { ok: true, previewFixture: true, state: fixture.state, command: cmd, args };
      }
    };

    function reportChecks() {
      const overflowX = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
      const shadow = root.shadowRoot;
      const passwordInputs = shadow ? shadow.querySelectorAll('input[type="password"]').length : 0;
      const buttons = shadow ? [...shadow.querySelectorAll('button')] : [];
      const smallTargets = buttons.filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.height < 40;
      }).length;
      window.parent?.postMessage({
        type: "pm-dev-checks",
        width: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        overflowX,
        passwordInputs,
        smallTargets,
      }, "*");
    }
    setTimeout(reportChecks, 250);
    window.addEventListener("resize", () => setTimeout(reportChecks, 100));
  </script>
</body>
</html>`;
}

export function renderPreviewShellHtml({ manifest, staticAudit, initialState = "ready", initialViewport = "desktop" }) {
  const safeState = PREVIEW_STATES.includes(initialState) ? initialState : "ready";
  const safeVp = PREVIEW_VIEWPORTS[initialViewport] ? initialViewport : "desktop";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Plugin Manager Dev Preview · ${escapeHtml(manifest.name || manifest.id)}</title>
  <link id="shell-tokens" rel="stylesheet" href="/tokens.css" />
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #020617; color: var(--color-text, #e2e8f0); font: 13px/1.4 system-ui, -apple-system, sans-serif; }
    .toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 16px; background: var(--color-surface, #0f172a); border-bottom: 1px solid var(--color-border, #334155); }
    .group { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .btn { min-height: 36px; padding: 0 10px; border-radius: 6px; border: 1px solid var(--color-border, #334155);
      background: var(--color-background, #0b1120); color: var(--color-text, #e2e8f0); font: 600 12px/1 inherit; cursor: pointer; }
    .btn.active { background: var(--color-primary, #3b82f6); border-color: transparent; color: #fff; }
    select { min-height: 36px; padding: 0 10px; border-radius: 6px; border: 1px solid var(--color-border, #334155);
      background: var(--color-background, #0b1120); color: var(--color-text, #e2e8f0); font: 600 12px/1 inherit; }
    .pill { display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; font: 700 11px/1 inherit; text-transform: uppercase; }
    .pill.ok { background: var(--color-success, #4ade80); color: #052e16; }
    .pill.bad { background: var(--color-danger, #f87171); color: #2d0707; }
    .stage { display: flex; justify-content: center; padding: 16px; overflow-x: auto; }
    iframe { border: 1px solid var(--color-border, #334155); border-radius: 10px; background: var(--color-background, #0b1120);
      height: calc(100vh - 96px); transition: width 150ms ease; }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="group">
      <strong>${escapeHtml(manifest.name || manifest.id)}</strong>
      <span style="color:var(--color-muted,#94a3b8)">v${escapeHtml(manifest.version || "0.0.0")} · &lt;${escapeHtml(staticAudit.tag || "unknown")}&gt;</span>
      <span id="static-pill" class="pill ${staticAudit.ok ? "ok" : "bad"}">${staticAudit.ok ? "Static OK" : `${staticAudit.issues.length} Static Issue(s)`}</span>
      <span id="dom-pill" class="pill ok">DOM Checking…</span>
    </div>
    <div class="group" role="group" aria-label="Viewport presets">
      ${Object.values(PREVIEW_VIEWPORTS).map((vp) => `<button class="btn${vp.id === safeVp ? " active" : ""}" data-vp="${vp.id}">${vp.label}</button>`).join("")}
    </div>
    <div class="group" role="group" aria-label="Surface theme">
      <button class="btn" data-surface="sheer-white">Light Surface</button>
      <button class="btn active" data-surface="ink-dark">Dark Surface</button>
    </div>
    <div class="group">
      <label for="state-select" style="color:var(--color-muted,#94a3b8)">State:</label>
      <select id="state-select">
        ${PREVIEW_STATES.map((s) => `<option value="${s}"${s === safeState ? " selected" : ""}>${s}</option>`).join("")}
      </select>
      <span id="reload-status" style="color:var(--color-accent,#38bdf8)">Live watch active</span>
    </div>
  </div>
  <div class="stage">
    <iframe id="preview-frame" title="Plugin Home Preview" src="/frame?state=${encodeURIComponent(safeState)}" style="width:${PREVIEW_VIEWPORTS[safeVp].width ? PREVIEW_VIEWPORTS[safeVp].width + "px" : "100%"}"></iframe>
  </div>
  <script>
    const frame = document.getElementById("preview-frame");
    const stateSelect = document.getElementById("state-select");
    const domPill = document.getElementById("dom-pill");
    const reloadStatus = document.getElementById("reload-status");
    const vpWidths = { desktop: "1440px", tablet: "768px", mobile: "390px", full: "100%" };

    document.querySelectorAll("[data-vp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-vp]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        frame.style.width = vpWidths[btn.dataset.vp] || "100%";
      });
    });

    let activeSurface = "ink-dark";
    document.querySelectorAll("[data-surface]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-surface]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        activeSurface = btn.dataset.surface;
        frame.contentWindow?.postMessage({ type: "pm-surface-theme", surface: activeSurface }, "*");
      });
    });

    stateSelect.addEventListener("change", () => {
      frame.src = "/frame?state=" + encodeURIComponent(stateSelect.value) + "&surface=" + encodeURIComponent(activeSurface) + "&t=" + Date.now();
    });

    window.addEventListener("message", (event) => {
      const data = event.data;
      if (!data || data.type !== "pm-dev-checks") return;
      const problems = [];
      if (data.overflowX) problems.push("horizontal overflow");
      if (data.passwordInputs > 0) problems.push("password input");
      if (problems.length === 0) {
        domPill.className = "pill ok";
        domPill.textContent = "DOM OK · " + data.width + "px";
      } else {
        domPill.className = "pill bad";
        domPill.textContent = "DOM: " + problems.join(", ");
      }
    });

    const es = new EventSource("/events");
    es.addEventListener("reload", () => {
      reloadStatus.textContent = "Reloaded " + new Date().toLocaleTimeString();
      const link = document.getElementById("shell-tokens");
      if (link) link.href = "/tokens.css?t=" + Date.now();
      frame.src = "/frame?state=" + encodeURIComponent(stateSelect.value) + "&t=" + Date.now();
    });
  </script>
</body>
</html>`;
}

export async function createDevPreviewServer({
  pathArg = null,
  pluginId = null,
  port = 0,
  host = "127.0.0.1",
  watch = true,
  cwd = process.cwd(),
  pluginsDir = DEFAULT_PLUGINS_DIR,
} = {}) {
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    throw new Error("Plugin Manager dev preview is loopback-only (127.0.0.1). Refusing non-loopback host.");
  }

  const target = resolvePreviewTarget({ pathArg, pluginId, cwd, pluginsDir });
  let staticAudit = auditPreviewStatic(target.checkoutDir, target.manifest);
  const sseClients = new Set();
  const watchers = [];

  const broadcastReload = (reason = "file-change") => {
    try {
      const freshManifest = JSON.parse(fs.readFileSync(target.manifestPath, "utf8"));
      target.manifest = freshManifest;
      staticAudit = auditPreviewStatic(target.checkoutDir, freshManifest);
    } catch { /* keep last good manifest until save finishes */ }
    const payload = `event: reload\ndata: ${JSON.stringify({ reason, at: new Date().toISOString() })}\n\n`;
    for (const res of sseClients) {
      try { res.write(payload); } catch { sseClients.delete(res); }
    }
  };

  if (watch) {
    const watchPaths = [
      target.manifestPath,
      path.join(target.checkoutDir, staticAudit.designRel || "DESIGN.md"),
      path.join(target.checkoutDir, "ui"),
    ];
    for (const wp of watchPaths) {
      if (!fs.existsSync(wp)) continue;
      try {
        const w = fs.watch(wp, { recursive: fs.statSync(wp).isDirectory() }, (_evt, filename) => {
          broadcastReload(filename || path.basename(wp));
        });
        watchers.push(w);
      } catch { /* ignore unsupported recursive watch */ }
    }
  }

  const server = http.createServer((req, res) => {
    const urlObj = new URL(req.url || "/", `http://${host}`);
    const pathname = urlObj.pathname;

    if (pathname === "/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
        Connection: "keep-alive",
      });
      res.write(": connected\n\n");
      sseClients.add(res);
      req.on("close", () => sseClients.delete(res));
      return;
    }

    if (pathname === "/api/audit") {
      staticAudit = auditPreviewStatic(target.checkoutDir, target.manifest);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(staticAudit, null, 2));
      return;
    }

    if (pathname === "/tokens.css") {
      const designPath = path.resolve(target.checkoutDir, staticAudit.designRel || "DESIGN.md");
      const designText = fs.existsSync(designPath) ? fs.readFileSync(designPath, "utf8") : "";
      const css = formatTokensCss(parseDesignTokens(designText));
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "no-store" });
      res.end(css);
      return;
    }

    if (pathname === "/module.js") {
      if (!staticAudit.modulePath || !fs.existsSync(staticAudit.modulePath)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Home UI module not found");
        return;
      }
      const js = fs.readFileSync(staticAudit.modulePath, "utf8");
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store" });
      res.end(js);
      return;
    }

    if (pathname === "/frame") {
      const state = urlObj.searchParams.get("state") || "ready";
      const surface = urlObj.searchParams.get("surface") || "ink-dark";
      const html = renderFrameHtml({ manifest: target.manifest, tag: staticAudit.tag, state, surface });
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(html);
      return;
    }

    if (pathname === "/") {
      const state = urlObj.searchParams.get("state") || "ready";
      const vp = urlObj.searchParams.get("vp") || "desktop";
      const html = renderPreviewShellHtml({
        manifest: target.manifest,
        staticAudit,
        initialState: state,
        initialViewport: vp,
      });
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(html);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(Number(port) || 0, host, resolve);
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : Number(port);
  const url = `http://${host}:${actualPort}/`;

  return {
    server,
    host,
    port: actualPort,
    url,
    checkoutDir: target.checkoutDir,
    pluginId: target.manifest.id,
    staticAudit,
    close: async () => {
      for (const w of watchers) { try { w.close(); } catch { /* ignore */ } }
      for (const client of sseClients) { try { client.end(); } catch { /* ignore */ } }
      sseClients.clear();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
