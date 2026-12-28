import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { classifyVisibilityPolicy, BUNDLED_CORE_PLUGIN_IDS } from "./visibility-audit.mjs";

const VALID_TIERS = new Set(["core", "open", "commercial"]);
const VALID_CHANNELS = new Set(["installed", "bundled", "official", "community", "peer"]);
const DEFAULT_PLUGINS_DIR = path.join(os.homedir(), ".agent", "skills", "total-recall", "plugins");

function parseJsonOutput(text) {
  const raw = typeof text === "string" ? text.trim() : "";
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { /* fall through */ }
  for (const line of raw.split("\n").reverse()) {
    try { return JSON.parse(line.trim()); } catch { /* continue */ }
  }
  return null;
}

function defaultTotalRecallJson(args, cwd = process.cwd()) {
  try {
    return parseJsonOutput(execFileSync("total-recall", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
      timeout: 30_000,
      stdio: ["ignore", "pipe", "pipe"],
    }));
  } catch (error) {
    return parseJsonOutput(error?.stdout);
  }
}

function normalizeTier(tierPolicy, rawTier) {
  if (tierPolicy === "closed" || rawTier === "commercial") return "commercial";
  if (tierPolicy === "core" || rawTier === "core") return "core";
  return "open";
}

function boundaryMatch(text, word) {
  if (!text) return false;
  const hay = String(text).toLowerCase();
  if (hay === word) return true;
  if (hay.startsWith(word)) return true;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}`, "i").test(hay);
}

/**
 * Deterministic semantic + boundary-lexical scoring across plugin metadata.
 * Intentionally excludes all social-proof metrics (stars, forks, watchers, downloads).
 */
export function scorePluginMatch(plugin, query) {
  const trimmed = String(query || "").trim().toLowerCase();
  if (!trimmed) {
    return { matched: true, score: plugin.officialVerified ? 5 : 0 };
  }
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return { matched: true, score: plugin.officialVerified ? 5 : 0 };
  }

  const id = String(plugin.id || "").toLowerCase();
  const name = String(plugin.name || "").toLowerCase();
  const desc = String(plugin.description || "").toLowerCase();
  const tags = [...(plugin.use_cases || []), ...(plugin.topics || [])].map((v) => String(v || "").toLowerCase());
  const tasks = (plugin.gateTasks || []).map((v) => String(v || "").toLowerCase());
  const subcommands = (plugin.subcommands || []).map((v) => String(v || "").toLowerCase());
  const skills = (plugin.skills || []).map((v) => String(v || "").toLowerCase());

  let totalScore = 0;
  for (const word of words) {
    let wordScore = 0;
    if (id === word) wordScore = Math.max(wordScore, 100);
    else if (boundaryMatch(id, word)) wordScore = Math.max(wordScore, 55);

    if (boundaryMatch(name, word)) wordScore = Math.max(wordScore, 40);
    if (tags.some((t) => boundaryMatch(t, word))) wordScore = Math.max(wordScore, 28);
    if (tasks.some((t) => boundaryMatch(t, word))) wordScore = Math.max(wordScore, 24);
    if (subcommands.some((s) => boundaryMatch(s, word))) wordScore = Math.max(wordScore, 22);
    if (skills.some((s) => boundaryMatch(s, word))) wordScore = Math.max(wordScore, 20);
    if (boundaryMatch(desc, word)) wordScore = Math.max(wordScore, 15);

    if (wordScore === 0) return { matched: false, score: 0 };
    totalScore += wordScore;
  }

  if (plugin.officialVerified) totalScore += 5;
  if (plugin.installed) totalScore += 2;
  return { matched: true, score: totalScore };
}

export function loadInstalledPlugins({ pluginsDir = DEFAULT_PLUGINS_DIR } = {}) {
  const results = [];
  if (!pluginsDir || !fs.existsSync(pluginsDir)) return results;

  for (const entry of fs.readdirSync(pluginsDir).filter((n) => !n.startsWith(".")).sort()) {
    const full = path.join(pluginsDir, entry);
    let stat;
    try { stat = fs.statSync(full); } catch { continue; }
    if (!stat.isDirectory()) continue;

    const manifestPath = path.join(full, "plugin.json");
    if (!fs.existsSync(manifestPath)) continue;

    let manifest;
    try { manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")); } catch { continue; }
    if (!manifest || typeof manifest.id !== "string" || !manifest.id.trim()) continue;

    const policy = classifyVisibilityPolicy(manifest);
    const tier = normalizeTier(policy.tierPolicy, manifest.distribution?.tier);
    const brickReady =
      fs.existsSync(path.join(full, "capability", "index.mjs")) ||
      fs.existsSync(path.join(full, "capability", "BRICK.md"));

    const subcommands = Array.isArray(manifest.cli?.subcommands)
      ? manifest.cli.subcommands.map((s) => `${s.name || ""} ${s.description || ""}`.trim()).filter(Boolean)
      : [];
    const skills = Array.isArray(manifest.skills)
      ? manifest.skills.map((s) => `${s.id || ""} ${s.description || ""}`.trim()).filter(Boolean)
      : [];
    const gateTasks = Array.isArray(manifest.gate?.tasks)
      ? manifest.gate.tasks.map(String)
      : [];

    results.push({
      id: manifest.id.trim(),
      name: String(manifest.name || manifest.id).trim(),
      version: String(manifest.version || "0.0.0").trim(),
      description: String(manifest.description || "").trim(),
      license: String(manifest.license || (tier === "commercial" ? "UNLICENSED" : "MIT")).trim(),
      tier,
      bundled: BUNDLED_CORE_PLUGIN_IDS.includes(manifest.id.trim()),
      installed: true,
      officialVerified: BUNDLED_CORE_PLUGIN_IDS.includes(manifest.id.trim()),
      brickReady,
      use_cases: Array.isArray(manifest.use_cases) ? manifest.use_cases.map(String) : [],
      topics: [],
      gateTasks,
      subcommands,
      skills,
      repo: null,
      commit: null,
      installHint: manifest.id.trim(),
      requiresCommitPin: false,
      channels: ["installed"],
    });
  }
  return results;
}

export async function searchGithubCommunityChannel({
  query = "",
  useCase = null,
  fetchImpl = globalThis.fetch,
  timeoutMs = 8_000,
  perPage = 25,
} = {}) {
  if (typeof fetchImpl !== "function") {
    return { ok: false, offline: true, plugins: [], error: "HTTP fetch unavailable" };
  }
  const parts = ["topic:present-plugin"];
  if (query && String(query).trim()) parts.push(String(query).trim());
  if (useCase && String(useCase).trim()) parts.push(String(useCase).trim());
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(parts.join(" "))}&per_page=${Math.min(50, Math.max(1, Number(perPage) || 25))}`;

  try {
    const res = await fetchImpl(url, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "Total-Recall-Plugin-Manager",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return { ok: false, offline: true, plugins: [], error: `GitHub community search unavailable (HTTP ${res.status})` };
    }
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    // Intentionally omit stars, forks, watchers, and GitHub score (zero social proof).
    const plugins = items.map((repo) => {
      const fullName = String(repo.full_name || "").trim();
      const rawName = String(repo.name || "").trim();
      const id = rawName.replace(/^tr-plugin-/, "").replace(/^present-plugin-/, "") || rawName;
      const licenseSpdx = repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION"
        ? String(repo.license.spdx_id)
        : "unknown";
      return {
        id,
        name: rawName || id,
        version: String(repo.default_branch || "main"),
        description: String(repo.description || "").trim(),
        license: licenseSpdx,
        tier: "open",
        bundled: false,
        installed: false,
        officialVerified: false,
        brickReady: false,
        use_cases: [],
        topics: Array.isArray(repo.topics) ? repo.topics.map(String) : [],
        gateTasks: [],
        subcommands: [],
        skills: [],
        repo: String(repo.html_url || (fullName ? `https://github.com/${fullName}` : "")),
        fullName,
        commit: null,
        installHint: fullName ? `github:${fullName}@<40-char-sha>` : id,
        requiresCommitPin: true,
        channels: ["community"],
      };
    });
    return { ok: true, offline: false, plugins, error: null };
  } catch (error) {
    return { ok: false, offline: true, plugins: [], error: `GitHub community search offline: ${error?.message || "network error"}` };
  }
}

function mergeCandidate(map, incoming) {
  if (!incoming || !incoming.id) return;
  const existing = map.get(incoming.id);
  if (!existing) {
    map.set(incoming.id, {
      ...incoming,
      channels: [...new Set(incoming.channels || [])],
      use_cases: [...new Set(incoming.use_cases || [])],
      topics: [...new Set(incoming.topics || [])],
      gateTasks: [...new Set(incoming.gateTasks || [])],
      subcommands: [...new Set(incoming.subcommands || [])],
      skills: [...new Set(incoming.skills || [])],
    });
    return;
  }

  existing.channels = [...new Set([...existing.channels, ...(incoming.channels || [])])];
  existing.installed = existing.installed || Boolean(incoming.installed);
  existing.bundled = existing.bundled || Boolean(incoming.bundled);
  existing.officialVerified = existing.officialVerified || Boolean(incoming.officialVerified);
  existing.brickReady = existing.brickReady || Boolean(incoming.brickReady);
  if (!existing.description && incoming.description) existing.description = incoming.description;
  if ((!existing.repo || existing.repo === null) && incoming.repo) existing.repo = incoming.repo;
  if (!existing.commit && incoming.commit) existing.commit = incoming.commit;
  if (incoming.tier === "commercial") existing.tier = "commercial";
  else if (incoming.tier === "core" && existing.tier !== "commercial") existing.tier = "core";
  if (existing.license === "unknown" && incoming.license && incoming.license !== "unknown") {
    existing.license = incoming.license;
  }
  existing.use_cases = [...new Set([...existing.use_cases, ...(incoming.use_cases || [])])];
  existing.topics = [...new Set([...existing.topics, ...(incoming.topics || [])])];
  existing.gateTasks = [...new Set([...existing.gateTasks, ...(incoming.gateTasks || [])])];
  existing.subcommands = [...new Set([...existing.subcommands, ...(incoming.subcommands || [])])];
  existing.skills = [...new Set([...existing.skills, ...(incoming.skills || [])])];
  if (existing.installed) {
    existing.installHint = existing.id;
    existing.requiresCommitPin = false;
  } else if (existing.bundled) {
    existing.installHint = existing.id;
    existing.requiresCommitPin = false;
  } else if (existing.officialVerified && !existing.installHint.startsWith("official:")) {
    existing.installHint = `official:${existing.id}`;
    existing.requiresCommitPin = false;
  }
}

export async function discoverUnifiedPlugins({
  query = "",
  tier = null,
  channel = null,
  useCase = null,
  bricksOnly = false,
  offline = false,
  pluginsDir = DEFAULT_PLUGINS_DIR,
  probe = defaultTotalRecallJson,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (tier && !VALID_TIERS.has(tier)) {
    throw new Error(`Invalid --tier "${tier}". Allowed: core, open, commercial`);
  }
  if (channel && !VALID_CHANNELS.has(channel)) {
    throw new Error(`Invalid --channel "${channel}". Allowed: installed, bundled, official, community, peer`);
  }

  const byId = new Map();
  const channelsStatus = {
    installed: { ok: true, count: 0 },
    official: { ok: false, verified: false, count: 0, error: null },
    community: { ok: false, offline: Boolean(offline), count: 0, error: null },
    peer: { ok: false, offline: Boolean(offline), count: 0, error: null },
  };

  // 1. Installed local plugins (offline, rich metadata: gate.tasks, skills, cli, capability/)
  const installed = loadInstalledPlugins({ pluginsDir });
  channelsStatus.installed.count = installed.length;
  for (const item of installed) mergeCandidate(byId, item);

  // 2. Official Signed Catalog + Bundled Core (offline Ed25519 verified via Core)
  const coreSearch = probe(["plugin", "search", "--json"]);
  if (coreSearch && typeof coreSearch === "object") {
    const bundledList = Array.isArray(coreSearch.bundled) ? coreSearch.bundled : [];
    const officialList = Array.isArray(coreSearch.official) ? coreSearch.official : [];
    channelsStatus.official.ok = true;
    channelsStatus.official.verified = Boolean(coreSearch.officialVerified);
    channelsStatus.official.count = officialList.length;

    for (const p of bundledList) {
      mergeCandidate(byId, {
        id: String(p.id),
        name: String(p.name || p.id),
        version: String(p.version || "0.0.0"),
        description: String(p.description || ""),
        license: "MIT",
        tier: "core",
        bundled: true,
        installed: Boolean(p.installed),
        officialVerified: true,
        brickReady: false,
        use_cases: Array.isArray(p.use_cases) ? p.use_cases.map(String) : [],
        topics: [],
        gateTasks: [],
        subcommands: [],
        skills: [],
        repo: null,
        commit: null,
        installHint: String(p.id),
        requiresCommitPin: false,
        channels: ["bundled"],
      });
    }

    for (const p of officialList) {
      const normalizedTier = normalizeTier(p.tier === "commercial" ? "closed" : p.tier, p.tier);
      mergeCandidate(byId, {
        id: String(p.id),
        name: String(p.name || p.id),
        version: String(p.version || "0.0.0"),
        description: String(p.description || ""),
        license: normalizedTier === "commercial" ? "UNLICENSED" : "MIT",
        tier: normalizedTier,
        bundled: Boolean(p.bundled),
        installed: false,
        officialVerified: Boolean(coreSearch.officialVerified),
        brickReady: false,
        use_cases: Array.isArray(p.use_cases) ? p.use_cases.map(String) : [],
        topics: [],
        gateTasks: [],
        subcommands: [],
        skills: [],
        repo: p.repo || null,
        commit: p.commit || null,
        installHint: p.bundled ? String(p.id) : `official:${p.id}`,
        requiresCommitPin: false,
        channels: p.bundled ? ["official", "bundled"] : ["official"],
      });
    }

    // 3. Mesh Peers (already included in coreSearch.peers when online)
    const peerList = Array.isArray(coreSearch.peers) ? coreSearch.peers : [];
    if (offline) {
      channelsStatus.peer.ok = false;
      channelsStatus.peer.offline = true;
      channelsStatus.peer.count = 0;
    } else {
      channelsStatus.peer.ok = true;
      channelsStatus.peer.offline = false;
      channelsStatus.peer.count = peerList.length;
      for (const p of peerList) {
        mergeCandidate(byId, {
          id: String(p.id),
          name: String(p.name || p.id),
          version: String(p.version || "0.0.0"),
          description: String(p.description || ""),
          license: "unknown",
          tier: "open",
          bundled: false,
          installed: false,
          officialVerified: false,
          brickReady: false,
          use_cases: Array.isArray(p.use_cases) ? p.use_cases.map(String) : [],
          topics: [],
          gateTasks: [],
          subcommands: [],
          skills: [],
          repo: null,
          commit: null,
          installHint: p.source || `peer:${p.peer || "mesh"}/${p.id}`,
          requiresCommitPin: false,
          channels: ["peer"],
        });
      }
    }
  } else {
    channelsStatus.official.error = "Core plugin catalog unavailable";
  }

  // 4. Direct GitHub topic:present-plugin community search (skipped when --offline or channel excludes community)
  const shouldQueryCommunity = !offline && (!channel || channel === "community");
  if (shouldQueryCommunity) {
    const community = await searchGithubCommunityChannel({ query, useCase, fetchImpl });
    channelsStatus.community.ok = community.ok;
    channelsStatus.community.offline = community.offline;
    channelsStatus.community.count = community.plugins.length;
    channelsStatus.community.error = community.error;
    for (const p of community.plugins) mergeCandidate(byId, p);
  }

  // Filter & score
  const filtered = [];
  for (const plugin of byId.values()) {
    if (tier && plugin.tier !== tier) continue;
    if (channel && !plugin.channels.includes(channel)) continue;
    if (bricksOnly && !plugin.brickReady) continue;
    if (useCase && ![...plugin.use_cases, ...plugin.topics].includes(useCase)) continue;

    const match = scorePluginMatch(plugin, query);
    if (!match.matched) continue;
    filtered.push({ ...plugin, score: match.score });
  }

  // Deterministic ranking: relevance score DESC, officialVerified DESC, id ASC (zero social proof)
  filtered.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.officialVerified !== a.officialVerified) return b.officialVerified ? 1 : -1;
    return a.id.localeCompare(b.id);
  });

  return {
    ok: true,
    query: String(query || "").trim(),
    filters: { tier, channel, useCase, bricksOnly: Boolean(bricksOnly), offline: Boolean(offline) },
    channelsStatus,
    total: filtered.length,
    plugins: filtered,
  };
}

export function formatDiscoveryReport(report) {
  const lines = [];
  const headerQuery = report.query ? `"${report.query}"` : "*";
  lines.push(`Unified Model A Plugin Discovery (${headerQuery}) — ${report.total} match(es)`);
  lines.push(
    `  Channels: installed=${report.channelsStatus.installed.count}, ` +
    `official=${report.channelsStatus.official.count}${report.channelsStatus.official.verified ? " (verified)" : ""}, ` +
    `community=${report.channelsStatus.community.offline ? "offline" : report.channelsStatus.community.count}, ` +
    `peer=${report.channelsStatus.peer.offline ? "offline" : report.channelsStatus.peer.count}`
  );
  if (report.plugins.length === 0) {
    lines.push("  No matching plugins found.");
    return lines;
  }
  for (const p of report.plugins) {
    const badges = [
      p.tier,
      p.license,
      ...(p.brickReady ? ["brick"] : []),
      ...(p.installed ? ["installed"] : []),
      ...(p.officialVerified ? ["verified"] : []),
    ].join(" | ");
    lines.push(`  • ${p.name} (${p.id} v${p.version}) [${badges}]`);
    if (p.description) lines.push(`    ${p.description}`);
    lines.push(`    Channels: ${p.channels.join(", ")} · Install: total-recall plugin install ${p.installHint}`);
  }
  return lines;
}
