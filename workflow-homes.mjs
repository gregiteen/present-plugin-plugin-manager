import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const WORKFLOW_HOME_SCHEMA_VERSION = 1;

const ID_RE = /^[a-z][a-z0-9-]{1,63}$/;
const TOKEN_RE = /^[a-z][a-z0-9._:-]{0,95}$/i;
const ARTIFACT_TYPE_RE = /^(?:\*|[a-z0-9][a-z0-9._:-]{0,63})$/i;
const UNSAFE_ARG_RE = /[;&|`$<>\\\r\n]/;

function toTitleCase(id) {
  return String(id || "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function defaultGlobalBrainDir() {
  return process.env.TR_GLOBAL_BRAIN_DIR?.trim()
    || path.join(os.homedir(), ".agent", "skills", "total-recall");
}

export function resolveWorkflowHomesPath(brainDir = defaultGlobalBrainDir()) {
  return path.join(path.resolve(brainDir), "state", "plugin-manager", "workflow-homes.json");
}

function normalizeWorkflowEntry(entry, index) {
  if (typeof entry === "string") {
    const trimmed = entry.trim();
    if (!trimmed || !TOKEN_RE.test(trimmed)) {
      throw new Error(`Invalid workflow reference "${entry}" at index ${index}`);
    }
    if (trimmed.includes(":")) {
      const [plugin, operation] = trimmed.split(":", 2);
      if (!ID_RE.test(plugin) || !/^[a-z][a-z0-9-]{0,63}$/.test(operation)) {
        throw new Error(`Invalid plugin:operation workflow "${trimmed}" at index ${index}`);
      }
      return {
        id: `${plugin}-${operation}`,
        label: `${toTitleCase(plugin)} · ${toTitleCase(operation)}`,
        kind: "plugin",
        plugin,
        operation,
        command: `${plugin}:${operation}`,
        args: [],
        effect: "read",
      };
    }
    return {
      id: trimmed.toLowerCase(),
      label: toTitleCase(trimmed),
      kind: "composable-cli",
      plugin: "composable-cli",
      operation: "run",
      command: trimmed,
      args: [],
      effect: "read",
    };
  }

  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new Error(`Workflow entry at index ${index} must be a string or object`);
  }

  const kind = entry.kind === "plugin" || (entry.plugin && entry.operation && entry.plugin !== "composable-cli")
    ? "plugin"
    : "composable-cli";
  const commandRaw = typeof entry.command === "string" ? entry.command.trim() : "";

  let plugin = typeof entry.plugin === "string" ? entry.plugin.trim() : "";
  let operation = typeof entry.operation === "string" ? entry.operation.trim() : "";

  if (kind === "plugin") {
    if ((!plugin || !operation) && commandRaw.includes(":")) {
      const [p, op] = commandRaw.split(":", 2);
      plugin = plugin || p;
      operation = operation || op;
    }
    if (!ID_RE.test(plugin) || !/^[a-z][a-z0-9-]{0,63}$/.test(operation)) {
      throw new Error(`Workflow at index ${index} requires valid plugin and operation`);
    }
  } else {
    if (!commandRaw || !TOKEN_RE.test(commandRaw)) {
      throw new Error(`Composable workflow at index ${index} requires a safe command identifier`);
    }
    plugin = "composable-cli";
    operation = "run";
  }

  const args = Array.isArray(entry.args) ? entry.args.map((a) => String(a)) : [];
  for (const arg of args) {
    if (UNSAFE_ARG_RE.test(arg)) {
      throw new Error(`Unsafe argument "${arg}" in workflow at index ${index}`);
    }
  }

  const effect = ["read", "write", "send", "destructive"].includes(entry.effect) ? entry.effect : "read";
  const canonicalCommand = kind === "plugin" ? `${plugin}:${operation}` : commandRaw;
  const wfId = typeof entry.id === "string" && ID_RE.test(entry.id.trim())
    ? entry.id.trim()
    : canonicalCommand.replace(/[^a-z0-9-]+/gi, "-").toLowerCase().replace(/^-+|-+$/g, "") || `wf-${index + 1}`;
  const label = typeof entry.label === "string" && entry.label.trim()
    ? entry.label.trim()
    : toTitleCase(wfId);

  return {
    id: wfId,
    label,
    kind,
    plugin,
    operation,
    command: canonicalCommand,
    args,
    effect,
  };
}

function normalizeSampleArtifact(raw, homeId, index) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`sampleArtifacts[${index}] must be an object`);
  }
  const id = typeof raw.id === "string" && raw.id.trim()
    ? raw.id.trim().replace(/[^A-Za-z0-9._:-]/g, "-")
    : `sample-${homeId}-${index + 1}`;
  const title = typeof raw.title === "string" && raw.title.trim()
    ? raw.title.trim()
    : `${toTitleCase(homeId)} Artifact ${index + 1}`;
  const artifactType = typeof raw.artifactType === "string" && ARTIFACT_TYPE_RE.test(raw.artifactType.trim())
    ? raw.artifactType.trim()
    : "workflow-card";
  const markup = typeof raw.render?.markup === "string"
    ? raw.render.markup
    : (typeof raw.markup === "string" ? raw.markup : `<div><strong>${title}</strong></div>`);
  return {
    id,
    sourcePlugin: homeId,
    artifactType,
    title,
    state: raw.state && typeof raw.state === "object" && !Array.isArray(raw.state) ? raw.state : {},
    render: {
      mode: raw.render?.mode === "code" ? "code" : "surface",
      markup,
      underglow: raw.render?.underglow || "auto",
    },
    lifecycle: {
      ephemeral: raw.lifecycle?.ephemeral !== false,
      pinned: Boolean(raw.lifecycle?.pinned),
      ttlSeconds: Number.isFinite(Number(raw.lifecycle?.ttlSeconds)) ? Number(raw.lifecycle.ttlSeconds) : 3600,
    },
  };
}

export function validateWorkflowHomeSpec(raw = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("WorkflowHomeSpec must be a JSON object");
  }
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!ID_RE.test(id)) {
    throw new Error(`Invalid workflow-home id "${id}". Must match ^[a-z][a-z0-9-]{1,63}$`);
  }

  const rawWorkflows = Array.isArray(raw.workflows)
    ? raw.workflows
    : (typeof raw.workflows === "string"
      ? raw.workflows.split(",").map((s) => s.trim()).filter(Boolean)
      : []);
  if (rawWorkflows.length === 0) {
    throw new Error("WorkflowHomeSpec requires at least one workflow in workflows[]");
  }
  const workflows = rawWorkflows.map((entry, idx) => normalizeWorkflowEntry(entry, idx));

  const inferredPlugins = new Set();
  for (const wf of workflows) {
    if (wf.plugin) inferredPlugins.add(wf.plugin);
  }
  const explicitPlugins = Array.isArray(raw.plugins)
    ? raw.plugins
    : (typeof raw.plugins === "string"
      ? raw.plugins.split(",").map((s) => s.trim()).filter(Boolean)
      : []);
  for (const p of explicitPlugins) {
    if (!ID_RE.test(p)) throw new Error(`Invalid referenced plugin id "${p}"`);
    inferredPlugins.add(p);
  }

  const rawAccepts = Array.isArray(raw.acceptsArtifactTypes ?? raw.accepts)
    ? (raw.acceptsArtifactTypes ?? raw.accepts)
    : (typeof (raw.acceptsArtifactTypes ?? raw.accepts) === "string"
      ? String(raw.acceptsArtifactTypes ?? raw.accepts).split(",").map((s) => s.trim()).filter(Boolean)
      : ["*"]);
  const acceptsArtifactTypes = rawAccepts.length ? rawAccepts : ["*"];
  for (const t of acceptsArtifactTypes) {
    if (!ARTIFACT_TYPE_RE.test(t)) {
      throw new Error(`Invalid acceptsArtifactTypes entry "${t}"`);
    }
  }

  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : toTitleCase(id);
  const description = typeof raw.description === "string" && raw.description.trim()
    ? raw.description.trim()
    : `Workflow-only Home composing ${workflows.map((w) => w.label).join(", ")}.`;

  const sampleList = Array.isArray(raw.sampleArtifacts) && raw.sampleArtifacts.length > 0
    ? raw.sampleArtifacts.map((item, idx) => normalizeSampleArtifact(item, id, idx))
    : [
        normalizeSampleArtifact(
          {
            id: `sample-${id}-overview`,
            artifactType: "workflow-summary",
            title: `${name} · Ready`,
            state: { workflowCount: workflows.length },
            markup: `<div style="display:grid;gap:6px"><strong>${name}</strong><span style="font-size:12.5px;opacity:0.78">${workflows.length} workflow${workflows.length === 1 ? "" : "s"} bound · drag to Present Home or another Plugin Home</span></div>`,
          },
          id,
          0
        ),
      ];

  return {
    schemaVersion: WORKFLOW_HOME_SCHEMA_VERSION,
    id,
    name,
    description,
    archetype: "workflow-home",
    workflowOnly: true,
    basePlugin: null,
    plugins: [...inferredPlugins],
    workflows,
    acceptsArtifactTypes,
    sampleArtifacts: sampleList,
    ui: {
      home: "default-surface",
      element: "ph-workflow-surface",
      aesthetic: "inherit",
    },
  };
}

function readStore(brainDir) {
  const file = resolveWorkflowHomesPath(brainDir);
  if (!fs.existsSync(file)) {
    return { schemaVersion: WORKFLOW_HOME_SCHEMA_VERSION, items: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    const items = Array.isArray(parsed?.items) ? parsed.items : [];
    return { schemaVersion: WORKFLOW_HOME_SCHEMA_VERSION, items };
  } catch {
    return { schemaVersion: WORKFLOW_HOME_SCHEMA_VERSION, items: [] };
  }
}

function writeStore(brainDir, store) {
  const file = resolveWorkflowHomesPath(brainDir);
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({
    schemaVersion: WORKFLOW_HOME_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    items: store.items,
  }, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
  return file;
}

function discoverInstalledPluginIds(brainDir) {
  const pluginsDir = path.join(path.resolve(brainDir), "plugins");
  if (!fs.existsSync(pluginsDir)) return new Set();
  const ids = new Set();
  for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    ids.add(entry.name);
    const manifestPath = path.join(pluginsDir, entry.name, "plugin.json");
    if (fs.existsSync(manifestPath)) {
      try {
        const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        if (typeof m?.id === "string") ids.add(m.id);
      } catch { /* ignore */ }
    }
  }
  return ids;
}

export function listWorkflowHomes({ brainDir = defaultGlobalBrainDir() } = {}) {
  const store = readStore(brainDir);
  return store.items.slice().sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

export function getWorkflowHome(id, { brainDir = defaultGlobalBrainDir() } = {}) {
  const clean = String(id || "").trim();
  if (!clean) return null;
  return listWorkflowHomes({ brainDir }).find((item) => item.id === clean) || null;
}

export function upsertWorkflowHome(raw, {
  brainDir = defaultGlobalBrainDir(),
  installedPluginIds,
  allowOverlay = false,
} = {}) {
  const valid = validateWorkflowHomeSpec(raw);
  const installed = installedPluginIds instanceof Set
    ? installedPluginIds
    : (Array.isArray(installedPluginIds) ? new Set(installedPluginIds) : discoverInstalledPluginIds(brainDir));

  if (!allowOverlay && installed.has(valid.id)) {
    throw new Error(
      `Workflow-only Home "${valid.id}" collides with installed base plugin "${valid.id}". Choose a distinct workflow-home ID or pass --allow-overlay.`
    );
  }

  const store = readStore(brainDir);
  const now = new Date().toISOString();
  const idx = store.items.findIndex((item) => item.id === valid.id);
  const record = {
    ...valid,
    createdAt: idx >= 0 && store.items[idx]?.createdAt ? store.items[idx].createdAt : now,
    updatedAt: now,
  };
  if (idx >= 0) {
    store.items[idx] = record;
  } else {
    store.items.push(record);
  }
  const storePath = writeStore(brainDir, store);
  return { ok: true, action: idx >= 0 ? "updated" : "created", workflowHome: record, storePath };
}

export function removeWorkflowHome(id, { brainDir = defaultGlobalBrainDir() } = {}) {
  const clean = String(id || "").trim();
  if (!ID_RE.test(clean)) {
    throw new Error(`Invalid workflow-home id "${id}"`);
  }
  const store = readStore(brainDir);
  const before = store.items.length;
  store.items = store.items.filter((item) => item.id !== clean);
  if (store.items.length === before) {
    return { ok: false, removed: false, id: clean, error: `Workflow-only Home "${clean}" not found` };
  }
  const storePath = writeStore(brainDir, store);
  return { ok: true, removed: true, id: clean, storePath };
}
