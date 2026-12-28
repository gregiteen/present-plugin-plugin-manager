import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  getWorkflowHome,
  listWorkflowHomes,
  removeWorkflowHome,
  upsertWorkflowHome,
  validateWorkflowHomeSpec,
} from "../workflow-homes.mjs";
import { run } from "../cli.mjs";
import { auditLifecycleCheckout } from "../lifecycle-audit.mjs";

test("creates, lists, inspects, updates, and removes workflow-only Homes without a base plugin", () => {
  const brainDir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-wfhome-"));
  try {
    fs.mkdirSync(path.join(brainDir, "plugins", "wifi"), { recursive: true });
    fs.writeFileSync(
      path.join(brainDir, "plugins", "wifi", "plugin.json"),
      JSON.stringify({ id: "wifi", name: "Wi-Fi" })
    );

    const created = upsertWorkflowHome(
      {
        id: "morning-brief",
        name: "Morning Mesh Brief",
        workflows: ["calendar-today", "wifi:status", "project-manager:recommendations"],
        acceptsArtifactTypes: ["calendar-event", "recommendation"],
      },
      { brainDir }
    );
    assert.equal(created.ok, true);
    assert.equal(created.action, "created");
    assert.equal(created.workflowHome.basePlugin, null);
    assert.equal(created.workflowHome.workflowOnly, true);
    assert.equal(created.workflowHome.ui.home, "default-surface");
    assert.equal(created.workflowHome.workflows.length, 3);
    assert.equal(created.workflowHome.workflows[0].kind, "composable-cli");
    assert.equal(created.workflowHome.workflows[1].kind, "plugin");
    assert.equal(created.workflowHome.workflows[1].plugin, "wifi");
    assert.equal(created.workflowHome.workflows[1].operation, "status");
    assert.equal(created.workflowHome.sampleArtifacts.length, 1);

    const listed = listWorkflowHomes({ brainDir });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, "morning-brief");

    const fetched = getWorkflowHome("morning-brief", { brainDir });
    assert.equal(fetched?.name, "Morning Mesh Brief");

    // Collision with installed base plugin "wifi" fails closed unless allowOverlay is true
    assert.throws(
      () => upsertWorkflowHome({ id: "wifi", workflows: ["wifi:status"] }, { brainDir }),
      /collides with installed base plugin "wifi"/
    );
    const overlaid = upsertWorkflowHome(
      { id: "wifi", workflows: ["wifi:status"] },
      { brainDir, allowOverlay: true }
    );
    assert.equal(overlaid.ok, true);

    const removed = removeWorkflowHome("morning-brief", { brainDir });
    assert.equal(removed.ok, true);
    assert.equal(getWorkflowHome("morning-brief", { brainDir }), null);
  } finally {
    fs.rmSync(brainDir, { recursive: true, force: true });
  }
});

test("validateWorkflowHomeSpec rejects empty workflows, bad IDs, and unsafe shell args", () => {
  assert.throws(() => validateWorkflowHomeSpec({ id: "Bad_ID", workflows: ["calendar-today"] }), /Invalid workflow-home id/);
  assert.throws(() => validateWorkflowHomeSpec({ id: "clean-id", workflows: [] }), /requires at least one workflow/);
  assert.throws(
    () =>
      validateWorkflowHomeSpec({
        id: "clean-id",
        workflows: [{ command: "calendar-today", args: ["--json; rm -rf /"] }],
      }),
    /Unsafe argument/
  );
});

test("CLI workflow-home subcommand manages workflow-only Homes end-to-end", async (t) => {
  const brainDir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-wfhome-cli-"));
  const out = [];
  t.mock.method(console, "log", (...args) => out.push(args.join(" ")));
  try {
    await run([
      "node",
      "total-recall",
      "plugin-manager",
      "workflow-home",
      "create",
      "stage-ops",
      "--name",
      "Stage Ops",
      "--workflows",
      "calendar-today,mesh:nodes",
      "--brain-dir",
      brainDir,
      "--json",
    ]);
    const parsedCreate = JSON.parse(out.at(-1));
    assert.equal(parsedCreate.ok, true);
    assert.equal(parsedCreate.workflowHome.id, "stage-ops");

    out.length = 0;
    await run([
      "node",
      "total-recall",
      "plugin-manager",
      "workflow-home",
      "list",
      "--brain-dir",
      brainDir,
      "--json",
    ]);
    const parsedList = JSON.parse(out.at(-1));
    assert.equal(parsedList.count, 1);
    assert.equal(parsedList.workflowHomes[0].id, "stage-ops");
  } finally {
    fs.rmSync(brainDir, { recursive: true, force: true });
  }
});

test("auditLifecycleCheckout accepts workflow-home default-surface and fails closed when workflows are empty", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-wfhome-life-"));
  try {
    fs.writeFileSync(path.join(dir, "DESIGN.md"), "# Design\n");
    fs.writeFileSync(
      path.join(dir, "plugin.json"),
      JSON.stringify({
        id: "ops-flow",
        name: "Ops Flow",
        version: "0.1.0",
        archetype: "workflow-home",
        ui: { home: "default-surface" },
        workflowHome: { workflows: ["calendar-today"] },
      })
    );
    const okReport = auditLifecycleCheckout({
      pathArg: dir,
      registeredBrains: [],
      probe: () => ({ ok: false }),
      gitRunner: () => ({ ok: false, stdout: "" }),
    });
    assert.equal(okReport.checks.homeUi.ok, true);
    assert.equal(okReport.checks.homeUi.isWorkflowHome, true);
    assert.equal(okReport.checks.homeUi.uiHome, "default-surface");

    fs.writeFileSync(
      path.join(dir, "plugin.json"),
      JSON.stringify({
        id: "ops-flow",
        name: "Ops Flow",
        version: "0.1.0",
        archetype: "workflow-home",
        ui: { home: "default-surface" },
        workflowHome: { workflows: [] },
      })
    );
    const badReport = auditLifecycleCheckout({
      pathArg: dir,
      registeredBrains: [],
      probe: () => ({ ok: false }),
      gitRunner: () => ({ ok: false, stdout: "" }),
    });
    assert.equal(badReport.checks.homeUi.ok, false);
    assert.match(badReport.checks.homeUi.issues[0], /non-empty workflowHome\.workflows/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
