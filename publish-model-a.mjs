import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { auditLifecycleCheckout } from "./lifecycle-audit.mjs";
import { auditVisibilityCheckout, parseGithubRepoSlug } from "./visibility-audit.mjs";

export const PRESENT_PLUGIN_TOPIC = "present-plugin";
const TAG_RE = /^v?[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/;
const SHA_RE = /^[0-9a-f]{40}$/i;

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

function defaultGitRunner(checkout, gitArgs) {
  try {
    const stdout = execFileSync("git", ["-C", checkout, ...gitArgs], {
      encoding: "utf8",
      timeout: 15_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, stdout };
  } catch (error) {
    const stderr = typeof error?.stderr === "string" ? error.stderr.trim() : "";
    return { ok: false, stdout: "", error: stderr || error?.message || "git command failed" };
  }
}

function readGithubToken(probe = defaultTotalRecallJson) {
  const secret = probe(["auth", "secret", "get", "github_token", "--json"]);
  const token = secret?.found === true && typeof secret.value === "string" ? secret.value.trim() : "";
  if (!token || /[\r\n\0]/.test(token)) return null;
  return token;
}

export async function fetchGithubRepoTopics({
  owner,
  repo,
  token: suppliedToken,
  probe = defaultTotalRecallJson,
  fetchImpl = globalThis.fetch,
} = {}) {
  const token = suppliedToken !== undefined ? suppliedToken : readGithubToken(probe);
  if (!token) return { ok: false, topics: [], error: "GitHub credential (github_token) unavailable from Auth" };
  if (typeof fetchImpl !== "function") return { ok: false, topics: [], error: "HTTP fetch unavailable" };

  try {
    const res = await fetchImpl(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/topics`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "Total-Recall-Plugin-Manager",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      }
    );
    if (!res.ok) return { ok: false, topics: [], error: `GitHub topics GET failed (HTTP ${res.status})` };
    const data = await res.json();
    const topics = Array.isArray(data?.names) ? data.names.map(String) : [];
    return { ok: true, topics, error: null };
  } catch (error) {
    return { ok: false, topics: [], error: `GitHub topics GET failed: ${error?.message || "network error"}` };
  }
}

export async function updateGithubRepoTopics({
  owner,
  repo,
  topics,
  token: suppliedToken,
  probe = defaultTotalRecallJson,
  fetchImpl = globalThis.fetch,
} = {}) {
  const token = suppliedToken !== undefined ? suppliedToken : readGithubToken(probe);
  if (!token) return { ok: false, topics: [], error: "GitHub credential (github_token) unavailable from Auth" };
  if (typeof fetchImpl !== "function") return { ok: false, topics: [], error: "HTTP fetch unavailable" };

  const uniqueTopics = [...new Set((topics || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean))];
  try {
    const res = await fetchImpl(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/topics`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
          "User-Agent": "Total-Recall-Plugin-Manager",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        body: JSON.stringify({ names: uniqueTopics }),
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      }
    );
    if (!res.ok) return { ok: false, topics: [], error: `GitHub topics PUT failed (HTTP ${res.status})` };
    const data = await res.json();
    return { ok: true, topics: Array.isArray(data?.names) ? data.names.map(String) : uniqueTopics, error: null };
  } catch (error) {
    return { ok: false, topics: [], error: `GitHub topics PUT failed: ${error?.message || "network error"}` };
  }
}

function computePlanRevision(plan) {
  return createHash("sha256")
    .update(JSON.stringify({
      pluginId: plan.pluginId,
      repository: plan.repository,
      commit: plan.commit,
      releaseTag: plan.releaseTag,
      mode: plan.mode,
      topicsToApply: plan.topicsToApply,
    }))
    .digest("hex");
}

/**
 * Model A zero-custody publish:
 * - Enforces audit-visibility (tier/license/visibility/PII) AND audit-lifecycle before any publish.
 * - Preview-by-default; requires --apply <64-char-revision> to tag and apply GitHub topic.
 * - Public open/core plugins: tags HEAD and applies GitHub topic `present-plugin` via Auth github_token.
 * - Private commercial plugins: NEVER applies public discovery topics; tags HEAD and emits a verified
 *   Official Catalog entry for the signed `iiiii` catalog.
 */
export async function publishModelAPlugin({
  pluginId,
  pathArg,
  tag,
  applyRevision,
  auditVisibility = auditVisibilityCheckout,
  auditLifecycle = auditLifecycleCheckout,
  gitRunner = defaultGitRunner,
  probe = defaultTotalRecallJson,
  fetchImpl = globalThis.fetch,
  token,
} = {}) {
  if (!pluginId && !pathArg) {
    throw new Error("Select a plugin to publish with <plugin-id> or --path <checkout>");
  }

  const visibility = await auditVisibility({ pluginId, pathArg, verifyRemote: true });
  if (!visibility.ok) {
    throw new Error(
      `Refusing to publish "${pluginId || pathArg}" due to visibility/PII policy violation: ${(visibility.issues || []).join("; ")}`
    );
  }

  const resolvedCheckout = visibility.checkout || pathArg;
  const lifecycle = auditLifecycle(
    resolvedCheckout
      ? { pathArg: resolvedCheckout }
      : { pluginId: visibility.pluginId || pluginId }
  );
  if (!lifecycle.ok) {
    const failedChecks = Object.entries(lifecycle.checks || {})
      .filter(([, c]) => c && c.ok === false)
      .map(([name, c]) => `${name}: ${c.detail || c.error || "failed"}`);
    throw new Error(
      `Refusing to publish "${visibility.pluginId || pluginId}" due to lifecycle gate failure: ${failedChecks.join("; ") || "audit-lifecycle failed"}`
    );
  }

  const checkout = visibility.checkout;
  let manifest = visibility.manifest;
  if (!manifest && checkout) {
    try {
      manifest = JSON.parse(fs.readFileSync(path.join(checkout, "plugin.json"), "utf8"));
    } catch {
      manifest = {};
    }
  }
  manifest = manifest || {};
  const id = visibility.pluginId || manifest.id || pluginId;
  const version = String(manifest.version || "").trim();
  const releaseTag = String(tag || (version ? `v${version}` : "")).trim();
  if (!TAG_RE.test(releaseTag)) {
    throw new Error(`Invalid release tag "${releaseTag}". Expected semver tag like v1.0.0`);
  }

  const headRes = gitRunner(checkout, ["rev-parse", "HEAD"]);
  const commit = headRes.ok ? headRes.stdout.trim().toLowerCase() : "";
  if (!SHA_RE.test(commit)) {
    throw new Error(`Unable to resolve 40-character HEAD commit SHA in ${checkout}`);
  }

  const remoteRes = gitRunner(checkout, ["remote", "get-url", "origin"]);
  const slug = remoteRes.ok ? parseGithubRepoSlug(remoteRes.stdout.trim()) : null;
  if (!slug) {
    throw new Error(`Unable to resolve GitHub origin repository for "${id}"`);
  }

  const tierPolicy = visibility.tierPolicy || visibility.policy?.tierPolicy || "open";
  const remoteVisibility = visibility.actualVisibility ?? visibility.remoteVisibility ?? null;
  const isClosed = tierPolicy === "closed";
  if (isClosed && remoteVisibility !== "private") {
    throw new Error(`Refusing to publish commercial plugin "${id}": remote repository must be private`);
  }
  if (!isClosed && remoteVisibility !== "public") {
    throw new Error(
      `Refusing to publish "${id}" to public GitHub topic discovery while repository ${slug.slug} is "${remoteVisibility}". Make it public first via set-visibility --visibility public.`
    );
  }

  const mode = isClosed ? "official-catalog-private" : "github-topic-public";
  const topicsToApply = isClosed ? [] : [PRESENT_PLUGIN_TOPIC];
  const installRef = isClosed ? `official:${id}` : `github:${slug.slug}@${commit}`;
  const catalogEntry = {
    id,
    name: String(manifest.name || id),
    version,
    description: String(manifest.description || ""),
    tier: isClosed ? "commercial" : (tierPolicy === "core" ? "core" : "open"),
    bundled: tierPolicy === "core",
    repo: `https://github.com/${slug.slug}`,
    commit,
    use_cases: Array.isArray(manifest.use_cases) ? manifest.use_cases.map(String) : [],
  };

  const basePlan = {
    pluginId: id,
    checkout,
    repository: slug.slug,
    remoteVisibility,
    tierPolicy,
    mode,
    releaseTag,
    commit,
    topicsToApply,
    installRef,
    catalogEntry,
  };
  const revision = computePlanRevision(basePlan);

  if (!applyRevision) {
    return {
      ok: true,
      applied: false,
      action: "preview",
      revision,
      ...basePlan,
      nextStep: `Re-run with --apply ${revision} to create local tag ${releaseTag}${topicsToApply.length ? ` and apply GitHub topic "${PRESENT_PLUGIN_TOPIC}"` : ""}.`,
    };
  }

  if (String(applyRevision).trim() !== revision) {
    throw new Error(`Stale or mismatched --apply revision. Expected ${revision}`);
  }

  // Ensure local release tag points to HEAD
  const tagCheck = gitRunner(checkout, ["rev-parse", "-q", "--verify", `refs/tags/${releaseTag}`]);
  let tagAction = "already-exists";
  if (!tagCheck.ok) {
    const tagCreate = gitRunner(checkout, ["tag", "-a", releaseTag, "-m", `Release ${id} ${releaseTag}`]);
    if (!tagCreate.ok) {
      throw new Error(`Failed to create release tag ${releaseTag}: ${tagCreate.error}`);
    }
    tagAction = "created";
  }

  let finalTopics = [];
  if (mode === "github-topic-public") {
    const current = await fetchGithubRepoTopics({ owner: slug.owner, repo: slug.repo, token, probe, fetchImpl });
    if (!current.ok) {
      throw new Error(`Cannot read GitHub topics for ${slug.slug}: ${current.error}`);
    }
    const merged = [...new Set([...current.topics, ...topicsToApply])];
    const updated = await updateGithubRepoTopics({ owner: slug.owner, repo: slug.repo, topics: merged, token, probe, fetchImpl });
    if (!updated.ok) {
      throw new Error(`Cannot apply GitHub topic "${PRESENT_PLUGIN_TOPIC}" to ${slug.slug}: ${updated.error}`);
    }
    finalTopics = updated.topics;
  }

  return {
    ok: true,
    applied: true,
    action: mode === "github-topic-public" ? "published-github-topic" : "staged-official-catalog-private",
    revision,
    tagAction,
    topics: finalTopics,
    ...basePlan,
    note: "Push the release tag to origin via total-recall git when authorized.",
  };
}

export function formatPublishReport(result) {
  const lines = [
    `Model A Publish (${result.pluginId} @ ${result.releaseTag}) [${result.applied ? "applied" : "preview"}]`,
    `  Mode:       ${result.mode}`,
    `  Repository: ${result.repository} (${result.remoteVisibility})`,
    `  Commit:     ${result.commit}`,
    `  Install:    total-recall plugin install ${result.installRef}`,
    `  Revision:   ${result.revision}`,
  ];
  if (result.topicsToApply?.length) {
    lines.push(`  Topics:     ${(result.topics?.length ? result.topics : result.topicsToApply).join(", ")}`);
  }
  if (result.nextStep) lines.push(`  Next:       ${result.nextStep}`);
  if (result.note) lines.push(`  Note:       ${result.note}`);
  return lines;
}
