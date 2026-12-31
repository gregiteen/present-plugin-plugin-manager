---
name: plugin-manager
description: Autonomous plugin lifecycle manager for Present plugins (create, workflow-home, composition-preview, scaffold-app, search, publish, share, dev, install, update, refresh, info, library, vendor, audit-skills, audit-visibility, set-visibility, and audit-lifecycle).
repo_scoped: false
metadata:
  version: "0.2.1"
---

# Plugin Manager (`present plugin-manager` / `prsnt plugin-manager`)

Use this plugin when creating, installing, inspecting, refreshing, updating, publishing, sharing, vendoring, or auditing Present plugins and Plugin Homes.

## Non-Negotiable Architectural & Workflow Rules

1. **Present Home Clean-Substrate Boundary (Zero Cross-Plugin Telemetry on Present Home):**
   - **Present Home (`present-home`)** is a pure, clean substrate reserved **exclusively** for **alerts** and **agent-generated artifacts**.
   - **NEVER** write, push (`present present-home canvas`), or inject telemetry, status cards, fleet/run summaries, or session presence from Project Manager — or from any other project or plugin — onto Present Home (`present-home canvas`, `/api/present-home/canvas`, `present-canvas.json`, or `host.surface.promoteToHome`).
2. **Every Plugin Owns Its Own Plugin Home (`ui/home.js`):**
   - Every UI-bearing plugin owns its own dedicated Plugin Home (`ui/home.js`, mounted on demand in `<ph-plugin-lens>`). All telemetry, status, controls, and operational views for a plugin belong strictly inside that plugin's own Home — never on Present Home.
3. **Mandatory `Project Manager -> Plugin Manager` Execution Pipeline for All Plugin Work:**
   - All work on all plugins must flow through **Project Manager** (`present project-manager`: read and update the plugin's 5-document suite `AUDIT`, `PRD`, `ARCHITECTURE`, `DEVELOPMENT_PLAN`, and `PROJECT_TRACKER` via `doc`, coordinate sessions/claims, run quality gates, and record verified actions via `log`) into **Plugin Manager** (`present plugin-manager`: `dev --check`, `audit-lifecycle`, `audit-visibility`, `publish`, `share`, `refresh`, and `update` across Mesh nodes).
4. **Scaffold via Plugin Manager Only:**
   - Never hand-build `plugin.json` or plugin folder layout from scratch — always use `present plugin-manager create <id> ...` (which ships `skills/<id>/SKILL.md` and `manifest.skills` by default and requests private GitHub provisioning). Choose `--local-only` explicitly for offline work; use `--public` only when authorized. Never guess an origin, skip a failed identity check, or upload code without the Git owner gate.
5. **Skill, Home UI & Inventory Synchronization:**
   - Keep `manifest.skills` (`SKILL.md`) and the plugin's native Home UI (`ui.home` / `ui/chunks/`) updated in the same change whenever plugin code, CLI subcommands, or manifest versions change. `audit-skills --strict` and `audit-lifecycle` fail when declared CLI subcommands are omitted from `SKILL.md` or when primary skill frontmatter version disagrees with `plugin.json`. Use Skill Manager to update registered canonical skills, and after plugin changes run `present plugin-manager refresh` and verify with `present plugin-manager info <id>`, `present plugin-manager audit-skills --strict --json`, `present plugin-manager dev --plugin <id> --check --json`, and `present plugin-manager audit-lifecycle --plugin <id> --json`.
6. **Zero Operator Hardcoding or PII Leaks:**
   - Every plugin keeps operator-specific stack and information out of its code and manifest. Paths, usernames, hostnames, mesh addresses, node names, provider accounts, and personal repositories come from configuration, Auth, the project registry, or the host's resolvers.

## Mandatory End-to-End Plugin Lifecycle Checklist (`Project Manager -> Plugin Manager`)

Plugin Manager owns and enforces the complete end-to-end plugin lifecycle. Every Present plugin must complete every stage in order before its owning project can be archived:

1. **(a) Scaffold inside `TR_REPOSITORIES_ROOT`**: Create the plugin repository with `present plugin-manager create <id> ...` inside `TR_REPOSITORIES_ROOT` (defaults to private GitHub provisioning; use `--local-only` only for offline work and `--public` only when explicitly authorized). Never hand-build `plugin.json` or repo layout from scratch.
2. **(b) Current compatible core dependencies**: Declare current compatible `@gregiteen/ssss-cli` and `total-recall-brain` versions in `package.json` matching the host fleet baseline.
3. **(c) Project brain, SSSS vault, and quality gates**: Run `present init --project --yes` in the plugin repository so it has a registered project brain, an SSSS vault, and configured `code-quality` gates.
4. **(d) Per-repo Project Manager 5-doc set**: Maintain the plugin repository's own Project Manager 5-doc set under `docs/projects/<state>/<PROJECT>/` (or `<brainDir>/project-docs/<state>/<PROJECT>/` for public repos) tracked via `present project-manager`. Record design decisions, changes, and verification evidence in the repo's tracker before publishing.
5. **(e) Bespoke interactive native Plugin Home UI (isolated from Present Home)**: For every non-brick plugin, author a bespoke interactive native Plugin Home (`ui/home.js` + `DESIGN.md`, declared in `plugin.json`) that exposes all telemetry, configs, preferences, workflows, and primary actions inside its own Home — never read-only tables, CLI help wrappers, placeholder dashboards, or telemetry pushes onto Present Home.
6. **(f) Skills, clean-substrate boundary, and compliance verification**: Ensure `plugin.json` declares `manifest.skills` pointing to a valid `SKILL.md`, and verify `present plugin-manager audit-skills --json`, `present plugin-manager dev --path . --check --json`, `present plugin-manager audit-lifecycle --path . --json`, and `present code-quality plugin-check` pass with zero errors and zero Present Home clean-substrate violations.
7. **(g) Global link and inventory refresh**: Install the plugin globally via `present plugin-manager install <path> --link` and rebuild inventories with `present plugin-manager refresh` — never maintain per-repo copies of plugins.
8. **(h) Clean push to GitHub repo**: Verify `git remote origin` is configured, working tree is clean, all quality gates pass, and push cleanly through the Git owner gate (commercial plugins remain strictly private).
9. **(i) Publish to the Present Plugin Store and share**: Publish via `present plugin-manager publish <id>` (never publish plugins to public npm) and share via `present plugin-manager share <id>`.
10. **(j) Mesh fleet deployment and live browser verification**: Deploy across the Mesh fleet and verify live execution, rendered DOM, interactive links, and `390x844` / `1440x900` viewports via `present browser` (never rely on CLI `"ok": true` alone) before archiving the owning project.

Run `present plugin-manager audit-lifecycle --path <checkout> --json` (or `--plugin <id> --json` / `--all --json`) to verify checkout readiness against these lifecycle gates. Explicit manifest `terminal_only: true` CLI operations do not require callable page-block coverage; they remain terminal-only and must be documented in the skill. Missing browser-eligible operations, malformed marker values, and invalid page blocks still fail. Safe documentary output references do not grant browser invocation. Add `--release-receipt <cq-uuid>` to require Code Quality's recorded exact committed Cloudroom release evidence.

## Mandatory Home Design and Functionality SOP

The native Plugin Home is the primary product surface for each plugin, not a secondary wrapper for CLI commands. Every user-facing plugin must ship an outstanding, bespoke, operational Plugin Home while keeping Present Home completely clean:

- Keep all plugin telemetry, status summaries, runs, metrics, and controls strictly inside the plugin's own Home (`ui/home.js`). Never push telemetry onto Present Home (`present-home canvas` or `promoteToHome`).
- Inherit `--ph-*` theme tokens via `host.surface.theme()` and `host.surface.onThemeChange()` with `overscroll-behavior: contain` so the Plugin Home mounts seamlessly inside `<ph-plugin-lens>` in both sheer-white light mode and obsidian dark mode.
- Consume canonical `DESIGN.md` tokens (`present design status`, `present design tokens`, `present design css`), keep password/API-key entry strictly inside the `auth` Plugin Home, and avoid social-proof ranking metrics.
- Before declaring ready, run actual rendered browser testing (`present browser`) at desktop (`1440px`), tablet (`768px`), and mobile (`390px`) widths, click interactive controls and links end-to-end, and record evidence in the project tracker via `present project-manager log`.

## Commands
- `present plugin-manager status --json` — list implemented subcommands.
- `present plugin-manager create <id> [--tier core|open|commercial] [--archetype capability-app|service-connector|commercial-managed|bundled-core|brick-only|import-bridge|workflow-home] [--spec PATH] [--local-only] [--public]` — scaffold a new plugin from `PluginSpec v1` and canonical archetypes.
- `present plugin-manager workflow-home <list|create|info|remove> [...] [--json]` — manage declarative workflow-only Homes.
- `present plugin-manager home-inventory [--catalog] --json` — minimized offline plugin inventory for the scoped native Home; no network or user-supplied paths.
- `present plugin-manager home-health --json` — minimized selected-owner skill audit counts and affected plugin IDs.
- `present plugin-manager home-compose --owner ID --json` — installed-owner preview only; rejects paths, arbitrary spec files, unrelated flags and mutations.
- `present plugin-manager composition-preview --goal "goal" [--owner ID] [--spec FILE| -] --json` — read-only suggestions and validation of existing WorkflowHomeSpec references and preview-only dependency requirements. Uses Composable CLI operation library and actual bundled versions. External dependencies need explicit pins; no workflow execution, installs, copies, or persistence.
- `present plugin-manager scaffold-app <name> [--template ssss-app|nextjs|react|flask] [--bricks ID,...] [--check DIR] [--upgrade DIR] [--json]` — scaffold or verify a multi-brick standalone application.
- `present plugin-manager search [query] [--tier core|open|commercial] [--channel installed|bundled|official|community|peer] [--bricks-only] [--offline] [--json]` — unified Model A discovery (zero social-proof sorting).
- `present plugin-manager publish <id> [--path PATH] [--tag TAG] [--apply <revision>] [--json]` — fail-closed Model A publish gate (`audit-visibility` + `audit-lifecycle`, including Present Home clean-substrate isolation and Project Manager 5-doc verification).
- `present plugin-manager dev [--path PATH | --plugin ID] [--check] [--all] [--port PORT] [--json]` — loopback-only (`127.0.0.1`) hot-reload preview server or static Home UI & clean-substrate audit (`--check`).
- `present plugin-manager audit-skills [--strict] [--json]` — verify all installed plugins declare `manifest.skills`, ship `SKILL.md`, and (with `--strict`) document every declared CLI subcommand and match `plugin.json` version.
- `present plugin-manager audit-visibility [--plugin ID | --path PATH | --all] [--local-only] [--json]` — enforce 3-tier open-core and commercial GitHub visibility policies and scan for operator leaks.
- `present plugin-manager set-visibility <id> --visibility public|private [--apply <revision>] [--json]` — preview or apply GitHub repository visibility changes aligned with the plugin's declared tier.
- `present plugin-manager audit-lifecycle [--path PATH | --plugin ID | --all] [--release-receipt UUID] [--json]` — audit a plugin checkout (or `--all`) against all end-to-end lifecycle, Project Manager 5-doc, Home UI, and Present Home clean-substrate conformance gates.
- `present plugin-manager resume-private <id> [--json]` — preview or resume private GitHub origin for an existing registered plugin.
- `present plugin-manager dependency-audit --json` — read installed owner host versions, realpaths, and shared targets.
- `present plugin-manager dependency-migrate --plugin ID --checkout ABSOLUTE_PATH --json` — preview or apply shared dependency store migration.
- `present plugin-manager dependency-finalize --plugin ID --json` — remove a recorded migration rollback after verifying the active shared owner.
- `present plugin-manager list|info|library|refresh|install|update|available|peers|on|off|on-use|share|unshare|monetize|license|vendor` — manage installed, bundled, peer, toggled, monetized, licensed, and shared plugins across the Mesh.

## New owner branding
Create through Plugin Manager only. The managed scaffold includes an original local SVG, contrast-checked brand tokens and a limited read-only native Home (except explicit brick-only). It remains a scaffold, not a released product. If Core does not support the branding handshake, creation stops before side effects. Author the final owner Home and workflows under Project Manager.
