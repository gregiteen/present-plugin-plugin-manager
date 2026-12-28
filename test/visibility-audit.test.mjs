import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  BUNDLED_CORE_PLUGIN_IDS,
  auditAllPluginVisibilities,
  auditVisibilityCheckout,
  classifyVisibilityPolicy,
  parseGithubRepoSlug,
  scanOperatorHardcoding,
  setPluginVisibility,
} from "../visibility-audit.mjs";

function makePluginRepo(t, {
  manifest,
  pkg = { name: `tr-plugin-${manifest.id}`, version: "0.1.0", private: true },
  origin = `https://github.com/gregiteen/tr-plugin-${manifest.id}.git`,
} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-vis-audit-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "plugin.json"), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg, null, 2));
  const git = (args) => execFileSync("git", ["-C", dir, ...args], { stdio: "ignore" });
  git(["init", "-q"]);
  git(["config", "user.email", "test@example.com"]);
  git(["config", "user.name", "Test"]);
  if (origin) git(["remote", "add", "origin", origin]);
  return fs.realpathSync(dir);
}

test("parseGithubRepoSlug extracts owner and repo across HTTPS and SSH remotes", () => {
  assert.deepEqual(
    parseGithubRepoSlug("https://github.com/gregiteen/tr-plugin-domains.git"),
    { owner: "gregiteen", repo: "tr-plugin-domains", slug: "gregiteen/tr-plugin-domains" }
  );
  assert.deepEqual(
    parseGithubRepoSlug("git@github.com:gregiteen/tr-plugin-phone.git"),
    { owner: "gregiteen", repo: "tr-plugin-phone", slug: "gregiteen/tr-plugin-phone" }
  );
  assert.deepEqual(
    parseGithubRepoSlug("ssh://git@github.com/gregiteen/tr-plugin-text"),
    { owner: "gregiteen", repo: "tr-plugin-text", slug: "gregiteen/tr-plugin-text" }
  );
  assert.equal(parseGithubRepoSlug("https://gitlab.com/gregiteen/tr-plugin-domains.git"), null);
  assert.equal(parseGithubRepoSlug("not-a-url"), null);
});

test("classifyVisibilityPolicy distinguishes closed commercial, bundled core, and open plugins", () => {
  assert.equal(BUNDLED_CORE_PLUGIN_IDS.includes("plugin-manager"), true);
  assert.equal(BUNDLED_CORE_PLUGIN_IDS.includes("skill-manager"), true);

  const domainsPolicy = classifyVisibilityPolicy({ id: "domains", license: "UNLICENSED" });
  assert.equal(domainsPolicy.tierPolicy, "closed");
  assert.equal(domainsPolicy.expectedVisibility, "private");

  const paidPolicy = classifyVisibilityPolicy({
    id: "shopping",
    license: "MIT",
    monetization: { model: "subscription", price_cents: 1900 },
  });
  assert.equal(paidPolicy.tierPolicy, "closed");
  assert.equal(paidPolicy.expectedVisibility, "private");

  const corePolicy = classifyVisibilityPolicy({ id: "skill-manager", license: "MIT" });
  assert.equal(corePolicy.tierPolicy, "core");
  assert.equal(corePolicy.expectedVisibility, "public");

  const openHarness = classifyVisibilityPolicy({ id: "cursor", license: "MIT" });
  assert.equal(openHarness.tierPolicy, "open");
  assert.equal(openHarness.expectedVisibility, null);
});

test("auditVisibilityCheckout passes private UNLICENSED commercial plugin and fails public leak or MIT mismatch", async (t) => {
  const domainsDir = makePluginRepo(t, {
    manifest: {
      id: "domains",
      license: "UNLICENSED",
      distribution: { tier: "official", license: "closed" },
    },
  });

  const okReport = await auditVisibilityCheckout({
    pathArg: domainsDir,
    githubLookup: async ({ slug }) => ({
      ok: true,
      found: true,
      fullName: slug,
      private: true,
      visibility: "private",
    }),
  });
  assert.equal(okReport.ok, true);
  assert.equal(okReport.tierPolicy, "closed");
  assert.equal(okReport.actualVisibility, "private");

  const leakedPublic = await auditVisibilityCheckout({
    pathArg: domainsDir,
    githubLookup: async ({ slug }) => ({
      ok: true,
      found: true,
      fullName: slug,
      private: false,
      visibility: "public",
    }),
  });
  assert.equal(leakedPublic.ok, false);
  assert.ok(leakedPublic.issues.some((m) => m.includes('requires GitHub visibility "private"')));

  const mitCommercialDir = makePluginRepo(t, {
    manifest: {
      id: "payments",
      license: "MIT",
      distribution: { tier: "official", license: "closed" },
    },
  });
  const mitFail = await auditVisibilityCheckout({
    pathArg: mitCommercialDir,
    githubLookup: async ({ slug }) => ({
      ok: true,
      found: true,
      fullName: slug,
      private: true,
      visibility: "private",
    }),
  });
  assert.equal(mitFail.ok, false);
  assert.ok(mitFail.issues.some((m) => m.includes('manifest.license="UNLICENSED"')));
});

test("auditVisibilityCheckout enforces public visibility and open license for bundled core plugins", async (t) => {
  const skillMgrDir = makePluginRepo(t, {
    manifest: { id: "skill-manager", license: "MIT" },
  });

  const privateCore = await auditVisibilityCheckout({
    pathArg: skillMgrDir,
    githubLookup: async () => ({ ok: true, found: true, private: true, visibility: "private" }),
  });
  assert.equal(privateCore.ok, false);
  assert.ok(privateCore.issues.some((m) => m.includes('requires GitHub visibility "public"')));

  const publicCore = await auditVisibilityCheckout({
    pathArg: skillMgrDir,
    githubLookup: async () => ({ ok: true, found: true, private: false, visibility: "public" }),
  });
  assert.equal(publicCore.ok, true);
});

test("setPluginVisibility blocks public exposure of commercial plugins and applies reviewed revision for open/core plugins", async (t) => {
  const commercialDir = makePluginRepo(t, {
    manifest: { id: "phone", license: "UNLICENSED", distribution: { tier: "official", license: "closed" } },
  });

  let patchCount = 0;
  const mockFetch = async (_url, opts = {}) => {
    if (opts.method === "PATCH") patchCount++;
    return {
      ok: true,
      status: 200,
      json: async () => ({ id: 1, full_name: "gregiteen/tr-plugin-phone", private: true, visibility: "private" }),
    };
  };
  const mockProbe = () => ({ found: true, value: "ghp_testtoken123" });

  await assert.rejects(
    () => setPluginVisibility({
      pathArg: commercialDir,
      targetVisibility: "public",
      probe: mockProbe,
      fetchImpl: mockFetch,
    }),
    /Refusing to set closed\/commercial plugin "phone"/
  );
  assert.equal(patchCount, 0);

  const coreDir = makePluginRepo(t, {
    manifest: { id: "skill-manager", license: "MIT" },
  });
  let currentVis = "private";
  const statefulFetch = async (_url, opts = {}) => {
    if (opts.method === "PATCH") {
      patchCount++;
      const body = JSON.parse(opts.body);
      currentVis = body.visibility;
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: 2,
        full_name: "gregiteen/tr-plugin-skill-manager",
        private: currentVis === "private",
        visibility: currentVis,
      }),
    };
  };

  const preview = await setPluginVisibility({
    pathArg: coreDir,
    targetVisibility: "public",
    probe: mockProbe,
    fetchImpl: statefulFetch,
  });
  assert.equal(preview.applied, false);
  assert.equal(preview.action, "set-public");
  assert.match(preview.revision, /^[a-f0-9]{64}$/);
  assert.equal(patchCount, 0);

  await assert.rejects(
    () => setPluginVisibility({
      pathArg: coreDir,
      targetVisibility: "public",
      applyRevision: "0".repeat(64),
      probe: mockProbe,
      fetchImpl: statefulFetch,
    }),
    /Visibility plan changed/
  );
  assert.equal(patchCount, 0);

  const applied = await setPluginVisibility({
    pathArg: coreDir,
    targetVisibility: "public",
    applyRevision: preview.revision,
    probe: mockProbe,
    fetchImpl: statefulFetch,
  });
  assert.equal(applied.applied, true);
  assert.equal(applied.actualVisibility, "public");
  assert.equal(patchCount, 1);
});

test("auditAllPluginVisibilities summarizes compliant and failing entries", async (t) => {
  const domainsDir = makePluginRepo(t, {
    manifest: { id: "domains", license: "UNLICENSED" },
  });
  const coreDir = makePluginRepo(t, {
    manifest: { id: "plugin-manager", license: "MIT" },
  });

  const summary = await auditAllPluginVisibilities({
    installedPlugins: [
      { id: "domains", source: { kind: "link", ref: domainsDir }, dir: domainsDir, linked: true },
      { id: "plugin-manager", source: { kind: "link", ref: coreDir }, dir: coreDir, linked: true },
    ],
    registeredBrains: [],
    githubLookup: async ({ repo }) => ({
      ok: true,
      found: true,
      private: repo === "tr-plugin-domains",
      visibility: repo === "tr-plugin-domains" ? "private" : "public",
    }),
  });
  assert.equal(summary.ok, true);
  assert.equal(summary.total, 2);
  assert.equal(summary.compliant, 2);
});

test("scanOperatorHardcoding flags mesh IPs, private hostnames, personal paths, and tracked docs/projects on public repos", async (t) => {
  const leakyDir = makePluginRepo(t, {
    manifest: { id: "leaky-skill", license: "MIT" },
  });
  fs.mkdirSync(path.join(leakyDir, "skills", "start"), { recursive: true });
  fs.writeFileSync(
    path.join(leakyDir, "skills", "start", "SKILL.md"),
    "Cloud is at 100.64.0.1:3900 (cloud.mesh.corp.internal) and /Users/operatorperson/github\n"
  );
  fs.mkdirSync(path.join(leakyDir, "docs", "projects", "in-progress", "DEMO"), { recursive: true });
  fs.writeFileSync(path.join(leakyDir, "docs", "projects", "in-progress", "DEMO", "DEMO_AUDIT.md"), "# Audit\n");
  execFileSync("git", ["-C", leakyDir, "add", "-A"], { stdio: "ignore" });

  const scan = scanOperatorHardcoding(leakyDir, { isPublicRepo: true });
  assert.equal(scan.ok, false);
  assert.ok(scan.findings.some((f) => f.includes("mesh CGNAT IP")));
  assert.ok(scan.findings.some((f) => f.includes("private mesh hostname")));
  assert.ok(scan.findings.some((f) => f.includes("operator home path")));
  assert.ok(scan.findings.some((f) => f.includes("docs/projects/")));

  // Verify RFC 6598 CIDR ranges, RFC 2606 example domains, and JS property accesses do not false-positive.
  const cleanDir = makePluginRepo(t, {
    manifest: { id: "clean-mesh-doc", license: "MIT" },
  });
  fs.writeFileSync(
    path.join(cleanDir, "notes.mjs"),
    "// Mesh uses CGNAT 100.64.0.0/10 and example box.mesh.example.org\nexport const x = (m) => m.mesh.provides;\n"
  );
  execFileSync("git", ["-C", cleanDir, "add", "-A"], { stdio: "ignore" });
  const cleanScan = scanOperatorHardcoding(cleanDir, { isPublicRepo: true });
  assert.equal(cleanScan.ok, true, `unexpected findings: ${cleanScan.findings.join("; ")}`);

  await assert.rejects(
    () => setPluginVisibility({
      pathArg: leakyDir,
      targetVisibility: "public",
      probe: () => ({ found: true, value: "ghp_test" }),
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ id: 3, full_name: "gregiteen/tr-plugin-leaky-skill", private: true, visibility: "private" }),
      }),
    }),
    /Refusing to set "leaky-skill" to public visibility/
  );
});
