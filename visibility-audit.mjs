import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { nativeOwnerInventory, readJson } from "./dependency-inventory.mjs";
import { resolvePluginCheckout, safeStat } from "./lifecycle-audit.mjs";

export const BUNDLED_CORE_PLUGIN_IDS = Object.freeze([
  "auth",
  "ssss",
  "mesh",
  "openwiki",
  "composable-cli",
  "meta-harness",
  "code-quality",
  "security",
  "embeddings",
  "git",
  "automations",
  "operator-alerts",
  "skill-manager",
  "storage",
  "project-manager",
  "plugin-manager",
  "wifi",
  "creative-search",
  "decision",
]);

const APPROVED_OPEN_LICENSES = new Set([
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
]);

const GITHUB_OWNER_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const GITHUB_REPO_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;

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
      maxBuffer: 32 * 1024 * 1024,
      timeout: 120_000,
      stdio: ["ignore", "pipe", "pipe"],
    }));
  } catch (error) {
    return parseJsonOutput(error?.stdout);
  }
}

function fastInventories({ installedPlugins, registeredBrains, probe = defaultTotalRecallJson } = {}) {
  if (installedPlugins !== undefined && registeredBrains !== undefined) {
    return { installed: installedPlugins, brains: registeredBrains };
  }
  let fast = null;
  try {
    fast = nativeOwnerInventory();
  } catch {
    fast = null;
  }
  return {
    installed: installedPlugins !== undefined ? installedPlugins : (fast?.installed ?? probe(["plugin", "list", "--json"])),
    brains: registeredBrains !== undefined ? registeredBrains : (fast?.projects ?? probe(["brain", "list", "--json"])),
  };
}

function defaultGitRunner(checkout, gitArgs) {
  try {
    const stdout = execFileSync("git", ["-C", checkout, ...gitArgs], {
      encoding: "utf8",
      timeout: 10_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, stdout };
  } catch (error) {
    const stderr = typeof error?.stderr === "string" ? error.stderr.trim() : "";
    return { ok: false, stdout: "", error: stderr || error?.message || "git command failed" };
  }
}

export function parseGithubRepoSlug(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let pathname = null;
  const scpMatch = trimmed.match(/^(?:[^:@/\s]+@)?github\.com:([^/\s]+\/[^\s]+)$/i);
  if (scpMatch) {
    pathname = scpMatch[1];
  } else {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname.toLowerCase() !== "github.com") return null;
      pathname = parsed.pathname.replace(/^\/+/, "");
    } catch {
      return null;
    }
  }

  if (!pathname) return null;
  const parts = pathname.replace(/\/+$/, "").split("/");
  if (parts.length !== 2) return null;
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  if (!GITHUB_OWNER_RE.test(owner) || !GITHUB_REPO_RE.test(repo)) return null;
  return { owner, repo, slug: `${owner}/${repo}` };
}

export function classifyVisibilityPolicy(manifest, {
  bundledIds = new Set(BUNDLED_CORE_PLUGIN_IDS),
} = {}) {
  const id = typeof manifest?.id === "string" ? manifest.id.trim() : null;
  const license = typeof manifest?.license === "string" ? manifest.license.trim() : null;
  const distTier = typeof manifest?.distribution?.tier === "string" ? manifest.distribution.tier.trim() : null;
  const distLicense = typeof manifest?.distribution?.license === "string" ? manifest.distribution.license.trim() : null;
  const distVisibility = typeof manifest?.distribution?.visibility === "string" ? manifest.distribution.visibility.trim() : null;
  const monModel = typeof manifest?.monetization?.model === "string" ? manifest.monetization.model.trim() : null;
  const isPaid = Boolean(monModel && monModel !== "free");
  const isClosed = license === "UNLICENSED" || license === "Proprietary" || distLicense === "closed" || isPaid;

  if (isClosed) {
    return {
      tierPolicy: "closed",
      expectedVisibility: "private",
      requiresUnlicensed: true,
      requiresPrivatePackage: true,
      isPaid,
      reason: isPaid
        ? `monetized plugin (${monModel})`
        : distLicense === "closed"
          ? "distribution.license is closed"
          : `manifest.license is ${license}`,
    };
  }

  if (distTier === "core" || (id && bundledIds.has(id))) {
    return {
      tierPolicy: "core",
      expectedVisibility: "public",
      requiresUnlicensed: false,
      requiresPrivatePackage: false,
      isPaid: false,
      reason: "bundled open-source core plugin",
    };
  }

  return {
    tierPolicy: "open",
    expectedVisibility: distVisibility === "public" || distVisibility === "private" ? distVisibility : null,
    requiresUnlicensed: false,
    requiresPrivatePackage: false,
    isPaid: false,
    reason: distVisibility
      ? `open plugin with explicit distribution.visibility=${distVisibility}`
      : "open-licensed non-bundled plugin",
  };
}

function readGithubToken(probe = defaultTotalRecallJson) {
  const secret = probe(["auth", "secret", "get", "github_token", "--json"]);
  const token = secret?.found === true && typeof secret.value === "string" ? secret.value.trim() : "";
  if (!token || /[\r\n\0]/.test(token)) return null;
  return token;
}

export async function verifyGithubIdentity({
  token: suppliedToken,
  probe = defaultTotalRecallJson,
  fetchImpl = globalThis.fetch,
} = {}) {
  const token = suppliedToken !== undefined ? suppliedToken : readGithubToken(probe);
  if (!token) {
    return { ok: false, login: null, error: "GitHub credential (github_token) unavailable from Auth" };
  }
  if (typeof fetchImpl !== "function") {
    return { ok: false, login: null, error: "HTTP fetch implementation unavailable" };
  }
  let response;
  try {
    response = await fetchImpl("https://api.github.com/user", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "Total-Recall-Plugin-Manager",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    return { ok: false, login: null, error: `GitHub API identity check failed: ${error?.message || "network error"}` };
  }
  if (!response.ok) {
    return { ok: false, login: null, status: response.status, error: `GitHub API identity check returned HTTP ${response.status}` };
  }
  let data;
  try {
    data = await response.json();
  } catch {
    return { ok: false, login: null, error: "GitHub API identity check returned invalid JSON" };
  }
  const login = typeof data?.login === "string" ? data.login.trim() : "";
  if (!GITHUB_OWNER_RE.test(login)) {
    return { ok: false, login: null, error: "GitHub API returned invalid user login" };
  }
  return { ok: true, login };
}

export async function fetchGithubRepoMetadata({
  owner,
  repo,
  token: suppliedToken,
  probe = defaultTotalRecallJson,
  fetchImpl = globalThis.fetch,
} = {}) {
  const token = suppliedToken !== undefined ? suppliedToken : readGithubToken(probe);
  if (!token) {
    return { ok: false, found: false, error: "GitHub credential (github_token) unavailable from Auth" };
  }
  if (typeof fetchImpl !== "function") {
    return { ok: false, found: false, error: "HTTP fetch implementation unavailable" };
  }

  let response;
  try {
    response = await fetchImpl(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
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
  } catch (error) {
    return { ok: false, found: false, error: `GitHub API request failed: ${error?.message || "network error"}` };
  }

  if (response.status === 404) {
    return { ok: false, found: false, status: 404, error: `GitHub repository ${owner}/${repo} not found (HTTP 404)` };
  }
  if (!response.ok) {
    return { ok: false, found: false, status: response.status, error: `GitHub API returned HTTP ${response.status}` };
  }

  let data;
  try {
    data = await response.json();
  } catch {
    return { ok: false, found: false, error: "GitHub API returned invalid JSON" };
  }

  const visibility = data?.private === true
    ? "private"
    : (typeof data?.visibility === "string" ? data.visibility : "public");

  return {
    ok: true,
    found: true,
    id: data?.id ?? null,
    fullName: data?.full_name ?? `${owner}/${repo}`,
    private: Boolean(data?.private),
    visibility,
    archived: Boolean(data?.archived),
    disabled: Boolean(data?.disabled),
    fork: Boolean(data?.fork),
  };
}

const OPERATOR_SCAN_TEXT_EXTS = new Set([
  ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".json", ".md", ".txt", ".sh", ".yaml", ".yml", ".toml", ".html", ".css",
]);
const GENERIC_HOME_USERS = new Set(["user", "users", "you", "yourname", "example", "demo", "alice", "bob", "runner", "ci", "root", "ubuntu", "node", "app"]);
const CGNAT_MESH_IP_RE = new RegExp("\\b100\\." + "64\\.(\\d{1,3})\\.(\\d{1,3})\\b(?!\\/(?:10|16|24|32)\\b)", "g");
const PRIVATE_MESH_HOST_RE = /\b[a-z0-9-]+\.mesh\.([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:app|com|io|net|org|dev|ai|co|cloud|me|sh|xyz|tech|systems|internal|lan|home|arpa|local))\b/gi;
const EXAMPLE_MESH_DOMAINS = new Set(["example.org", "example.com", "example.net", "example.test", "example.invalid", "localhost.localdomain"]);
const PERSONAL_HOME_PATH_RE = /\/(?:Users|home)\/([A-Za-z][A-Za-z0-9._-]{2,31})\//g;

function hasSpecificCgnatIp(content) {
  for (const match of content.matchAll(CGNAT_MESH_IP_RE)) {
    const third = Number(match[1]);
    const fourth = Number(match[2]);
    // Ignore RFC 6598 network address 100.64.0.0/10 base when cited as range documentation.
    if (third === 0 && fourth === 0) continue;
    return true;
  }
  return false;
}

function hasPrivateMeshHostname(content) {
  for (const match of content.matchAll(PRIVATE_MESH_HOST_RE)) {
    const suffix = match[1].toLowerCase();
    if (EXAMPLE_MESH_DOMAINS.has(suffix) || suffix.endsWith(".example.org") || suffix.endsWith(".example.com") || suffix.endsWith(".example.net")) {
      continue;
    }
    return true;
  }
  return false;
}

export function scanOperatorHardcoding(checkout, {
  gitRunner = defaultGitRunner,
  isPublicRepo = false,
} = {}) {
  const findings = [];
  const trackedRes = gitRunner(checkout, ["ls-files"]);
  if (!trackedRes.ok) {
    return { ok: true, scanned: 0, findings };
  }
  const tracked = trackedRes.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (isPublicRepo) {
    const projectDocs = tracked.filter((rel) => rel === "docs/projects" || rel.startsWith("docs/projects/"));
    if (projectDocs.length > 0) {
      findings.push(`public repository tracks ${projectDocs.length} internal docs/projects/ file(s) (e.g. ${projectDocs[0]})`);
    }
  }

  let scanned = 0;
  for (const rel of tracked) {
    if (
      rel.startsWith("test/") ||
      rel.startsWith("tests/") ||
      rel.startsWith("docs/projects/") ||
      rel === "package-lock.json" ||
      rel === "pnpm-lock.yaml" ||
      rel.endsWith(".test.mjs") ||
      rel.endsWith(".spec.mjs")
    ) {
      continue;
    }
    const ext = path.extname(rel).toLowerCase();
    if (!OPERATOR_SCAN_TEXT_EXTS.has(ext) && path.basename(rel) !== "LICENSE") continue;
    const full = path.join(checkout, rel);
    const stat = safeStat(full);
    if (!stat || !stat.isFile() || stat.size > 512 * 1024) continue;
    let content;
    try {
      content = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    scanned++;
    if (hasSpecificCgnatIp(content)) {
      findings.push(`${rel}: contains hardcoded mesh CGNAT IP literal`);
    }
    if (hasPrivateMeshHostname(content)) {
      findings.push(`${rel}: contains hardcoded private mesh hostname`);
    }
    for (const match of content.matchAll(PERSONAL_HOME_PATH_RE)) {
      const user = match[1].toLowerCase();
      if (!GENERIC_HOME_USERS.has(user)) {
        findings.push(`${rel}: contains hardcoded operator home path (/Users|home/${match[1]}/)`);
        break;
      }
    }
  }

  return { ok: findings.length === 0, scanned, findings };
}

export async function auditVisibilityCheckout({
  pathArg,
  pluginId,
  cwd = process.cwd(),
  pluginsDir,
  installedPlugins,
  registeredBrains,
  bundledIds,
  verifyRemote = true,
  cachedToken,
  gitRunner = defaultGitRunner,
  probe = defaultTotalRecallJson,
  fetchImpl = globalThis.fetch,
  githubLookup,
} = {}) {
  const needsInventory = pathArg === undefined && pluginId !== undefined;
  const inv = needsInventory
    ? fastInventories({ installedPlugins, registeredBrains, probe })
    : { installed: installedPlugins, brains: registeredBrains };

  const checkout = resolvePluginCheckout({
    pathArg,
    pluginId,
    cwd,
    pluginsDir,
    installedPlugins: inv.installed,
    registeredBrains: inv.brains,
  });

  const issues = [];
  const manifestPath = path.join(checkout, "plugin.json");
  let manifest = null;
  if (!safeStat(manifestPath)?.isFile()) {
    issues.push("plugin.json is missing");
  } else {
    try {
      manifest = readJson(manifestPath);
    } catch (error) {
      issues.push(`plugin.json is invalid JSON: ${error.message}`);
    }
  }

  const pkgPath = path.join(checkout, "package.json");
  let pkg = null;
  if (!safeStat(pkgPath)?.isFile()) {
    issues.push("package.json is missing");
  } else {
    try {
      pkg = readJson(pkgPath);
    } catch (error) {
      issues.push(`package.json is invalid JSON: ${error.message}`);
    }
  }

  const policy = classifyVisibilityPolicy(manifest, {
    bundledIds: bundledIds ? new Set(bundledIds) : undefined,
  });

  const license = typeof manifest?.license === "string" ? manifest.license.trim() : null;
  if (policy.tierPolicy === "closed") {
    if (license !== "UNLICENSED") {
      issues.push(`closed/commercial plugin must declare manifest.license="UNLICENSED" (found ${JSON.stringify(license)})`);
    }
    if (manifest?.distribution?.license === "open" || manifest?.distribution?.tier === "core") {
      issues.push("closed/commercial plugin cannot declare distribution.license=\"open\" or distribution.tier=\"core\"");
    }
    if (pkg && pkg.private !== true) {
      issues.push("closed/commercial plugin must declare package.json \"private\": true");
    }
  } else {
    if (!license || !APPROVED_OPEN_LICENSES.has(license)) {
      issues.push(`${policy.tierPolicy} plugin must declare an approved open license (${[...APPROVED_OPEN_LICENSES].join(", ")}); found ${JSON.stringify(license)}`);
    }
  }

  const remoteRes = gitRunner(checkout, ["remote", "get-url", "origin"]);
  const rawOrigin = remoteRes.ok ? remoteRes.stdout.trim() : "";
  const slugInfo = rawOrigin ? parseGithubRepoSlug(rawOrigin) : null;
  if (!rawOrigin) {
    issues.push("git remote 'origin' is not configured");
  } else if (!slugInfo) {
    issues.push("git remote 'origin' is not a canonical github.com/<owner>/<repo> URL");
  }

  let remote = null;
  if (verifyRemote && slugInfo) {
    const lookup = githubLookup ?? ((target) => fetchGithubRepoMetadata({
      ...target,
      token: cachedToken,
      probe,
      fetchImpl,
    }));
    remote = await lookup(slugInfo);
    if (!remote?.ok || !remote.found) {
      issues.push(remote?.error || `unable to verify GitHub repository ${slugInfo.slug}`);
    } else {
      if (remote.archived || remote.disabled) {
        issues.push(`GitHub repository ${slugInfo.slug} is archived or disabled`);
      }
      if (policy.expectedVisibility && remote.visibility !== policy.expectedVisibility) {
        issues.push(
          `${policy.tierPolicy} plugin requires GitHub visibility "${policy.expectedVisibility}", but ${slugInfo.slug} is "${remote.visibility}"`
        );
      }
    }
  }

  const isPublicRepo = remote?.visibility === "public" || policy.expectedVisibility === "public";
  const operatorLeakScan = scanOperatorHardcoding(checkout, { gitRunner, isPublicRepo });
  if (!operatorLeakScan.ok) {
    for (const finding of operatorLeakScan.findings) {
      issues.push(`operator-hardcoding: ${finding}`);
    }
  }

  return {
    ok: issues.length === 0,
    pluginId: manifest?.id ?? pluginId ?? path.basename(checkout),
    checkout,
    tierPolicy: policy.tierPolicy,
    expectedVisibility: policy.expectedVisibility,
    reason: policy.reason,
    license,
    packagePrivate: pkg?.private === true,
    repository: slugInfo?.slug ?? null,
    actualVisibility: remote?.visibility ?? null,
    remoteVerified: Boolean(remote?.ok && remote?.found),
    operatorLeakScan,
    issues,
  };
}

export async function auditAllPluginVisibilities({
  pluginsDir = path.join(os.homedir(), ".agent", "skills", "total-recall", "plugins"),
  installedPlugins,
  registeredBrains,
  bundledIds,
  verifyRemote = true,
  concurrency = 8,
  gitRunner = defaultGitRunner,
  probe = defaultTotalRecallJson,
  fetchImpl = globalThis.fetch,
  githubLookup,
} = {}) {
  const { installed, brains } = fastInventories({ installedPlugins, registeredBrains, probe });

  if (!Array.isArray(installed)) {
    throw new Error("Unable to read installed plugin inventory (total-recall plugin list --json failed)");
  }

  const cachedToken = verifyRemote && !githubLookup ? readGithubToken(probe) : undefined;
  const sorted = [...installed]
    .filter((entry) => typeof entry?.id === "string" && entry.id.trim())
    .sort((a, b) => a.id.localeCompare(b.id));

  const results = new Array(sorted.length);
  let cursor = 0;
  const workerCount = Math.max(1, Math.min(concurrency, sorted.length || 1));

  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (cursor < sorted.length) {
      const idx = cursor++;
      const id = sorted[idx].id;
      try {
        results[idx] = await auditVisibilityCheckout({
          pluginId: id,
          pluginsDir,
          installedPlugins: installed,
          registeredBrains: brains,
          bundledIds,
          verifyRemote,
          cachedToken,
          gitRunner,
          probe,
          fetchImpl,
          githubLookup,
        });
      } catch (error) {
        results[idx] = {
          ok: false,
          pluginId: id,
          checkout: null,
          tierPolicy: null,
          expectedVisibility: null,
          license: null,
          packagePrivate: false,
          repository: null,
          actualVisibility: null,
          remoteVerified: false,
          issues: [error?.message || String(error)],
        };
      }
    }
  }));

  const failed = results.filter((r) => !r.ok);
  return {
    ok: failed.length === 0,
    total: results.length,
    compliant: results.length - failed.length,
    failedCount: failed.length,
    results,
  };
}

function digestPlan(plan) {
  return createHash("sha256").update(JSON.stringify(plan)).digest("hex");
}

export async function setPluginVisibility({
  pluginId,
  pathArg,
  targetVisibility,
  applyRevision,
  cwd = process.cwd(),
  pluginsDir,
  installedPlugins,
  registeredBrains,
  bundledIds,
  gitRunner = defaultGitRunner,
  probe = defaultTotalRecallJson,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (targetVisibility !== "private" && targetVisibility !== "public") {
    throw new Error("--visibility must be either \"private\" or \"public\"");
  }
  if (applyRevision !== undefined && !/^[a-f0-9]{64}$/.test(applyRevision)) {
    throw new Error("--apply requires the 64-character SHA-256 preview revision");
  }

  const cachedToken = readGithubToken(probe);
  const current = await auditVisibilityCheckout({
    pluginId,
    pathArg,
    cwd,
    pluginsDir,
    installedPlugins,
    registeredBrains,
    bundledIds,
    verifyRemote: true,
    cachedToken,
    gitRunner,
    probe,
    fetchImpl,
  });

  if (targetVisibility === "public" && current.tierPolicy === "closed") {
    throw new Error(
      `Refusing to set closed/commercial plugin "${current.pluginId}" (${current.reason}) to public visibility`
    );
  }
  if (targetVisibility === "public") {
    const publicScan = scanOperatorHardcoding(current.checkout, { gitRunner, isPublicRepo: true });
    if (!publicScan.ok) {
      throw new Error(
        `Refusing to set "${current.pluginId}" to public visibility: ${publicScan.findings.join("; ")}`
      );
    }
  }
  if (!current.repository || !current.remoteVerified) {
    throw new Error(
      `Cannot change GitHub visibility for "${current.pluginId}": ${current.issues.join("; ") || "remote repository unverified"}`
    );
  }

  const [owner, repo] = current.repository.split("/");
  const plan = {
    pluginId: current.pluginId,
    checkout: current.checkout,
    repository: current.repository,
    tierPolicy: current.tierPolicy,
    currentVisibility: current.actualVisibility,
    targetVisibility,
    action: current.actualVisibility === targetVisibility ? "no-op" : `set-${targetVisibility}`,
  };
  const revision = digestPlan(plan);

  if (applyRevision === undefined) {
    return { ...plan, revision, applied: false };
  }
  if (applyRevision !== revision) {
    throw new Error("Visibility plan changed since preview; re-run without --apply to obtain current revision");
  }
  if (plan.action === "no-op") {
    return { ...plan, revision, applied: true };
  }

  if (!cachedToken) {
    throw new Error("GitHub credential (github_token) unavailable from Auth");
  }

  const patchRes = await fetchImpl(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${cachedToken}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": "Total-Recall-Plugin-Manager",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        private: targetVisibility === "private",
        visibility: targetVisibility,
      }),
    }
  );
  if (!patchRes.ok) {
    throw new Error(`GitHub PATCH visibility failed with HTTP ${patchRes.status}`);
  }

  const readback = await fetchGithubRepoMetadata({ owner, repo, token: cachedToken, probe, fetchImpl });
  if (!readback.ok || readback.visibility !== targetVisibility || readback.private !== (targetVisibility === "private")) {
    throw new Error(`GitHub visibility readback did not confirm "${targetVisibility}" for ${current.repository}`);
  }

  return {
    ...plan,
    actualVisibility: readback.visibility,
    revision,
    applied: true,
  };
}

export function formatVisibilityReport(report) {
  if (Array.isArray(report?.results)) {
    const lines = [
      `Plugin visibility audit: ${report.compliant}/${report.total} compliant${report.failedCount ? ` (${report.failedCount} failed)` : ""}`,
    ];
    for (const row of report.results) {
      const badge = row.ok ? "PASS" : "FAIL";
      const repoLabel = row.repository ? `${row.repository} [${row.actualVisibility ?? "unverified"}]` : "no-origin";
      const detail = row.issues?.length ? ` — ${row.issues.join("; ")}` : "";
      lines.push(`  [${badge}] ${row.pluginId} (tier=${row.tierPolicy ?? "unknown"}, license=${row.license ?? "none"}, ${repoLabel})${detail}`);
    }
    return lines;
  }
  const badge = report.ok ? "PASS" : "FAIL";
  const lines = [
    `Plugin visibility audit (${report.pluginId}): ${badge} — tier=${report.tierPolicy}, license=${report.license}, repo=${report.repository ?? "none"}, visibility=${report.actualVisibility ?? "unverified"}`,
  ];
  for (const issue of report.issues || []) {
    lines.push(`  - ${issue}`);
  }
  return lines;
}
