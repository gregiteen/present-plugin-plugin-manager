import fs from "node:fs";

export const PLUGIN_SPEC_VERSION = 1;

export const PLUGIN_TIERS = Object.freeze(["core", "open", "commercial"]);

export const PLUGIN_ARCHETYPES = Object.freeze({
  "capability-app": Object.freeze({
    id: "capability-app",
    description: "Full user-facing workbench plus host-free reusable capability/ app brick",
    defaultTier: "open",
    forcedTier: null,
    allowPublic: true,
    capability: true,
    withUi: true,
    brickOnly: false,
  }),
  "service-connector": Object.freeze({
    id: "service-connector",
    description: "External API/SaaS connector with Auth secrets, stdin token verification, and capability client",
    defaultTier: "open",
    forcedTier: null,
    allowPublic: true,
    capability: true,
    withUi: true,
    brickOnly: false,
  }),
  "commercial-managed": Object.freeze({
    id: "commercial-managed",
    description: "Private commercial money-maker plugin (UNLICENSED, closed, strictly private GitHub repo)",
    defaultTier: "commercial",
    forcedTier: "commercial",
    allowPublic: false,
    capability: true,
    withUi: true,
    brickOnly: false,
  }),
  "bundled-core": Object.freeze({
    id: "bundled-core",
    description: "Foundational open-source Total Recall platform plugin (MIT, core tier)",
    defaultTier: "core",
    forcedTier: "core",
    allowPublic: true,
    capability: false,
    withUi: true,
    brickOnly: false,
  }),
  "brick-only": Object.freeze({
    id: "brick-only",
    description: "Pure portable capability/ code brick for vendoring into external apps (no dashboard Home)",
    defaultTier: "open",
    forcedTier: null,
    allowPublic: true,
    capability: true,
    withUi: false,
    brickOnly: true,
  }),
  "import-bridge": Object.freeze({
    id: "import-bridge",
    description: "Wrap or promote an existing SKILL.md, MCP server, or external tool pack",
    defaultTier: "open",
    forcedTier: null,
    allowPublic: true,
    capability: false,
    withUi: true,
    brickOnly: false,
  }),
  "workflow-home": Object.freeze({
    id: "workflow-home",
    description: "Declarative workflow-only Home rendered on Present Home's shared generative surface without a base plugin",
    defaultTier: "open",
    forcedTier: null,
    allowPublic: true,
    capability: false,
    withUi: true,
    brickOnly: false,
    workflowOnly: true,
  }),
});

const ID_PATTERN = /^[a-z][a-z0-9-]{1,63}$/;
const SECRET_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;

export function getArchetypeDefinition(archetype) {
  if (!archetype) return null;
  const key = String(archetype).trim();
  const def = PLUGIN_ARCHETYPES[key];
  if (!def) {
    throw new Error(
      `Unknown plugin archetype "${archetype}". Expected one of: ${Object.keys(PLUGIN_ARCHETYPES).join(", ")}`
    );
  }
  return def;
}

export function normalizeTier(tier) {
  if (tier === undefined || tier === null || tier === "") return null;
  const key = String(tier).trim().toLowerCase();
  if (!PLUGIN_TIERS.includes(key)) {
    throw new Error(`Unknown plugin tier "${tier}". Expected one of: ${PLUGIN_TIERS.join(", ")}`);
  }
  return key;
}

export function resolveTierAndArchetype({ tier = null, archetype = null, isPublic = false } = {}) {
  const arch = archetype ? getArchetypeDefinition(archetype) : null;
  const normalizedTier = normalizeTier(tier);

  if (arch?.forcedTier && normalizedTier && normalizedTier !== arch.forcedTier) {
    throw new Error(
      `Archetype "${arch.id}" requires --tier ${arch.forcedTier} (cannot combine with --tier ${normalizedTier})`
    );
  }

  const effectiveTier = normalizedTier || arch?.forcedTier || arch?.defaultTier || "open";
  const effectiveArchetype = arch?.id || null;

  if (isPublic && (effectiveTier === "commercial" || (arch && !arch.allowPublic))) {
    throw new Error(
      `Refused: commercial plugin (${effectiveArchetype || "tier=commercial"}) cannot be created with --public; commercial repositories must remain private`
    );
  }

  return {
    tier: effectiveTier,
    archetype: effectiveArchetype,
    definition: arch,
    license: effectiveTier === "commercial" ? "UNLICENSED" : "MIT",
    distribution: {
      tier: effectiveTier === "commercial" ? "official" : (effectiveTier === "core" ? "core" : "community"),
      license: effectiveTier === "commercial" ? "closed" : "open",
    },
  };
}

export function validatePluginSpec(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("PluginSpec must be a JSON object");
  }
  const version = raw.specVersion ?? raw.spec_version ?? PLUGIN_SPEC_VERSION;
  if (version !== PLUGIN_SPEC_VERSION) {
    throw new Error(`Unsupported PluginSpec version "${version}" (expected ${PLUGIN_SPEC_VERSION})`);
  }

  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!ID_PATTERN.test(id)) {
    throw new Error(`Invalid PluginSpec id "${id}". Must match ^[a-z][a-z0-9-]{1,63}$`);
  }

  const isPublic = Boolean(raw.public === true);
  const localOnly = Boolean(raw.localOnly === true || raw.local_only === true);
  if (localOnly && isPublic) {
    throw new Error("PluginSpec cannot set both localOnly and public");
  }

  const resolved = resolveTierAndArchetype({
    tier: raw.tier,
    archetype: raw.archetype,
    isPublic,
  });

  const apiKeys = Array.isArray(raw.apiKeys ?? raw.api_keys)
    ? (raw.apiKeys ?? raw.api_keys).map((k) => String(k).trim()).filter(Boolean)
    : [];
  for (const key of apiKeys) {
    if (!SECRET_KEY_PATTERN.test(key)) {
      throw new Error(`Invalid PluginSpec secret key "${key}". Must be UPPER_SNAKE_CASE`);
    }
  }

  const useCases = Array.isArray(raw.useCases ?? raw.use_cases)
    ? (raw.useCases ?? raw.use_cases).map((u) => String(u).trim()).filter(Boolean)
    : [];

  const task = raw.task && typeof raw.task === "object" ? raw.task : null;
  if (task) {
    if (!task.command || !task.schedule || !task.intent) {
      throw new Error("PluginSpec task requires command, schedule, and intent");
    }
  }

  return {
    specVersion: PLUGIN_SPEC_VERSION,
    id,
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : null,
    description: typeof raw.description === "string" && raw.description.trim() ? raw.description.trim() : null,
    tier: resolved.tier,
    archetype: resolved.archetype,
    useCases,
    apiKeys,
    category: typeof raw.category === "string" && raw.category.trim() ? raw.category.trim() : null,
    fromSkill: typeof (raw.fromSkill ?? raw.from_skill) === "string" && String(raw.fromSkill ?? raw.from_skill).trim()
      ? String(raw.fromSkill ?? raw.from_skill).trim()
      : null,
    repoDir: typeof (raw.repoDir ?? raw.repo_dir) === "string" && String(raw.repoDir ?? raw.repo_dir).trim()
      ? String(raw.repoDir ?? raw.repo_dir).trim()
      : null,
    capability: raw.capability !== undefined ? Boolean(raw.capability) : Boolean(resolved.definition?.capability),
    withUi: raw.withUi !== undefined ? Boolean(raw.withUi) : (raw.with_ui !== undefined ? Boolean(raw.with_ui) : Boolean(resolved.definition?.withUi)),
    withGenerator: Boolean(raw.withGenerator || raw.with_generator),
    public: isPublic,
    localOnly,
    noInstall: Boolean(raw.noInstall || raw.no_install),
    task,
  };
}

export function loadPluginSpecFile(specPath, { readFileSync = fs.readFileSync } = {}) {
  const rawText = specPath === "-"
    ? readFileSync(0, "utf8")
    : readFileSync(specPath, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (error) {
    throw new Error(`Invalid JSON in PluginSpec (${specPath}): ${error.message}`);
  }
  return validatePluginSpec(parsed);
}

export function specToCreateArgs(spec) {
  const valid = validatePluginSpec(spec);
  const out = [valid.id];
  if (valid.name) out.push("--name", valid.name);
  if (valid.description) out.push("--description", valid.description);
  if (valid.tier) out.push("--tier", valid.tier);
  if (valid.archetype) out.push("--archetype", valid.archetype);
  for (const uc of valid.useCases) out.push("--use-case", uc);
  for (const key of valid.apiKeys) out.push("--api-key", key);
  if (valid.category) out.push("--category", valid.category);
  if (valid.fromSkill) out.push("--from-skill", valid.fromSkill);
  if (valid.repoDir) out.push("--repo-dir", valid.repoDir);
  if (valid.capability) out.push("--capability");
  if (valid.withUi) out.push("--with-ui");
  if (valid.withGenerator) out.push("--with-generator");
  if (valid.task) {
    out.push(
      "--with-task",
      "--task-command", String(valid.task.command),
      "--task-schedule", String(valid.task.schedule),
      "--task-intent", String(valid.task.intent),
    );
  }
  if (valid.localOnly) out.push("--local-only");
  if (valid.public) out.push("--public");
  if (valid.noInstall) out.push("--no-install");
  return out;
}
