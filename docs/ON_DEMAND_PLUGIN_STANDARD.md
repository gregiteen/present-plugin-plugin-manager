# Total Recall On-Demand Plugin Standard (`PluginSpec v1`) & Creation Guidelines

> **Owner**: `tr-plugin-plugin-manager`
> **Purpose**: The single canonical format, directory contract, archetype selector, and step-by-step creation handbook for humans and AI agents creating any Total Recall plugin or standalone application brick on demand.
> **Rule**: One definition, referenced everywhere. Every plugin adds **one coherent capability**, declares every surface it uses, routes credentials exclusively through `total-recall auth secret`, ships real non-fabricated operational UI, and passes unified conformance before release.

---

## 1. Before You Create: The 5 Mandatory Design Questions

Answer these five questions before running `plugin-manager create` (or supplying a `PluginSpec v1` brief):

1. **Single Capability:** What capability does this add in **one concrete sentence**? *(If the sentence needs "and" to join unrelated domains, split it into two plugins.)*
2. **Ecosystem Reuse First:** Which installed owners already handle adjacent work? Run:
   ```bash
   total-recall plugin-manager library --json
   total-recall plugin-manager available --json
   ```
   Never rebuild credentials (`auth`), state/event validation (`ssss`), remote SSH (`mesh`), cron scheduling (`automations`), project tracking (`project-manager`), payments (`stripe`/`payments`), alerts (`operator-alerts`), or web metasearch (`creative-search`). Record exact reused commands in `manifest.reuse.commands`.
3. **Distribution & Visibility Tier:** Which of the **3 Tiers** owns this plugin?
   - **Tier 1 (`core` — Bundled Free Open-Source):** `MIT`, public GitHub repo, ships with Total Recall Core.
   - **Tier 2 (`open` — Free Open-Source Community / Harness):** `MIT` or `Apache-2.0`, public or mesh-shared repo, free in Store.
   - **Tier 3 (`commercial` — Private Money-Maker / Managed Service):** `UNLICENSED`, `distribution.license: "closed"`, **strictly private GitHub repo**, monetized via Store license or server-enforced Stripe/carrier entitlement (`domains`, `phone`, `text`, `shopping`, `payments`, `tickets`, `accounting`, `gro-crm`).
4. **Standalone Application Portability (`capability/` Brick):** Could an external Next.js, React, Flask, or SSSS application want this domain capability without Total Recall installed?
   - If **yes** (default for domain/service capabilities): put 100% of pure domain/API logic in `capability/index.mjs` + `BRICK.md` with zero Total Recall imports, and keep `cli.mjs` as a thin adapter.
5. **Zero-Click Operator Hierarchy:** What live status, primary workflow, and next action must an operator see immediately upon opening the plugin's native Home (`ui.home`)?

---

## 2. Choosing the Right On-Demand Archetype

Select one of **six standard archetypes** based on the capability's required surfaces:

| Archetype ID | When to Use | Default Tier & Visibility | Generated / Required Surfaces | Example Plugins |
| --- | --- | --- | --- | --- |
| `capability-app` | Full user-facing workbench + reusable app brick | `open` or `commercial` (Private Git default) | `capability/index.mjs`, `BRICK.md`, `cli.mjs`, `DESIGN.md`, `ui/home.js`, `ui/chunks/*.md`, `skills/<id>/SKILL.md`, `5-doc PM set` | `shopping`, `maps`, `translator` |
| `service-connector` | Wrapper around an external API/SaaS with Auth key(s) & provider branding | `open` or `commercial` (Private Git default) | `secrets[]`, stdin `token` verification, `branding.provider`, `capability/` client with injected `fetchImpl`, `ui/home.js` connection readiness | `x-api`, `apify`, `google-accounts` |
| `commercial-managed` | Revenue-generating managed telecom, DNS/mail, commerce, or SaaS product | **`commercial` (`UNLICENSED`, Strictly Private Git, `closed`)** | Server-verified entitlement (`stripe` / Store license), `capability/` client helpers, `terminal_only` / `sensitive_output` guards, full interactive workbench Home | `domains`, `phone`, `text`, `tickets`, `accounting`, `gro-crm` |
| `bundled-core` | Foundational platform infrastructure shipped with Total Recall | **`core` (`MIT`, Public Git after review)** | `gate.tasks`, `gate.owned_commands`, `startup_check` (when actionable), `cli.mjs`, `skills/<id>/SKILL.md`, `DESIGN.md`, `ui/home.js`, `ui/chunks/*.md` | `auth`, `git`, `mesh`, `openwiki`, `plugin-manager`, `project-manager` |
| `brick-only` | Pure portable code library for vendoring into apps (`brick: true`, no dashboard Home) | `open` or `commercial` | `capability/index.mjs`, `BRICK.md`, `cli.mjs` (`status` + headless ops), offline zero-process test suite | Headless parsers, crypto/protocol validators |
| `import-bridge` | Wrap or promote an existing MCP server (`mcp.json`), `SKILL.md`, Claude/Cursor plugin, or OpenAPI spec | `open` or `personal` (Private Git default) | Passive SSSS import (`plugin import`), typed `cli.mjs` adapter, `manifest.skills`, optional bespoke `ui/home.js` | External MCP servers & third-party skill packs |

---

## 3. Canonical Repository Layout (`tr-plugin-<id>`)

Every plugin lives in its own repository at `$TR_REPOSITORIES_ROOT/tr-plugin-<id>` (e.g., `~/github/tr-plugin-<id>`) and is linked **once** into the global shared plugin directory (`~/.agent/skills/total-recall/plugins/<id>`). Never copy plugins per repository.

```text
tr-plugin-<id>/
├── plugin.json                     # Canonical manifest: surfaces, effects, auth, reuse, branding, distribution
├── package.json                    # "name": "tr-plugin-<id>", "private": true, current @gregiteen/ssss-cli & total-recall-brain
├── pnpm-workspace.yaml             # Shared global virtual store layout (isolated + auto import)
├── .gitignore                      # Ignores node_modules, .agent/skills/total-recall, AND all compiled IDE harness surfaces
├── LICENSE                         # MIT/Apache-2.0 for open/core tiers; proprietary notice for UNLICENSED commercial tier
├── README.md                       # Truthful quick start, real commands, "## Using this from an agent", outstanding limits
├── DESIGN.md                       # YAML design tokens (palette, typography, named components) + workflow hierarchy notes
├── BRICK.md                        # (When capability/ present) Copy-paste standalone app import guide (zero Total Recall refs)
├── capability/                     # (When portable to external apps) Host-free, pure ESM capability payload
│   └── index.mjs                   # Explicit params, injected fetchImpl, returns data, throws errors, zero argv/env/TR calls
├── cli.mjs                         # Thin Total Recall CLI entry: answers --help pure, resolves Auth secrets, calls capability/, emits --json
├── skills/
│   └── <id>/
│       └── SKILL.md                # Progressive agent instructions declared in manifest.skills[]
├── ui/                             # (Required for all non-brick plugins)
│   ├── logo.svg                    # Real vector mark (or provider mark for 3P wrappers — never an emoji)
│   ├── home.js                     # Bespoke interactive Shadow DOM CustomElement matching ui.home
│   └── chunks/                     # Validated SSSS UI blocks (type: ui-chunk:chunk) covering 100% of cli.subcommands
│       └── <workflow>.md
├── docs/
│   └── projects/
│       └── in-progress/
│           └── <PROJECT>/          # Per-repo 5-doc Project Manager suite (AUDIT, PRD, ARCHITECTURE, DEVELOPMENT_PLAN, PROJECT_TRACKER)
└── test/
    ├── manifest.test.mjs           # Schema, referenced files, --help purity, subcommand effects & --json contract
    ├── capability.test.mjs         # (When capability/ present) Runs with TOTAL_RECALL_BIN unset & PATH=/nonexistent
    └── <workflow>.test.mjs         # Unit + failure-path + secret-isolation tests
```

### Mandatory `.gitignore` Baseline

Every plugin `.gitignore` **must** exclude all compiled multi-harness instruction surfaces so `total-recall init` and `compile` never leave dirty untracked files that fail `audit-lifecycle`:

```gitignore
node_modules/
.env*
.agent/skills/total-recall/
.agents/
.aider*
.claude/
.cline/
.clinerules/
.cursor/
.cursorrules
.devin/
.dsh/
.goosehints
.grok/
.hermes/
.muse/
.openhands/
.ssss-locks/
AGENTS.md
CLAUDE.md
INSTRUCTIONS.md
.clauderules
dist/
reports/
.DS_Store
```

---

## 4. The 10 Non-Negotiable Plugin Invariants

Every created plugin is checked against all 10 invariants before publication:

1. **Everything Is Declared (`plugin.json`):** Every CLI command, argument, effect, secret key, config field, skill, scheduled task, runtime router, reused owner command (`reuse.commands` + `reuse.owned`), brick dependency (`requires`), and distribution tier (`distribution` + `monetization`) is declared in `plugin.json`.
2. **Every Operation Declares Its Effect & Emits `--json`:**
   - Valid effects: `"read"`, `"write"`, `"destructive"`, `"send"`.
   - Every subcommand supports `--json` with deterministic structured output, writes real errors to `stderr`, and exits non-zero on failure.
   - `--help` and `-h` answer immediately from metadata **without resolving credentials, touching network providers, or mutating state**.
3. **Single Credential Path (`total-recall auth secret` over `stdin`):**
   - Declare required keys in `manifest.secrets[]` (UPPER_SNAKE_CASE).
   - Never read `process.env.MY_API_KEY`, never accept `--api-key <val>` in `argv`, never build `<input type="password">` in `ui/home.js`, and never create a second secret file.
   - The Home displays only `present` or `missing` and guides setup via `total-recall auth secret set <KEY> --stdin` (or `total-recall <id> token set --stdin` with live endpoint verification before saving).
4. **Zero Fabrication & Zero Reassuring Defaults:**
   - Every metric, badge, or row in `ui/home.js` and `cli.mjs` comes from an actual operation call.
   - Never seed fallback telemetry (`usedPercent: 99.1`, `42ms`, `cs_live_...`) and never fall back unknown state to `"Up to date"`, `"Synced"`, `"Healthy"`, or `0`. Render unknown state as `—` with the exact reason and timestamp of last attempt.
5. **Bespoke Interactive Native Home + 100% SSSS Block Coverage:**
   - The native Home (`ui.home` + root `DESIGN.md`) is the **primary operator product**, designed around the plugin's top workflows rather than a generic CLI command table.
   - Ship validated `ui/chunks/*.md` (`type: ui-chunk:chunk`, `surfaces: [page, ...]`) binding `operations` and `operation:/json/pointer` `data` fields across all declared CLI subcommands so `total-recall decision compose` can assemble contextual pages.
   - Verify rendered layout at **desktop (`1440px`), tablet (`768px`), and mobile (`390px`)** on the host's dark tokens (`>=44px` touch targets, keyboard focus, text-paired severity colors, zero horizontal overflow).
6. **Two-Artifact Separation for App Scaffolding (`capability/` vs `cli.mjs` + `ui/`):**
   - When a plugin declares `capability`, `capability/index.mjs` takes explicit parameters and an injectable `fetchImpl`, contains zero `example.com` or author defaults, never spawns a child process or calls `total-recall`, and passes `import()` with `TOTAL_RECALL_BIN` unset and `PATH=/nonexistent`.
7. **Zero Hardcoded Operator or Machine Facts:**
   - No personal paths, usernames, mesh IPs (`100.64.x.x`), domain names, or personal repo names in runtime code or manifests. Resolve all environment facts from `configuration`, `Auth`, the project registry, or caller arguments.
8. **Tier, License & GitHub Visibility Alignment (`audit-visibility`):**
   - `commercial` / `UNLICENSED` / `closed` / paid plugins **must** point exclusively to a **private** GitHub repository and never ship an `MIT` license or publish to public npm.
   - `core` (bundled) and `open` plugins ship an explicit open license (`MIT`/`Apache-2.0`) and documented `gate.tasks` + `SKILL.md`.
9. **Per-Repo Project Brain, SSSS & 5-Doc Project Manager Suite:**
   - Every plugin checkout has `total-recall init --project --yes`, configured Code Quality gates (`ssss-validate`, `plugin-compliance`, `test`), and a complete 5-doc set under `docs/projects/<state>/<PROJECT>/` with an up-to-date `Action Log`.
10. **Server-Enforced Commercial Value:**
    - Monetized plugins enforce entitlements on the Store bundle endpoint (`/api/store/plugins/:id/bundle`), Stripe Connect settlement verification (`stripe verify-entitlement`), or operated backend service — never via a trivial client-side `if (licensed)` check in local JS.

---

## 5. End-to-End On-Demand Creation Recipe (Current CLI + Target v1.0)

### Step 1: Ecosystem Inventory
```bash
total-recall plugin-manager library --json
total-recall plugin-manager available --json
```

### Step 2: Scaffold & Provision Managed Repository
```bash
# Private GitHub repo by default (mandatory for commercial & internal plugins):
total-recall plugin-manager create <id> \
  --name "<Plain Descriptive Name>" \
  --description "<One concrete sentence>" \
  --use-case <domain> \
  --capability

# Explicit public GitHub repo ONLY for authorized free open-source / bundled plugins:
# add --public

# Offline development only (resume private GitHub later via `plugin-manager resume-private --plugin <id>`):
# add --local-only
```

### Step 3: Author `capability/` + `BRICK.md` First, Then Thin `cli.mjs`
1. Implement pure domain functions in `capability/index.mjs` (explicit arguments, injected `fetchImpl`, thrown errors, zero `total-recall` references) and document copy-paste usage in `BRICK.md`.
2. Wire `cli.mjs` subcommands to parse `argv`, read secrets via `total-recall auth secret get <KEY> --json`, invoke `capability/index.mjs`, and emit JSON under `--json`.
3. Declare `reuse.commands`, `reuse.owned`, `gate.tasks`, `gate.owned_commands`, `distribution`, and (if commercial) `license: "UNLICENSED"` + `monetization` in `plugin.json`.

### Step 4: Author `DESIGN.md`, Interactive `ui/home.js`, and `ui/chunks/*.md`
1. Validate tokens via `total-recall design tokens` / `total-recall design css`.
2. Build `ui/home.js` around real operator workflows, explicit error/unknown states (`—`), and `host.run(<subcommand>, [...])` bindings.
3. Add `ui/chunks/<block>.md` covering every declared CLI subcommand and validate each chunk:
   ```bash
   total-recall plugin-manager chunks validate ui/chunks/<block>.md --plugin-dir . --json
   ```

### Step 5: Verify Full Conformance, Link Globally & Publish
```bash
# 1. Manifest, skills, lifecycle, and creator battery
total-recall plugin-manager info <id>
total-recall plugin-manager audit-skills --json
total-recall plugin-manager audit-lifecycle --plugin <id> --json

# 2. Full repository quality gates (run in background)
total-recall code-quality run --tier full --background

# 3. Refresh global inventory, push to private GitHub, publish to Store & share on Mesh
total-recall plugin-manager refresh --json
total-recall plugin-manager publish <id>
total-recall plugin-manager share <id>
```
