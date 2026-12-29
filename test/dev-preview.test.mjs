import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  PREVIEW_STATES,
  PREVIEW_VIEWPORTS,
  auditAllPreviewStatic,
  auditPreviewStatic,
  auditSurfaceReadiness,
  buildStateFixture,
  createDevPreviewServer,
  formatTokensCss,
  parseDesignTokens,
} from "../dev-preview.mjs";

const REPO_ROOT = path.resolve(new URL("..", import.meta.url).pathname);

test("parseDesignTokens extracts canonical DESIGN.md palette tokens", () => {
  const md = fs.readFileSync(path.join(REPO_ROOT, "DESIGN.md"), "utf8");
  const tokens = parseDesignTokens(md);
  assert.equal(tokens["--color-background"], "#0b1120");
  assert.equal(tokens["--color-surface"], "#0f172a");
  assert.equal(tokens["--color-primary"], "#3b82f6");
  const css = formatTokensCss(tokens);
  assert.match(css, /--color-background:\s*#0b1120;/);
});

test("auditPreviewStatic passes on tr-plugin-plugin-manager 4-workspace Studio Home UI", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "plugin.json"), "utf8"));
  const report = auditPreviewStatic(REPO_ROOT, manifest);
  assert.equal(report.ok, true, `Expected clean static audit, got issues: ${report.issues.join("; ")}`);
  assert.equal(report.tag, "tr-plugin-manager-home");
  assert.ok(report.tokenCount >= 8);
  assert.ok(report.chunkCount >= 3);
  assert.equal(report.surfaceReadiness.usesPhVars, true);
  assert.equal(report.surfaceReadiness.hasBoundedScroll, true);
  assert.equal(report.surfaceReadiness.usesHostSurface, true);
  assert.equal(report.surfaceReadiness.responsiveReady, true);
  assert.equal(report.surfaceReadiness.ready, true);
});

test("auditSurfaceReadiness detects missing Present Home surface requirements and auditAllPreviewStatic aggregates fleet", () => {
  const missing = auditSurfaceReadiness("class Legacy extends HTMLElement { connectedCallback() { this.innerHTML = '<div style=\"min-width: 600px\"></div>'; } }");
  assert.equal(missing.usesPhVars, false);
  assert.equal(missing.hasBoundedScroll, false);
  assert.equal(missing.usesHostSurface, false);
  assert.equal(missing.responsiveReady, false);
  assert.equal(missing.ready, false);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-dev-fleet-"));
  try {
    const p1 = path.join(tmp, "alpha");
    fs.mkdirSync(path.join(p1, "ui"), { recursive: true });
    fs.writeFileSync(path.join(p1, "DESIGN.md"), "---\npalette:\n  background: \"#ffffff\"\n---\n# Alpha\n");
    fs.writeFileSync(path.join(p1, "ui", "home.js"), "const S=':host{background:var(--ph-stage-bg);overscroll-behavior:contain;}';class A extends HTMLElement{set host(h){h?.surface?.theme?.();}}customElements.define('alpha-home',A);");
    fs.writeFileSync(path.join(p1, "plugin.json"), JSON.stringify({ id: "alpha", ui: { home: "home", design_tokens: "DESIGN.md", elements: [{ id: "home", tag: "alpha-home", module: "ui/home.js" }] } }));
    const fleet = auditAllPreviewStatic({ pluginsDir: tmp });
    assert.equal(fleet.ok, true);
    assert.equal(fleet.total, 1);
    assert.equal(fleet.compliant, 1);
    assert.equal(fleet.surfaceSummary.fullySurfaceReady, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("auditPreviewStatic blocks password inputs outside auth, social-proof metrics, and cross-plugin Present Home pushes", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-dev-audit-"));
  try {
    fs.mkdirSync(path.join(tmp, "ui"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "DESIGN.md"), "---\npalette:\n  background: \"#0b1120\"\n---\n# Tokens\n");
    fs.writeFileSync(
      path.join(tmp, "ui", "home.js"),
      `class BadHome extends HTMLElement { async render() { await this.host.surface.promoteToHome("x"); return '<input type="password" />' + data.stargazers_count; } }\ncustomElements.define("bad-home", BadHome);`,
    );
    const manifest = {
      id: "bad-plugin",
      ui: { home: "home", design_tokens: "DESIGN.md", elements: [{ id: "home", tag: "bad-home", module: "ui/home.js" }] },
    };
    const report = auditPreviewStatic(tmp, manifest);
    assert.equal(report.ok, false);
    assert.ok(report.issues.some((i) => i.includes("Credential isolation violation")));
    assert.ok(report.issues.some((i) => i.includes("Zero social-proof violation")));
    assert.ok(report.issues.some((i) => i.includes("Present Home clean-substrate violation")));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("buildStateFixture supports all 5 preview states", () => {
  for (const state of PREVIEW_STATES) {
    const fx = buildStateFixture(state, { id: "plugin-manager", version: "0.1.6" });
    assert.equal(fx.state, state);
  }
  assert.equal(PREVIEW_VIEWPORTS.desktop.width, 1440);
  assert.equal(PREVIEW_VIEWPORTS.tablet.width, 768);
  assert.equal(PREVIEW_VIEWPORTS.mobile.width, 390);
});

test("createDevPreviewServer serves loopback shell, frame, tokens.css, module.js, and audit API", async () => {
  const instance = await createDevPreviewServer({ pathArg: REPO_ROOT, port: 0, watch: false });
  try {
    assert.equal(instance.host, "127.0.0.1");
    assert.ok(instance.port > 0);

    const [shellRes, frameRes, cssRes, modRes, auditRes] = await Promise.all([
      fetch(instance.url),
      fetch(`${instance.url}frame?state=stale`),
      fetch(`${instance.url}tokens.css`),
      fetch(`${instance.url}module.js`),
      fetch(`${instance.url}api/audit`),
    ]);

    assert.equal(shellRes.status, 200);
    const shellHtml = await shellRes.text();
    assert.match(shellHtml, /Desktop 1440px/);
    assert.match(shellHtml, /Tablet 768px/);
    assert.match(shellHtml, /Mobile 390px/);
    assert.match(shellHtml, /secret-missing/);
    assert.match(shellHtml, /Light Surface/);
    assert.match(shellHtml, /Dark Surface/);

    assert.equal(frameRes.status, 200);
    const frameHtml = await frameRes.text();
    assert.match(frameHtml, /<tr-plugin-manager-home id="plugin-root">/);
    assert.match(frameHtml, /pm-dev-checks/);
    assert.match(frameHtml, /sharedAesthetic:\s*true/);
    assert.match(frameHtml, /--ph-stage-bg/);

    assert.equal(cssRes.status, 200);
    assert.match(await cssRes.text(), /--color-background:\s*#0b1120;/);

    assert.equal(modRes.status, 200);
    assert.match(await modRes.text(), /Plugin Manager Studio/);

    assert.equal(auditRes.status, 200);
    const auditJson = await auditRes.json();
    assert.equal(auditJson.ok, true);
  } finally {
    await instance.close();
  }
});

test("createDevPreviewServer refuses non-loopback host binding", async () => {
  await assert.rejects(
    () => createDevPreviewServer({ pathArg: REPO_ROOT, host: "0.0.0.0", watch: false }),
    /loopback-only/,
  );
});
