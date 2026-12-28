import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { APP_TEMPLATES, inspectAppBricks, parseBrickIds, scaffoldApp, upgradeAppBricks } from "../app-scaffold.mjs";

function makeBrickPlugin(t, id, version = "1.0.0", body = "export function ping() { return 'pong'; }\n") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `tr-brick-${id}-`));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "capability"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "plugin.json"),
    JSON.stringify({
      id,
      name: id,
      version,
      description: `${id} brick`,
      capability: { entry: "capability/index.mjs", exports: ["ping"] },
    }, null, 2)
  );
  fs.writeFileSync(path.join(dir, "capability", "index.mjs"), body);
  fs.writeFileSync(path.join(dir, "BRICK.md"), `# ${id} brick\n`);
  return { id, source: { kind: "link", ref: dir }, dir, linked: true };
}

test("parseBrickIds deduplicates comma-separated and repeated brick lists and rejects invalid IDs", () => {
  assert.deepEqual(parseBrickIds(["stripe,tickets", "tickets", "domains"]), ["stripe", "tickets", "domains"]);
  assert.throws(() => parseBrickIds(["Bad_Brick"]), /Invalid brick plugin ID/);
  assert.deepEqual(APP_TEMPLATES, ["ssss-app", "nextjs", "react", "flask"]);
});

test("scaffoldApp composes an ssss-app with multiple host-free capability bricks and passing test suite", (t) => {
  const stripe = makeBrickPlugin(t, "stripe", "0.2.1");
  const tickets = makeBrickPlugin(t, "tickets", "0.2.0");
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "tr-scaffold-app-"));
  t.after(() => fs.rmSync(workDir, { recursive: true, force: true }));

  const res = scaffoldApp({
    name: "event-portal",
    template: "ssss-app",
    targetDir: path.join(workDir, "event-portal"),
    bricks: ["stripe,tickets"],
    installedPlugins: [stripe, tickets],
    registeredBrains: [],
  });

  assert.equal(res.ok, true);
  assert.equal(res.bricks.length, 2);
  assert.ok(fs.existsSync(path.join(res.dir, "bricks", "stripe", "index.mjs")));
  assert.ok(fs.existsSync(path.join(res.dir, "bricks", "tickets", "index.mjs")));
  assert.ok(fs.existsSync(path.join(res.dir, "bricks", "index.mjs")));
  assert.ok(fs.existsSync(path.join(res.dir, "bricks.lock.json")));

  // Run the generated app's entry & test suite with clean env (no NODE_TEST_CONTEXT / no TOTAL_RECALL_BIN)
  const cleanEnv = { ...process.env };
  delete cleanEnv.NODE_TEST_CONTEXT;
  delete cleanEnv.TOTAL_RECALL_BIN;
  const appOut = JSON.parse(execFileSync(process.execPath, ["src/index.mjs"], {
    cwd: res.dir,
    env: cleanEnv,
    encoding: "utf8",
  }));
  assert.deepEqual(appOut, { app: "event-portal", template: "ssss-app", bricks: ["stripe", "tickets"] });
  const testOut = execFileSync(process.execPath, ["--test", "test/app.test.mjs"], {
    cwd: res.dir,
    env: cleanEnv,
    encoding: "utf8",
  });
  assert.match(testOut, /pass 1/);

  // Inspect brick drift: clean initially, detects update-available after upstream edit
  const cleanStatus = inspectAppBricks(res.dir, { installedPlugins: [stripe, tickets], registeredBrains: [] });
  assert.equal(cleanStatus.ok, true);
  assert.equal(cleanStatus.bricks[0].status, "current");

  // Negative control: mutating 1 byte in local bricks/ fails --check with local-modified
  fs.writeFileSync(path.join(res.dir, "bricks", "tickets", "index.mjs"), "export function ping() { return 'tampered'; }\n");
  const tamperedStatus = inspectAppBricks(res.dir, { installedPlugins: [stripe, tickets], registeredBrains: [] });
  assert.equal(tamperedStatus.ok, false);
  assert.equal(tamperedStatus.bricks.find((b) => b.id === "tickets").status, "local-modified");

  // Day-2 upgrade restores clean vendored state and locks upstream v2
  stripe.version = "0.2.2";
  fs.writeFileSync(
    path.join(stripe.dir, "plugin.json"),
    JSON.stringify({
      id: "stripe",
      name: "stripe",
      version: "0.2.2",
      description: "stripe brick",
      capability: { entry: "capability/index.mjs", exports: ["ping"] },
    }, null, 2)
  );
  fs.writeFileSync(path.join(stripe.dir, "capability", "index.mjs"), "export function ping() { return 'pong-v2'; }\n");
  const upgraded = upgradeAppBricks(res.dir, { installedPlugins: [stripe, tickets], registeredBrains: [] });
  assert.equal(upgraded.ok, true);
  const postUpgradeStatus = inspectAppBricks(res.dir, { installedPlugins: [stripe, tickets], registeredBrains: [] });
  assert.equal(postUpgradeStatus.ok, true);
  assert.equal(postUpgradeStatus.bricks.find((b) => b.id === "stripe").lockedVersion, "0.2.2");
  assert.equal(postUpgradeStatus.bricks.find((b) => b.id === "tickets").status, "current");
});

test("scaffoldApp supports nextjs, react, and flask templates and fails cleanly when a plugin lacks capability/", (t) => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "tr-scaffold-templates-"));
  t.after(() => fs.rmSync(workDir, { recursive: true, force: true }));

  const nextRes = scaffoldApp({ name: "web-next", template: "nextjs", targetDir: path.join(workDir, "web-next"), installedPlugins: [], registeredBrains: [] });
  assert.ok(fs.existsSync(path.join(nextRes.dir, "app", "page.jsx")));
  assert.ok(fs.existsSync(path.join(nextRes.dir, "proxy.mjs")));
  const nextPkg = JSON.parse(fs.readFileSync(path.join(nextRes.dir, "package.json"), "utf8"));
  assert.equal(nextPkg.dependencies.next, "^16.1.0");
  assert.equal(nextPkg.engines.node, ">=22.0.0");

  const reactRes = scaffoldApp({ name: "web-react", template: "react", targetDir: path.join(workDir, "web-react"), installedPlugins: [], registeredBrains: [] });
  assert.ok(fs.existsSync(path.join(reactRes.dir, "src", "App.jsx")));

  const flaskRes = scaffoldApp({ name: "api-flask", template: "flask", targetDir: path.join(workDir, "api-flask"), installedPlugins: [], registeredBrains: [] });
  assert.ok(fs.existsSync(path.join(flaskRes.dir, "app.py")));

  const noCapDir = fs.mkdtempSync(path.join(os.tmpdir(), "tr-nocap-"));
  t.after(() => fs.rmSync(noCapDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(noCapDir, "plugin.json"), JSON.stringify({ id: "nocap", name: "NoCap", version: "0.1.0", description: "none" }));
  assert.throws(
    () => scaffoldApp({
      name: "bad-app",
      template: "ssss-app",
      targetDir: path.join(workDir, "bad-app"),
      bricks: ["nocap"],
      installedPlugins: [{ id: "nocap", source: { kind: "link", ref: noCapDir }, dir: noCapDir, linked: true }],
      registeredBrains: [],
    }),
    /does not ship a standalone capability\/ brick directory/
  );
  assert.equal(fs.existsSync(path.join(workDir, "bad-app")), false);
});
