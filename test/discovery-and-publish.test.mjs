import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { discoverUnifiedPlugins, scorePluginMatch } from "../discovery.mjs";
import { PRESENT_PLUGIN_TOPIC, publishModelAPlugin } from "../publish-model-a.mjs";

function makeTempPluginsDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tr-pm-discovery-"));
  const writePlugin = (id, manifest, withBrick = false) => {
    const pDir = path.join(dir, id);
    fs.mkdirSync(pDir, { recursive: true });
    fs.writeFileSync(path.join(pDir, "plugin.json"), JSON.stringify(manifest, null, 2));
    if (withBrick) {
      fs.mkdirSync(path.join(pDir, "capability"), { recursive: true });
      fs.writeFileSync(path.join(pDir, "capability", "index.mjs"), "export const ok = true;\n");
    }
  };

  writePlugin("auth", {
    id: "auth",
    name: "Auth & Secrets",
    version: "1.3.22",
    license: "MIT",
    distribution: { tier: "core", license: "open" },
    description: "Encrypted credential store",
    use_cases: ["security"],
    gate: { tasks: ["Store encrypted secrets and tokens"] },
  });

  writePlugin("domains", {
    id: "domains",
    name: "Domains & Mail",
    version: "0.4.0",
    license: "UNLICENSED",
    distribution: { tier: "official", license: "closed" },
    description: "Domain registration and DNS management",
    use_cases: ["business"],
    gate: { tasks: ["Register domain names and configure MX records"] },
  }, true);

  return dir;
}

test("scorePluginMatch scores id, gateTasks, and rejects mid-word false positives", () => {
  const signing = {
    id: "signing",
    name: "Signing",
    description: "Digital agreement workflows",
    use_cases: [],
    topics: [],
    gateTasks: [],
    subcommands: [],
    skills: [],
  };
  assert.equal(scorePluginMatch(signing, "git").matched, false);

  const auth = {
    id: "auth",
    name: "Auth & Secrets",
    description: "Encrypted credential store",
    use_cases: ["security"],
    topics: [],
    gateTasks: ["Store encrypted secrets and tokens"],
    subcommands: [],
    skills: [],
    officialVerified: true,
  };
  const m = scorePluginMatch(auth, "tokens");
  assert.equal(m.matched, true);
  assert.ok(m.score >= 24);
});

test("discoverUnifiedPlugins merges installed, official, community (no social proof), and peers", async () => {
  const pluginsDir = makeTempPluginsDir();
  try {
    const mockProbe = (args) => {
      if (args[0] === "plugin" && args[1] === "search") {
        return {
          officialVerified: true,
          bundled: [{ id: "auth", name: "Auth & Secrets", version: "1.3.22", description: "Encrypted credential store", installed: true }],
          official: [
            { id: "auth", name: "Auth & Secrets", version: "1.3.22", tier: "core", bundled: true },
            { id: "phone", name: "Phone", version: "0.2.0", tier: "commercial", bundled: false, description: "Voice and numbers" },
          ],
          peers: [
            { id: "peer-tool", name: "Peer Tool", version: "0.1.0", description: "Shared mesh workflow", peer: "node-b", source: "peer:node-b/peer-tool" },
          ],
        };
      }
      return null;
    };

    const mockFetch = async () => ({
      ok: true,
      json: async () => ({
        items: [
          {
            name: "tr-plugin-weather",
            full_name: "alice/tr-plugin-weather",
            description: "Local weather forecasts",
            default_branch: "main",
            html_url: "https://github.com/alice/tr-plugin-weather",
            topics: ["present-plugin", "weather"],
            license: { spdx_id: "MIT" },
            stargazers_count: 9999,
            forks_count: 500,
            score: 99.9,
          },
        ],
      }),
    });

    const report = await discoverUnifiedPlugins({ pluginsDir, probe: mockProbe, fetchImpl: mockFetch });
    assert.equal(report.ok, true);
    assert.equal(report.total, 5);

    const communityWeather = report.plugins.find((p) => p.id === "weather");
    assert.ok(communityWeather);
    assert.equal(communityWeather.requiresCommitPin, true);
    assert.equal(communityWeather.installHint, "github:alice/tr-plugin-weather@<40-char-sha>");
    assert.equal("stargazers_count" in communityWeather, false);
    assert.equal("forks_count" in communityWeather, false);

    const bricksOnly = await discoverUnifiedPlugins({ pluginsDir, bricksOnly: true, offline: true, probe: mockProbe, fetchImpl: mockFetch });
    assert.deepEqual(bricksOnly.plugins.map((p) => p.id), ["domains"]);

    const commercialOnly = await discoverUnifiedPlugins({ pluginsDir, tier: "commercial", offline: true, probe: mockProbe, fetchImpl: mockFetch });
    assert.deepEqual(commercialOnly.plugins.map((p) => p.id).sort(), ["domains", "phone"]);
  } finally {
    fs.rmSync(pluginsDir, { recursive: true, force: true });
  }
});

test("publishModelAPlugin previews and applies GitHub topic present-plugin for public open repos", async () => {
  const sha = "a".repeat(40);
  const gitCalls = [];
  const fetchCalls = [];
  const mockGit = (_checkout, args) => {
    gitCalls.push(args);
    if (args[0] === "rev-parse" && args[1] === "HEAD") return { ok: true, stdout: `${sha}\n` };
    if (args[0] === "remote") return { ok: true, stdout: "https://github.com/alice/tr-plugin-weather.git\n" };
    if (args[0] === "rev-parse" && args[1] === "-q") return { ok: false, stdout: "" };
    if (args[0] === "tag") return { ok: true, stdout: "" };
    return { ok: true, stdout: "" };
  };
  const mockFetch = async (url, opts) => {
    fetchCalls.push({ url, method: opts.method, body: opts.body });
    if (opts.method === "GET") {
      return { ok: true, json: async () => ({ names: ["weather"] }) };
    }
    return { ok: true, json: async () => ({ names: JSON.parse(opts.body).names }) };
  };
  const mockVis = async () => ({
    ok: true,
    pluginId: "weather",
    checkout: "/tmp/tr-plugin-weather",
    remoteVisibility: "public",
    policy: { tierPolicy: "open" },
    manifest: { id: "weather", name: "Weather", version: "1.2.0", description: "Forecasts", use_cases: ["personal"] },
  });
  const mockLife = (opts = {}) => {
    if (opts.pathArg !== undefined && opts.pluginId !== undefined) {
      throw new Error("Specify either --path or --plugin, not both");
    }
    return { ok: true, checks: {} };
  };

  const preview = await publishModelAPlugin({
    pluginId: "weather",
    auditVisibility: mockVis,
    auditLifecycle: mockLife,
    gitRunner: mockGit,
    fetchImpl: mockFetch,
    token: "ghp_test_token",
  });
  assert.equal(preview.applied, false);
  assert.equal(preview.mode, "github-topic-public");
  assert.deepEqual(preview.topicsToApply, [PRESENT_PLUGIN_TOPIC]);
  assert.equal(preview.installRef, `github:alice/tr-plugin-weather@${sha}`);
  assert.equal(fetchCalls.length, 0);

  await assert.rejects(
    () => publishModelAPlugin({
      pluginId: "weather",
      applyRevision: "0".repeat(64),
      auditVisibility: mockVis,
      auditLifecycle: mockLife,
      gitRunner: mockGit,
      fetchImpl: mockFetch,
      token: "ghp_test_token",
    }),
    /Stale or mismatched/
  );

  const applied = await publishModelAPlugin({
    pluginId: "weather",
    applyRevision: preview.revision,
    auditVisibility: mockVis,
    auditLifecycle: mockLife,
    gitRunner: mockGit,
    fetchImpl: mockFetch,
    token: "ghp_test_token",
  });
  assert.equal(applied.applied, true);
  assert.equal(applied.action, "published-github-topic");
  assert.equal(applied.tagAction, "created");
  assert.deepEqual(applied.topics.sort(), ["present-plugin", "weather"]);
  assert.equal(fetchCalls.length, 2);
});

test("publishModelAPlugin keeps commercial private repos off public topics and emits Official Catalog entry", async () => {
  const sha = "b".repeat(40);
  let fetchCalled = false;
  const mockGit = (_checkout, args) => {
    if (args[0] === "rev-parse" && args[1] === "HEAD") return { ok: true, stdout: `${sha}\n` };
    if (args[0] === "remote") return { ok: true, stdout: "https://github.com/gregiteen/tr-plugin-domains.git\n" };
    if (args[0] === "rev-parse" && args[1] === "-q") return { ok: true, stdout: `${sha}\n` };
    return { ok: true, stdout: "" };
  };
  const mockVis = async () => ({
    ok: true,
    pluginId: "domains",
    checkout: "/tmp/tr-plugin-domains",
    remoteVisibility: "private",
    policy: { tierPolicy: "closed" },
    manifest: { id: "domains", name: "Domains", version: "0.5.0", description: "DNS & Mail", use_cases: ["business"] },
  });
  const mockLife = (opts = {}) => {
    if (opts.pathArg !== undefined && opts.pluginId !== undefined) {
      throw new Error("Specify either --path or --plugin, not both");
    }
    return { ok: true, checks: {} };
  };

  const preview = await publishModelAPlugin({
    pluginId: "domains",
    auditVisibility: mockVis,
    auditLifecycle: mockLife,
    gitRunner: mockGit,
    fetchImpl: async () => { fetchCalled = true; return { ok: true, json: async () => ({}) }; },
  });
  assert.equal(preview.mode, "official-catalog-private");
  assert.deepEqual(preview.topicsToApply, []);
  assert.equal(preview.installRef, "official:domains");

  const applied = await publishModelAPlugin({
    pluginId: "domains",
    applyRevision: preview.revision,
    auditVisibility: mockVis,
    auditLifecycle: mockLife,
    gitRunner: mockGit,
    fetchImpl: async () => { fetchCalled = true; return { ok: true, json: async () => ({}) }; },
  });
  assert.equal(applied.applied, true);
  assert.equal(applied.action, "staged-official-catalog-private");
  assert.equal(fetchCalled, false);
  assert.equal(applied.catalogEntry.tier, "commercial");
});

test("publishModelAPlugin blocks when visibility or lifecycle audit fails", async () => {
  await assert.rejects(
    () => publishModelAPlugin({
      pluginId: "leaky",
      auditVisibility: async () => ({ ok: false, issues: ["operator PII detected"] }),
      auditLifecycle: () => ({ ok: true }),
    }),
    /visibility\/PII policy violation/
  );

  await assert.rejects(
    () => publishModelAPlugin({
      pluginId: "dirty",
      auditVisibility: async () => ({ ok: true, pluginId: "dirty", checkout: "/tmp/dirty" }),
      auditLifecycle: () => ({ ok: false, checks: { gitStatus: { ok: false, detail: "working tree dirty" } } }),
    }),
    /lifecycle gate failure/
  );
});

test("publishModelAPlugin accepts real auditVisibilityCheckout schema (actualVisibility, tierPolicy, disk plugin.json)", async () => {
  const tmpCheckout = fs.mkdtempSync(path.join(os.tmpdir(), "tr-pm-publish-real-vis-"));
  try {
    fs.writeFileSync(
      path.join(tmpCheckout, "plugin.json"),
      JSON.stringify({ id: "wifi", name: "Wi-Fi", version: "0.1.10", description: "Wireless telemetry", use_cases: ["networking"] })
    );
    const sha = "c".repeat(40);
    const preview = await publishModelAPlugin({
      pluginId: "wifi",
      auditVisibility: async () => ({
        ok: true,
        pluginId: "wifi",
        checkout: tmpCheckout,
        tierPolicy: "core",
        expectedVisibility: "public",
        actualVisibility: "public",
        remoteVerified: true,
        issues: [],
      }),
      auditLifecycle: (opts = {}) => {
        assert.equal(opts.pathArg, tmpCheckout);
        assert.equal(opts.pluginId, undefined);
        return { ok: true, checks: {} };
      },
      gitRunner: (_dir, args) => {
        if (args[0] === "rev-parse" && args[1] === "HEAD") return { ok: true, stdout: `${sha}\n` };
        if (args[0] === "remote") return { ok: true, stdout: "https://github.com/gregiteen/tr-plugin-wifi.git\n" };
        return { ok: true, stdout: "" };
      },
    });
    assert.equal(preview.ok, true);
    assert.equal(preview.releaseTag, "v0.1.10");
    assert.equal(preview.remoteVisibility, "public");
    assert.equal(preview.tierPolicy, "core");
    assert.equal(preview.catalogEntry.bundled, true);
    assert.equal(preview.catalogEntry.tier, "core");
  } finally {
    fs.rmSync(tmpCheckout, { recursive: true, force: true });
  }
});
