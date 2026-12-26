# Plugin Ecosystem Comparison, Gap Analysis & Open-Core Market-Leadership Strategy

> **Repository**: `tr-plugin-plugin-manager`
> **Baseline Version Audited**: `0.1.5` (Total Recall Core `3.52.43`, SSSS `0.18.0`)
> **Date**: 2026-12-25
> **Scope**: Comparative analysis against six leading developer and agent plugin ecosystems, empirical portfolio visibility and compliance audit across all 72 `tr-plugin-*` repositories, identification of missing and non-optimal capabilities, and the Open-Core 3-Tier Flywheel strategy.

---

## 1. Executive Summary

Total Recall already outperforms existing agent and developer plugin ecosystems on **architectural depth**: a single Total Recall plugin can simultaneously ship a typed agent/operator CLI (`cli.mjs`), portable SSSS memory schemas (`ssss_schemas`), compiled startup context (`compile.generator`), progressive agent skills (`skills/<id>/SKILL.md`), daemon-scheduled tasks (`tasks`), bespoke Shadow DOM interfaces (`ui.home` + `DESIGN.md`), Decision-composed SSSS UI chunks (`ui/chunks/*.md`), standalone host-free application bricks (`capability/index.mjs` + `BRICK.md`), and Stripe/Store monetization (`monetization`).

However, **four systemic gaps** currently hold Plugin Manager (`v0.1.5`) back from undisputed market leadership in ease of use, on-demand creation, app scaffolding, and discovery:

1. **Split-Brain Creation Standard ("Two Definitions of One Thing"):** Creation rules and checks are split across three separate owners — the global `plugin` skill (`scripts/record.mjs` + 8 prompt files), `tr-plugin-plugin-manager` (`lifecycle-audit.mjs` + `skills/plugin-manager/SKILL.md`), and Core (`src/cli/plugin/create.mjs`). Neither verifier runs the other's checks.
2. **One-Shape Bare Scaffolder instead of On-Demand Archetypes:** `plugin-manager create` produces a single minimal skeleton with hardcoded `MIT` licensing, empty `gate.tasks`, no `capability/` app-brick isolation, an incomplete `.gitignore` that leaves 14+ dirty harness surface files after `total-recall init`, and a dependency on an external `gh` CLI login even when Total Recall Auth + Git already hold verified GitHub credentials.
3. **Single-Brick Vendoring instead of Multi-Brick Application Scaffolding:** 19+ older plugins inline logic inside `argv` handlers and shell out to `total-recall`, breaking standalone app usage. Even for clean `capability/` plugins, there is no multi-brick app composer (`scaffold-app`) or Day-2 brick drift/upgrade command.
4. **Fragmented Discovery & Missing Tier/Visibility Guardrails:** `plugin-manager search` excludes the Store unless `--store` is passed and uses word-prefix regex instead of semantic intent search across `gate.tasks`, `skills`, and `ui/chunks`. Meanwhile, `audit-lifecycle` lacks a tier/visibility gate (`audit-visibility`) to enforce that private commercial money-makers (`UNLICENSED` / `closed` / `paid`) never become public or MIT-licensed, while free bundled and open-source plugins maximize collaborative reuse.

---

## 2. Live Portfolio & GitHub Visibility Audit (72 `tr-plugin-*` Repositories)

Audited on `2026-12-25` via `total-recall plugin list --json`, `total-recall plugin available`, and `total-recall github-private-repo inspect gregiteen/<repo>` across every `tr-plugin-*` directory in `~/github` plus `total-recall`, `ssss`, and `total-recall-store`.

### 2.1 Commercial "Money-Maker" Repository Protection Status

**Zero commercial repositories are public.** Every revenue-generating and managed-service plugin repository is confirmed **`private`** on GitHub:

| Plugin ID | Product Name | Manifest License | GitHub Repository | Verified Visibility | Local Install State |
| --- | --- | --- | --- | --- | --- |
| `domains` | Domains & Mail | `UNLICENSED` | `gregiteen/tr-plugin-domains` | **`private`** | `link` (healthy) |
| `phone` | Phone & Text | `UNLICENSED` | `gregiteen/tr-plugin-phone` | **`private`** | **`local` copy (drift risk — re-link required)** |
| `text` | Text & Messaging (SMS/10DLC) | `UNLICENSED` | `gregiteen/tr-plugin-text` | **`private`** | **`local` copy (drift risk — re-link required)** |
| `phone-companion` | Phone Companion | `MIT` (internal) | `gregiteen/tr-plugin-phone-companion` | **`private`** | `link` (healthy) |
| `shopping` | Shopping (Agentic Mall) | `MIT` (internal) | `gregiteen/tr-plugin-shopping` | **`private`** | `link` (healthy) |
| `payments` | Payments | `MIT` (internal) | `gregiteen/tr-plugin-payments` | **`private`** | `link` (healthy) |
| `stripe` | Stripe | `MIT` (internal) | `gregiteen/tr-plugin-stripe` | **`private`** | `link` (healthy) |
| `tickets` | Tickets | `MIT` (internal) | `gregiteen/tr-plugin-tickets` | **`private`** | **`local` copy (`modified` on disk — reconcile & re-link)** |
| `accounting` | Accounting | `MIT` (internal) | `gregiteen/tr-plugin-accounting` | **`private`** | `link` (healthy) |
| `signing` | Signing | `MIT` (internal) | `gregiteen/tr-plugin-signing` | **`private`** | `link` (healthy) |
| `gro-crm` | Gro CRM | `MIT` (internal) | `gregiteen/tr-plugin-gro-crm` | **`private`** | `link` (healthy) |
| `marketing` | Marketing | `MIT` (internal) | `gregiteen/tr-plugin-marketing` | **`private`** | `link` (healthy) |
| *(Store service)* | Total Recall Store | Private service | `gregiteen/total-recall-store` | **`private`** | Service repo |

> [!WARNING]
> Because Core `create.mjs` hardcodes `"license": "MIT"` and writes an `MIT` `LICENSE` file for every scaffolded plugin, commercial private repositories such as `shopping`, `payments`, `stripe`, `tickets`, `accounting`, `signing`, `gro-crm`, and `marketing` still carry `"license": "MIT"` inside their private repos unless manually changed to `"UNLICENSED"` (as was done for `domains`, `phone`, and `text`). Adding `--tier commercial` (defaulting to `UNLICENSED` + `distribution.license: "closed"` + private GitHub enforcement) closes this gap permanently.

### 2.2 Full 72-Plugin Visibility Breakdown

- **18 Public Bundled Open-Source Core Plugins (`DEFAULT_PLUGIN_IDS`):** `auth`, `automations`, `code-quality`, `composable-cli`, `creative-search`, `decision`, `embeddings`, `git`, `mesh`, `meta-harness`, `openwiki`, `operator-alerts`, `plugin-manager`, `project-manager`, `security`, `ssss`, `storage`, `wifi` (plus public platform repos `total-recall` and `ssss`).
- **1 Bundled Core Plugin Currently Private:** `tr-plugin-skill-manager` is listed in `DEFAULT_PLUGIN_IDS` (`v1.2.16`, `MIT`), while its GitHub repository is currently `private`.
- **50 Private Non-Bundled / Commercial / Harness Plugins:** All 50 exist on GitHub with `visibility: "private"`.
- **4 Unprovisioned Local Checkouts (`HTTP 404` on GitHub):** `tr-plugin-apify`, `tr-plugin-chatgpt-sync`, `tr-plugin-publisher`, and `tr-plugin-x` (manifest `id` is `"x-api"`, while checkout directory is `tr-plugin-x` — currently blocked by `resume-private`'s strict `tr-plugin-<id>` folder-name check).
- **4 Unlinked Local Install Copies in `~/.agent/skills/total-recall/plugins/`:** `phone`, `text`, `okf` (`modified`), and `tickets` (`modified`) are installed as `local` directory copies rather than `--link` symlinks to `~/github/tr-plugin-*`.

---

## 3. Online Ecosystem Benchmark & 12-Dimension Comparison Matrix

We benchmarked Total Recall Plugin Manager against current (2025–2026) architectural analyses of six leading plugin and extension platforms:

1. **Claude Code Plugins + Agent Plugins Standard / MCP Registry (2026):** Standardized `.claude-plugin/plugin.json` + `skills/` + `agents/` + `hooks/` + `.mcp.json` + `.lsp.json` + federated `/plugin marketplace add <owner/repo>`. Strongest agent-harness portability and progressive `SKILL.md` context loading; weak on bespoke persistent GUI workspaces, standalone app-brick extraction, and built-in monetization.
2. **Raycast Extensions (`@raycast/api`):** Gold-standard developer velocity (`npx create-raycast-extension` wizard, `npm run dev` instant hot-reload, zero-CSS native primitives `<List>`, `<Form>`, `<Detail>`, `<ActionPanel>`, automated GitHub PR Store review). Trade-off: locked into rigid React list/form templates — cannot express bespoke domain workbenches (phone switchboard, DNS/mail console, accounting ledger) or export capabilities into external web applications.
3. **VS Code Extensions (`yo code` + Extension Host):** Gold-standard process isolation (JSON-RPC Extension Host prevents UI freezes), exhaustive typed APIs, `F5` Extension Development Host, and massive central Marketplace. Trade-off: heavy boilerplate, restrictive marketplace licensing for forks, no standalone app-brick extraction, and high cognitive overhead for lightweight capabilities.
4. **Obsidian Community Plugins:** Frictionless local-first vault/DOM access, tiny bundle footprint, GitHub-backed open registry + instant local folder sideloading. Trade-off: zero sandboxing, manual `git clone` scaffolding, and no native monetization or typed headless CLI/agent contract.
5. **Backstage IDP (`Scaffolder` + `v1beta3` Software Templates + Dynamic Plugins):** Enterprise leader in **"Golden Path" multi-step app scaffolding** (`fetch:template` → `publish:github` → `catalog:register` via JSON-Schema parameter forms). Trade-off: historical build-time coupling and weak Day-2 brick synchronization after Day-1 repo generation.
6. **Dify v1.0 Plugin Architecture:** Decoupled microservice/external-runtime plugin packages separating Models, Tools, Agent Strategies, and Endpoints for multi-tenant cloud isolation. Trade-off: heavy container/runtime setup friction for local authoring and minimal bespoke UI ownership.

### 3.1 Comprehensive Comparison Matrix

| Dimension | Claude Code + MCP (2026) | Raycast Extensions | VS Code Extensions | Obsidian Plugins | Backstage IDP | Dify v1.0 Plugins | Total Recall **Today (`v0.1.5`)** | Total Recall **Target (`v1.0` Plan)** |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **1. On-Demand Creation Speed** | Fast (`plugin.json` + `SKILL.md` + `.mcp.json`) | **Best-in-class today** (`create-raycast-extension` wizard) | Fast (`yo code` Yeoman CLI) | Manual (`git clone` sample repo) | Fast via YAML Golden Path templates | Moderate (runtime SDK + packaging) | Good (`plugin-manager create`), 1 bare shape & `gh` CLI snag | **Market Leader:** 1-command + NL/JSON `PluginSpec v1` across 6 archetypes (`<30s` ready) |
| **2. Multi-Surface Capability Envelope** | CLI/bin + Skills + Subagents + Hooks + MCP + LSP | UI Views + Background Menu-bar + AI Tools | Editor + Webview + LSP + MCP + Tasks | Note Views + Commands + Vault Events | Frontend Route + Backend Router + Scaffolder Actions | Tool + Model + Agent Strategy + Webhook Endpoint | **9 Surfaces:** CLI, SSSS Memory, Context, Skills, Tasks, Runtime, Bespoke Home, SSSS Chunks, Brick | **10 Surfaces:** All 9 + native MCP/Skill/OpenAPI bidirectional bridge & Visibility Tier |
| **3. UI Expressiveness vs. Velocity** | Terminal TUI + MCP App cards | Ultra-fast, **rigid templates** (no bespoke layout) | Flexible Webviews, high boilerplate | Full DOM freedom, unstyled by default | React cards, heavy enterprise wiring | Form-driven config UIs | **Bespoke `DESIGN.md` + Shadow DOM + Decision SSSS Chunks**, no live preview CLI | **Bespoke + Fast:** `DESIGN.md` token kit + `plugin-manager dev` 3-viewport hot-reload preview |
| **4. Scaffolding New Standalone Apps** | None (harness-bound) | None (Raycast-bound) | None (IDE-bound) | None (Obsidian-bound) | **Strong Day-1** app repo templates; weak Day-2 sync | App DSL export only (requires Dify engine) | Single-brick `vendor` (`capability/` + `BRICK.md`), uneven adoption | **Market Leader:** `scaffold-app` multi-brick composer (Next.js/React/Flask/SSSS) + Day-2 `bricks upgrade` |
| **5. Agent-Native Ergonomics** | **High** (progressive `SKILL.md` + MCP JSON-RPC) | Medium (AI Extension tools) | Medium-High (Chat participants + MCP) | Low (human GUI first) | Low (human portal first) | High (LLM workflow nodes) | **High:** typed `--json` CLI, `effect` tags, `gate.tasks`, progressive `SKILL.md`, `Decision` UI | **Market Leader:** deterministic CLI + semantic `library` + zero-leak `Auth` stdin + auto-evals |
| **6. Discovery & Finding Plugins** | Federated `/plugin marketplace add` + MCP registries | Central Store + instant keyword search | Massive central Marketplace | Central GitHub JSON directory | Internal Software Catalog | Central Dify Marketplace | Split: `search` = bundled + mesh regex; `--store` separate; static Store profiles | **Unified Semantic Discovery:** 1 search across Bundled, Free OSS, Paid Store, Mesh & MCP/Skills |
| **7. Collaborative Bundled + Free OSS Ecosystem** | Official + community GitHub marketplaces | Open-source monorepo (`raycast/extensions`) | Open VSIX / GitHub repos | Community PR registry | Open CNCF plugin ecosystem | Open + partner plugins | **19 Bundled Core plugins** (`reuse.commands` + Composable CLI), OSS vs private implicit | **Explicit 3-Tier Flywheel:** Bundled Core + Free OSS Community + Private Commercial Money-Makers |
| **8. Monetization & IP Protection** | None native (external SaaS keys) | Raycast Pro platform sub, no per-plugin paid store | None native in Marketplace (3P licensing) | None native (sponsor links / external keys) | Enterprise internal only | SaaS / enterprise hosting | **Built-in Store + Stripe + `monetize` + signed bundles**, no visibility/license CI gate | **Bank-Grade Commercial Tier:** `audit-visibility` blocks public/MIT leaks + server-enforced Stripe/Auth entitlements |
| **9. Secret & Credential Safety** | Env vars / OS keychain / OAuth 2.1 (MCP) | Raycast Preferences (`password` fields) | VS Code `SecretStorage` | Plain `data.json` (frequent leaks) | Backstage backend config / Vault | Dify encrypted credential store | **Strict Single Owner (`total-recall auth secret` over stdin)**; UI never touches keys | **Strict Single Owner + Automated Static/Runtime Secret-Leak Gate in `audit-lifecycle`** |
| **10. Dependency & Disk Efficiency** | Per-MCP npx/uv venvs (high duplication) | Shared host React runtime (tiny bundles) | Bundled VSIX (webpack/esbuild) | Single bundled `main.js` | Monolithic node_modules or dynamic federation | Container/venv per plugin | **Provenance-verified shared `pnpm` global virtual store** (`dependency-migrate`) | **Zero-Copy Default at `create` & `install`** across internal + external volumes |
| **11. Automated Quality & Anti-Fabrication Gates** | Schema lint + security scan | ESLint + Store CI + human PR review | `vsce` packaging checks | Submission bot + manual review | TechInsights / scorecards | Package signature + runtime check | Strong (`audit-lifecycle` + Cloudroom receipts + `record.mjs`), **split across 2 tools** | **Unified Single Conformance Engine:** manifest + SSSS + anti-fabrication + 3-width UI + visibility + receipt |
| **12. Cross-Device Fleet Sync** | Dotfiles / settings sync | Raycast Cloud Sync | Settings Sync | Obsidian Sync / Git | Server-hosted | Server-hosted | **Peer-to-peer Headscale Mesh sharing (`peer:<node>/<id>`) + hash-pinned HTTPS links** | **1-Click Fleet Rollout + Per-Repo `plugin_record` Overlay + Signed Store Auto-Updates** |

---

## 4. Detailed Diagnosis: What Is Missing & What Is Non-Optimal Today

### 4.1 Non-Optimal Behaviors in `v0.1.5`

1. **Fragmented Verification (`audit-lifecycle` vs `plugin` Skill `record.mjs`):**
   - `tr-plugin-plugin-manager/lifecycle-audit.mjs` checks `package.json` pins, `manifest.skills`, registered brain + `ssss status`, Code Quality gate existence, 5-doc Project Manager presence, `ui.home` file existence, `git remote`, and `git status`.
   - `.agents/skills/plugin/scripts/record.mjs` checks **SSSS page-block operation coverage** (`ui/chunks/*.md` covering every CLI subcommand), **anti-fabrication / reassuring defaults**, **password-input credential leaks**, **`reuse.commands` resolution**, and **`capability/` zero-Total-Recall standalone importability**.
   - Proof: `tr-plugin-plugin-manager` itself omits `audit-lifecycle` and `resume-private` from `ui/chunks/*.md` and leaves `reuse.commands: []` in `plugin.json`.
2. **`create` Requires `gh` CLI Login While `resume-private` Uses Auth-Backed `git provision-private`:**
   - In `cli.mjs`, `createManagedPlugin` shells out to `gh api user` and aborts creation when `gh` has no separate session — even when `total-recall auth` and `total-recall git provision-private` are fully authenticated.
3. **Scaffold `.gitignore` Misses Compiled Multi-Harness Surfaces:**
   - `create.mjs` writes `.gitignore` with only `INSTRUCTIONS.md` and `AGENTS.md`, omitting `.agents/`, `.aider*`, `.claude/`, `.cline*`, `.cursor*`, `.devin/`, `.goosehints`, `.grok/`, `.hermes/`, `.muse/`, and `CLAUDE.md`. Running `total-recall init` immediately leaves 14+ untracked files that fail `audit-lifecycle`'s `gitStatus` check.
4. **Hardcoded `MIT` License in `create.mjs`:**
   - Every created plugin receives `"license": "MIT"`, an `MIT` `LICENSE` file, and `assert.equal(manifest.license, 'MIT')` in `test/manifest.test.mjs` — even for closed commercial plugins (`UNLICENSED`).
5. **Directory-Name Rigidity in `resume-private`:**
   - `repository-init.mjs` enforces `report.checkout.endsWith('/tr-plugin-' + pluginId)`, blocking checkouts like `tr-plugin-x` (`manifest.id: "x-api"`).
6. **Plugin Manager's Own `ui/home.js` Is an Early Raw-JSON Console:**
   - `ui/home.js` renders raw `JSON.stringify` `<pre>` dumps across 3 tabs and lacks interactive workflows for `create`, `audit-lifecycle`, Store search (`--store`), Tier/Visibility inspection, `local`-vs-`link` drift repair, `vendor`/`scaffold-app`, and `publish`/`monetize`/`license`.

### 4.2 Missing Capabilities Required for Market Leadership

1. **Standard On-Demand Plugin Format (`PluginSpec v1`) & 6 Creation Archetypes:**
   - Explicit `--tier core|open|commercial|personal` + `--archetype capability-app|service-connector|commercial-managed|bundled-core|brick-only|import-bridge` (plus `--spec <spec.json>`) so humans and agents create any compliant plugin on demand in one shot.
2. **Automated Commercial IP & Visibility Gate (`audit-visibility`):**
   - Fail-closed policy check ensuring any plugin with `license: "UNLICENSED"`, `distribution.license: "closed"`, or `monetization.model !== "free"` has a verified `private` GitHub repository, `package.json` `"private": true`, and zero public remotes, while `core` and `open` tiers enforce open OSI licenses and collaborative reuse contracts.
3. **Multi-Brick Application Scaffolder (`plugin-manager scaffold-app`) & Day-2 Brick Lifecycle:**
   - Compose multiple standalone `capability/` bricks (`domains`, `phone`, `text`, `stripe`, `auth`) into a new Next.js, React, Flask, or SSSS application in one command, backed by Day-2 `bricks status | diff | upgrade`.
4. **Hot-Reload Dev & 3-Viewport Preview Harness (`plugin-manager dev`):**
   - Watch `plugin.json`, `DESIGN.md`, `ui/home.js`, and `ui/chunks/*.md`; render live `1440px` / `768px` / `390px` dark-surface viewports; toggle state fixtures (`ready`, `empty`, `secret-missing`, `provider-error`, `stale`); and check overflow/focus/contrast automatically.
5. **Unified 4-Channel Semantic Discovery (`plugin-manager search` & Manifest-Driven Store):**
   - Query **Bundled Core + Free Open-Source Community + Commercial Store + Mesh Peers + Importable MCP/Skills** in one semantic intent search matching `gate.tasks`, `skills`, `cli.subcommands`, `capability.exports`, and `ui/chunks`, while replacing static `ownerProfiles` in `total-recall-store` with manifest-driven catalog cards.

---

## 5. The 3-Tier Open-Core Collaborative & Commercial Flywheel

```mermaid
flowchart TD
    subgraph T1["Tier 1: Bundled Core (19 Free Public MIT Plugins)"]
        B1["auth · ssss · git · mesh · openwiki"]
        B2["composable-cli · decision · embeddings · creative-search"]
        B3["project-manager · plugin-manager · skill-manager · code-quality"]
        B4["meta-harness · automations · operator-alerts · security · storage · wifi"]
    end

    subgraph T2["Tier 2: Free Open-Source & Community Plugins (Public Git / Mesh / Free Store)"]
        O1["17+ Coding Harness Plugins (agy, claude, codex, cursor, dsh, hermes…)"]
        O2["Community Bricks, Research Connectors & Imported MCP / Skill Packs"]
    end

    subgraph T3["Tier 3: Private Commercial Money-Makers (Strictly Private Git + Signed Store + Managed APIs)"]
        C1["Domains & Mail (tr-plugin-domains)"]
        C2["Phone & Voice (tr-plugin-phone + phone-companion)"]
        C3["Text & 10DLC SMS/MMS (tr-plugin-text)"]
        C4["Agentic Shopping / Mall (tr-plugin-shopping)"]
        C5["Payments · Stripe · Tickets · Accounting · Signing · Gro CRM · Marketing"]
    end

    T1 -->|"Shared Auth, SSSS Event Chains, Composable CLI & Decision UI"| T2
    T1 -->|"Zero-Friction Host Runtime, Identity, Billing & Alerts"| T3
    T2 -->|"Massive Adoption, Free Bricks & Network Effects"| T3
    T3 -->|"High-Margin Managed Telecom, DNS/Mail, Commerce & SaaS Revenue"| T1
```

1. **Collaborative Multiplication in Tier 1 & Tier 2 (Free & Open-Source):**
   - Total Recall's 19 bundled plugins collaborate natively through declared `reuse.commands`, shared `SSSS` event chains, `Composable CLI` pipelines, and `Decision`-composed cross-plugin dashboard pages. Every free open-source community plugin inherits encrypted `Auth` secrets, `Mesh` cross-device execution, `Automations` scheduling, `OpenWiki` graph indexing, and `Code Quality` Cloudroom verification out of the box.
2. **Defensible Commercial Moat in Tier 3 (Private Money-Makers):**
   - Revenue-generating plugins (`domains` + mail, `phone`, `text`/SMS, `shopping`, `payments`/`stripe`, `tickets`, `accounting`, `signing`, `gro-crm`, `marketing`) stay in **strictly private GitHub repositories** (`UNLICENSED`, `distribution.license: "closed"`), distributed only as **SHA-256-signed Store bundles** and backed by **server-enforced carrier, registrar, and Stripe Connect entitlements**.
