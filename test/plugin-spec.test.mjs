import test from "node:test";
import assert from "node:assert/strict";
import {
  PLUGIN_ARCHETYPES,
  PLUGIN_TIERS,
  loadPluginSpecFile,
  resolveTierAndArchetype,
  specToCreateArgs,
  validatePluginSpec,
} from "../plugin-spec.mjs";
import { creationArgs } from "../repository-init.mjs";
import { verifyGithubIdentity } from "../visibility-audit.mjs";

test("exports all 3 tiers and 7 canonical archetypes including workflow-home", () => {
  assert.deepEqual(PLUGIN_TIERS, ["core", "open", "commercial"]);
  assert.deepEqual(Object.keys(PLUGIN_ARCHETYPES), [
    "capability-app",
    "service-connector",
    "commercial-managed",
    "bundled-core",
    "brick-only",
    "import-bridge",
    "workflow-home",
  ]);
  assert.equal(PLUGIN_ARCHETYPES["workflow-home"].workflowOnly, true);
  assert.equal(PLUGIN_ARCHETYPES["workflow-home"].capability, false);
  assert.equal(PLUGIN_ARCHETYPES["workflow-home"].withUi, true);
});

test("resolveTierAndArchetype enforces commercial privacy and archetype-tier compatibility", () => {
  const commercial = resolveTierAndArchetype({ archetype: "commercial-managed" });
  assert.equal(commercial.tier, "commercial");
  assert.equal(commercial.license, "UNLICENSED");
  assert.deepEqual(commercial.distribution, { tier: "official", license: "closed" });

  assert.throws(
    () => resolveTierAndArchetype({ archetype: "commercial-managed", isPublic: true }),
    /cannot be created with --public/
  );
  assert.throws(
    () => resolveTierAndArchetype({ tier: "commercial", isPublic: true }),
    /cannot be created with --public/
  );
  assert.throws(
    () => resolveTierAndArchetype({ archetype: "commercial-managed", tier: "open" }),
    /requires --tier commercial/
  );
  assert.throws(
    () => resolveTierAndArchetype({ archetype: "bundled-core", tier: "commercial" }),
    /requires --tier core/
  );
});

test("validatePluginSpec and specToCreateArgs compile a full PluginSpec v1 into create args", () => {
  const spec = validatePluginSpec({
    specVersion: 1,
    id: "sms-gateway",
    name: "SMS Gateway",
    description: "Carrier SMS routing and 10DLC compliance",
    archetype: "commercial-managed",
    useCases: ["communications", "operations"],
    apiKeys: ["TELNYX_API_KEY"],
    category: "sms-logs",
    task: {
      command: "sync",
      schedule: "*/15 * * * *",
      intent: "Sync carrier delivery receipts",
    },
  });

  assert.equal(spec.tier, "commercial");
  assert.equal(spec.capability, true);
  assert.equal(spec.withUi, true);

  const args = specToCreateArgs(spec);
  assert.deepEqual(args, [
    "sms-gateway",
    "--name", "SMS Gateway",
    "--description", "Carrier SMS routing and 10DLC compliance",
    "--tier", "commercial",
    "--archetype", "commercial-managed",
    "--use-case", "communications",
    "--use-case", "operations",
    "--api-key", "TELNYX_API_KEY",
    "--category", "sms-logs",
    "--capability",
    "--with-ui",
    "--with-task",
    "--task-command", "sync",
    "--task-schedule", "*/15 * * * *",
    "--task-intent", "Sync carrier delivery receipts",
  ]);
});

test("validatePluginSpec rejects bad ids, bad secret keys, and commercial public specs", () => {
  assert.throws(() => validatePluginSpec({ id: "Bad_ID" }), /Invalid PluginSpec id/);
  assert.throws(() => validatePluginSpec({ id: "good-id", apiKeys: ["lowercase_key"] }), /UPPER_SNAKE_CASE/);
  assert.throws(
    () => validatePluginSpec({ id: "paid-mall", tier: "commercial", public: true }),
    /cannot be created with --public/
  );
  assert.throws(
    () => validatePluginSpec({ id: "offline-pub", localOnly: true, public: true }),
    /both localOnly and public/
  );
});

test("creationArgs expands --spec, --archetype, and --tier while blocking commercial --public", () => {
  const fromSpec = creationArgs(["--spec", "/fake/spec.json"], {
    readFileSync: () => JSON.stringify({
      specVersion: 1,
      id: "brick-math",
      archetype: "brick-only",
      localOnly: true,
    }),
  });
  assert.deepEqual(fromSpec, [
    "brick-math",
    "--tier", "open",
    "--archetype", "brick-only",
    "--capability",
    "--managed-lifecycle",
    "--managed-branding",
  ]);

  const commercialArgs = creationArgs(["mall-checkout", "--archetype", "commercial-managed"]);
  assert.ok(commercialArgs.includes("--tier"));
  assert.ok(commercialArgs.includes("commercial"));
  assert.ok(commercialArgs.includes("--capability"));
  assert.ok(commercialArgs.includes("--with-ui"));
  assert.ok(commercialArgs.includes("--github"));
  assert.ok(!commercialArgs.includes("--public"));

  assert.throws(
    () => creationArgs(["mall-checkout", "--archetype", "commercial-managed", "--public"]),
    /cannot be created with --public/
  );
  assert.throws(
    () => creationArgs(["mall-checkout", "--tier", "commercial", "--public"]),
    /cannot be created with --public/
  );
});

test("loadPluginSpecFile fails clearly on invalid JSON", () => {
  assert.throws(
    () => loadPluginSpecFile("bad.json", { readFileSync: () => "{not-json" }),
    /Invalid JSON in PluginSpec/
  );
});

test("verifyGithubIdentity uses Auth token and GitHub REST API without gh CLI", async () => {
  const calls = [];
  const res = await verifyGithubIdentity({
    probe: () => ({ found: true, value: "ghp_test_token" }),
    fetchImpl: async (url, init) => {
      calls.push({ url, auth: init.headers.Authorization });
      return {
        ok: true,
        status: 200,
        json: async () => ({ login: "gregiteen" }),
      };
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.login, "gregiteen");
  assert.equal(calls[0].url, "https://api.github.com/user");
  assert.equal(calls[0].auth, "Bearer ghp_test_token");

  const missing = await verifyGithubIdentity({
    probe: () => ({ found: false }),
    fetchImpl: async () => { throw new Error("should not call fetch"); },
  });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /github_token/);
});
