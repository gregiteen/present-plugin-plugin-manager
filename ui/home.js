/**
 * Plugin Manager — 4-Workspace Plugin Studio (native Home console).
 * Workspaces:
 *   1. Installed & Link Health
 *   2. Unified Model A Discovery (zero social-proof sorting)
 *   3. Create Plugin & Scaffold App Studio (PluginSpec v1 + multi-brick composer)
 *   4. Lifecycle, Visibility, Skill, Dependency & Dev Preview Audits
 */

const STYLE = `
  :host { display: block; background: var(--ph-stage-bg, var(--color-background, #0b1120)); color: var(--ph-obj-ink, var(--color-text, #e2e8f0));
    font: 14px/1.5 var(--ph-font-sans, var(--font-body, system-ui, -apple-system, sans-serif)); padding: 18px; box-sizing: border-box; max-width: 100%; overflow-x: hidden; overscroll-behavior: contain; }
  * { box-sizing: border-box; min-width: 0; }
  header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px; }
  h1 { margin: 0; font: 600 20px/1.2 inherit; color: var(--ph-obj-ink, var(--color-text, #e2e8f0)); }
  h2 { margin: 0 0 10px; font: 700 11px/1.2 inherit; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ph-obj-muted, var(--color-muted, #94a3b8)); }
  h3 { margin: 0 0 8px; font: 600 14px/1.3 inherit; color: var(--ph-obj-ink, var(--color-text, #e2e8f0)); }
  p { margin: 0 0 10px; }
  label { display: flex; flex-direction: column; gap: 4px; font: 600 12px/1.2 inherit; color: var(--ph-obj-muted, var(--color-muted, #94a3b8)); flex: 1 1 180px; }
  .inline-check { flex-direction: row; align-items: center; gap: 8px; flex: 0 0 auto; min-height: 44px; color: var(--ph-obj-ink, var(--color-text, #e2e8f0)); cursor: pointer; }
  .inline-check input[type="checkbox"] { width: 18px; height: 18px; min-height: 18px; flex: 0 0 auto; accent-color: var(--color-primary, #3b82f6); }
  .muted { color: var(--ph-obj-muted, var(--color-muted, #94a3b8)); font-size: 13px; }
  .mono { font-family: var(--ph-font-mono, ui-monospace, SFMono-Regular, monospace); font-size: 12px; overflow-wrap: anywhere; }
  .tabs { display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
  .tab { min-height: 44px; padding: 0 14px; border-radius: var(--ph-radius, 6px); border: 1px solid var(--ph-obj-border, var(--color-border, #334155)); background: var(--ph-obj-bg, var(--color-surface, #0f172a));
    color: var(--ph-obj-ink, var(--color-text, #e2e8f0)); font: 600 13px/1 inherit; cursor: pointer; }
  .tab[aria-selected="true"] { background: var(--color-primary, #3b82f6); color: #ffffff; border-color: transparent; }
  .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 14px; }
  .kpi-card { background: var(--ph-obj-bg, var(--color-surface, #0f172a)); border: 1px solid var(--ph-obj-border, var(--color-border, #334155)); border-radius: var(--ph-radius, 8px); padding: 12px; }
  .kpi-val { font: 700 22px/1.2 inherit; color: var(--ph-obj-ink, var(--color-text, #e2e8f0)); }
  .kpi-lbl { font: 600 11px/1.3 inherit; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ph-obj-muted, var(--color-muted, #94a3b8)); margin-top: 2px; }
  .studio-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }
  .panel { background: var(--ph-obj-bg, var(--color-surface, #0f172a)); border: 1px solid var(--ph-obj-border, var(--color-border, #334155)); border-radius: var(--ph-radius, 8px); padding: 16px; margin-bottom: 14px; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; }
  .meta-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
  .chip { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px; font: 600 11px/1.3 inherit;
    border: 1px solid var(--ph-obj-border, var(--color-border, #334155)); background: var(--ph-stage-bg, var(--color-background, #0b1120)); color: var(--ph-obj-muted, var(--color-muted, #94a3b8)); }
  .chip.tier-commercial { border-color: var(--color-warning, #facc15); color: var(--color-warning, #facc15); }
  .chip.tier-core { border-color: var(--color-accent, #38bdf8); color: var(--color-accent, #38bdf8); }
  .chip.brick { border-color: var(--color-success, #4ade80); color: var(--color-success, #4ade80); }
  input[type="text"], input[type="search"], select { min-height: 44px; width: 100%; flex: 1 1 180px; padding: 8px 12px; border-radius: var(--ph-radius, 6px);
    border: 1px solid var(--ph-obj-border, var(--color-border, #334155)); background: var(--ph-stage-bg, var(--color-background, #0b1120)); color: var(--ph-obj-ink, var(--color-text, #e2e8f0)); font: 14px/1.4 inherit; }
  [data-design-component="action-button"] { min-height: 44px; padding: 0 14px; border-radius: var(--ph-radius, 6px); border: 0;
    background: var(--color-primary, #3b82f6); color: #ffffff; font: 600 12px/1 inherit; cursor: pointer; white-space: nowrap; }
  [data-design-component="action-button"][data-variant="quiet"] { background: transparent; color: var(--ph-obj-ink, var(--color-text, #e2e8f0)); border: 1px solid var(--ph-obj-border, var(--color-border, #334155)); }
  [data-design-component="action-button"]:disabled { opacity: 0.5; cursor: not-allowed; }
  [data-design-component="status-pill"] { display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; font: 700 11px/1.2 inherit; text-transform: uppercase; letter-spacing: 0.05em; }
  [data-design-component="status-pill"][data-state="ok"] { background: var(--color-success, #4ade80); color: #052e16; }
  [data-design-component="status-pill"][data-state="warn"] { background: var(--color-warning, #facc15); color: #2b2100; }
  [data-design-component="status-pill"][data-state="bad"] { background: var(--color-danger, #f87171); color: #2d0707; }
  [data-design-component="plugin-row"] { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 10px;
    border-top: 1px solid var(--ph-obj-border, var(--color-border, #334155)); padding: 12px 0; }
  [data-design-component="plugin-row"]:first-child { border-top: 0; padding-top: 0; }
  [data-design-component="detail-box"] { margin: 10px 0 0; max-height: 360px; overflow: auto; overscroll-behavior: contain; padding: 12px; border-radius: var(--ph-radius, 6px);
    background: var(--ph-stage-bg, var(--color-background, #0b1120)); border: 1px solid var(--ph-obj-border, var(--color-border, #334155)); font: 12px/1.45 var(--ph-font-mono, ui-monospace, monospace); white-space: pre-wrap; overflow-wrap: anywhere; }
  [data-design-component="notice"] { padding: 12px; border-radius: var(--ph-radius, 6px); border: 1px solid var(--ph-obj-border, var(--color-border, #334155)); border-left: 3px solid var(--color-accent, #38bdf8); margin-bottom: 12px; overflow-wrap: anywhere; }
  [data-design-component="notice"][data-tone="bad"] { border-left-color: var(--color-danger, #f87171); }
  /* Native Home follows shared materials but retains the Plugin Manager blue brand. */
  .native { --pm-accent: #3574c5; --pm-ink: var(--ph-obj-ink, #334256);
    --pm-muted: var(--ph-muted, var(--ph-obj-muted, #5d6877)); --pm-card: var(--ph-obj-bg, rgba(245,247,250,.84));
    --pm-line: var(--ph-obj-border, rgba(114,134,159,.24)); --pm-raised: var(--ph-raised, rgba(224,232,240,.54));
    color: var(--pm-ink); display:grid; gap:14px; }
  :host([data-theme="dark"]) .native { --pm-accent: #86baf7; --pm-ink: var(--ph-obj-ink,#e4e7ed);
    --pm-muted: var(--ph-muted,var(--ph-obj-muted,#bdc4d0)); --pm-card: var(--ph-obj-bg,rgba(55,61,69,.86));
    --pm-line: var(--ph-obj-border,rgba(177,191,207,.22)); --pm-raised: var(--ph-raised,rgba(86,98,114,.22)); }
  :host([data-native]) { background:transparent; color:inherit; padding:clamp(10px,2.5vw,24px); }
  .native header { margin:0; gap:8px; display:flex; align-items:center; justify-content:space-between; }
  .native h1 { color:var(--pm-ink); font-weight:680; font-size:clamp(20px, 4vw, 28px); letter-spacing:-.025em; }
  .native h2 { color:var(--pm-ink); font-size:15px; text-transform:none; letter-spacing:0; }
  .native p { color:var(--pm-muted); overflow-wrap:anywhere; margin:0; }
  .native .tabs { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:6px; margin:0; }
  .native button, .native input, .native select { border-radius:var(--glass-radius-button,12px); border:1px solid var(--pm-line);
    background:var(--pm-card); color:var(--pm-ink); font:inherit; min-height:44px; touch-action:manipulation; cursor:pointer; }
  .native button { padding:10px; }
  .native button:disabled { opacity:.55; cursor:not-allowed; }
  .native button:focus-visible, .native input:focus-visible, .native select:focus-visible { outline:2px solid var(--pm-accent); outline-offset:2px; }
  .native .tab { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:5px; padding:8px 2px; font-size:12px; border-color:transparent; background:transparent; }
  .native .tab[aria-selected="true"] { background:var(--pm-raised); color:var(--pm-accent); border:1px solid var(--pm-line); }
  .native .panel { border:1px solid var(--pm-line); border-radius:var(--glass-radius-card,18px); padding:14px; margin:0; background:var(--pm-card);
    box-shadow:0 5px 18px rgba(54,70,93,.07); backdrop-filter:blur(14px); }
  .native .row { margin:0; gap:8px; }
  .native .tiles { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr)); gap:8px; }
  .native .tile { display:grid; gap:5px; text-align:left; padding:13px; background:var(--pm-card); min-height:100px; overflow-wrap:anywhere; }
  .native .tile strong { font-size:15px; font-weight:640; line-height:1.25; }
  .native .tile small { font-size:12px; color:var(--pm-muted); }
  .native .glyph { display:inline-flex; align-items:center; justify-content:center; color:var(--pm-accent); font-size:21px; line-height:1; }
  .native .tile .glyph { justify-content:flex-start; font-size:23px; }
  .native .icon-btn { width:44px; display:grid; place-items:center; }
  .native .summary { display:grid; gap:10px; }
  .native .summary output { font-size:30px; font-variant-numeric:tabular-nums; color:var(--pm-accent); letter-spacing:-.04em; font-weight:700; }
  .native .summary details { border-top:1px solid var(--pm-line); padding-top:10px; }
  .native summary { cursor:pointer; min-height:44px; padding:10px 0; }
  .native ul { margin:6px 0; padding-left:20px; overflow-wrap:anywhere; }
  .native .notice { padding:12px; border:1px solid var(--pm-line); border-radius:var(--glass-radius-button,12px); background:var(--pm-card); color:var(--pm-ink); }
  .native .notice[role="alert"] { border-inline-start:3px solid #cf795e; }
  .native .primary { background:var(--pm-raised); color:var(--pm-accent); font-weight:650; }
  @media (prefers-reduced-motion:no-preference) { .native .tile, .native .tab { transition:background-color .18s,color .18s,transform .18s; } .native button:active { transform:scale(.98); } }
  @media (max-width: 600px) {
    :host { padding: 12px; }
    .studio-grid { grid-template-columns: 1fr; }
  }
`;

const ARCHETYPES = [
  "capability-app",
  "service-connector",
  "commercial-managed",
  "bundled-core",
  "brick-only",
  "import-bridge",
  "workflow-home",
];

const APP_TEMPLATES = ["ssss-app", "nextjs", "react", "flask"];

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "text") node.textContent = String(value);
    else if (key === "component") node.dataset.designComponent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && typeof node[key] !== "function" && !key.startsWith("aria")) node[key] = value;
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

class PluginManagerHome extends HTMLElement {
  constructor() {
    super();
    this.tab = "installed";
    this._loading = false;
    this._audit = null;
    this._installedMeta = new Map();
    this._installedText = "";
    this._filter = "";
    this._tierFilter = "all";
    this._selectedInfo = null;

    // Workspace 2: Unified Model A Discovery
    this._searchQuery = "";
    this._searchTier = "";
    this._searchChannel = "";
    this._searchBricksOnly = false;
    this._searchOffline = false;
    this._searchReport = null;
    this._availableText = "";
    this._peersText = "";

    // Workspace 3: Create Plugin & Scaffold App Studio
    this._createId = "";
    this._createTier = "open";
    this._createArchetype = "capability-app";
    this._createDescription = "";
    this._createLocalOnly = false;
    this._createOutput = null;
    this._composeGoal = "";
    this._composeOwner = "";
    this._composePreview = null;

    this._appName = "";
    this._appTemplate = "ssss-app";
    this._appBricks = "";
    this._appDir = "";
    this._appOutput = null;

    // Workspace 4: Audits
    this._auditTargetPlugin = "plugin-manager";
    this._visAudit = null;
    this._lifeAudit = null;
    this._depAudit = null;
    this._devAudit = null;

    this._notice = null;
    this._error = null;
  }

  set host(value) {
    if (this._unsubScope) { this._unsubScope(); this._unsubScope = null; }
    this._nativeEpoch = (this._nativeEpoch || 0) + 1;
    if (this._unsubTheme) { this._unsubTheme(); this._unsubTheme = null; }
    this._host = value;
    this.toggleAttribute("data-native", this.nativeMode);
    if (value?.surface?.theme) {
      const t = value.surface.theme();
      this.dataset.theme = t?.darkMode ? "dark" : "light";
    }
    if (typeof value?.surface?.onThemeChange === "function") {
      this._unsubTheme = value.surface.onThemeChange((next) => {
        this.dataset.theme = next?.darkMode ? "dark" : "light";
      });
    }
    // A Remote host resolves node/account/workspace before permitting reads.
    // Do not dispatch legacy dashboard mutations through that read-only bridge.
    if (this.nativeMode) {
      this._unsubScope = value.onScopeChange(next => this.nativeScopeChanged(next));
      this.nativeScopeChanged(value.scope);
    } else {
      this.load();
    }
  }

  get nativeMode() {
    return typeof this._host?.onScopeChange === "function" && !!this._host.scope;
  }

  nativeScopeChanged(scope) {
    this._nativeEpoch = (this._nativeEpoch || 0) + 1;
    this._native = { scope, plugins: [], audit: null, report: null, selected: null, composition: null, loading: false, error: null, query: "", owner: "" };
    this.tab = "installed";
    if (scope?.status === "ready") this.nativeLoad();
    else this.paint();
  }

  async nativeRead(command, args, apply) {
    const state = this._native;
    const epoch = this._nativeEpoch;
    if (!state || state.scope?.status !== "ready" || state.loading) return;
    state.loading = true;
    state.error = null;
    this.paint();
    try {
      const result = await this._host.run(command, args);
      if (epoch !== this._nativeEpoch) return;
      if (!result || (result.ok === false && result.error)) throw new Error("The owner did not return a successful result.");
      apply(result);
    } catch (error) {
      if (epoch === this._nativeEpoch) state.error = error?.message || "The selected owner could not be reached.";
    } finally {
      if (epoch === this._nativeEpoch) { state.loading = false; this.paint(); }
    }
  }

  nativeLoad() {
    return this.nativeRead("home-inventory", ["--json"], result => {
      if (!Array.isArray(result.plugins)) throw new Error("Installed inventory unavailable.");
      this._native.plugins = result.plugins;
    });
  }

  nativeDiscover() {
    return this.nativeRead("home-inventory", ["--catalog", "--json"], result => {
      if (!Array.isArray(result.plugins)) throw new Error("Catalog unavailable.");
      this._native.report = result.plugins;
    });
  }

  nativeAudit() {
    return this.nativeRead("home-health", ["--json"], result => {
      if (!Number.isFinite(result.total) || !Number.isFinite(result.compliant)) throw new Error("Audit unavailable.");
      this._native.audit = result;
    });
  }

  nativeCompose() {
    const owner = this._native.owner;
    // A selected installed plugin ID is the only composition argument forwarded.
    if (!/^[a-z][a-z0-9-]{1,62}$/.test(owner) || !this._native.plugins.some(p => p.id === owner)) return;
    return this.nativeRead("home-compose", ["--owner", owner, "--json"], result => {
      this._native.composition = result;
    });
  }

  get host() {
    return this._host;
  }

  disconnectedCallback() {
    this._nativeEpoch = (this._nativeEpoch || 0) + 1;
    if (this._unsubScope) { this._unsubScope(); this._unsubScope = null; }
    if (this._unsubTheme) { this._unsubTheme(); this._unsubTheme = null; }
  }

  connectedCallback() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    if (this.nativeMode && !this._unsubScope) this.host = this._host;
    this.paint();
  }

  async call(cmd, args = []) {
    if (!this._host?.run) throw new Error("Host command bridge unavailable");
    const raw = await this._host.run(cmd, args);
    const out = raw?.output ?? raw;
    if (typeof out === "string") {
      try { return JSON.parse(out); } catch { return out; }
    }
    return out;
  }

  async load() {
    if (!this._host?.run || this._loading) return;
    this._loading = true;
    this._error = null;
    this.paint();
    try {
      const [audit, listOut, installedSearch] = await Promise.allSettled([
        this.call("audit-skills", ["--json"]),
        this.call("list", []),
        this.call("search", ["--offline", "--channel", "installed", "--json"]),
      ]);
      if (audit.status === "fulfilled" && audit.value && typeof audit.value === "object") {
        this._audit = audit.value;
      }
      if (listOut.status === "fulfilled") {
        this._installedText = typeof listOut.value === "string" ? listOut.value : JSON.stringify(listOut.value, null, 2);
      }
      if (installedSearch.status === "fulfilled" && Array.isArray(installedSearch.value?.plugins)) {
        this._installedMeta = new Map(installedSearch.value.plugins.map((p) => [p.id, p]));
        if (!this._searchReport) this._searchReport = installedSearch.value;
      }
      if (audit.status === "rejected") this._error = audit.reason?.message || String(audit.reason);
    } finally {
      this._loading = false;
      this.paint();
    }
  }

  async runAction(label, cmd, args = [], reloadAfter = false) {
    if (this._loading) return;
    this._loading = true;
    this._error = null;
    this._notice = null;
    this.paint();
    try {
      const res = await this.call(cmd, args);
      this._notice = typeof res === "string" ? `${label}: ${res.slice(0, 220)}` : `${label} completed.`;
      if (reloadAfter) {
        this._loading = false;
        await this.load();
        return res;
      }
      return res;
    } catch (err) {
      this._error = `${label} failed: ${err?.message || String(err)}`;
    } finally {
      this._loading = false;
      this.paint();
    }
  }

  async inspectPlugin(id) {
    const res = await this.runAction(`Inspect ${id}`, "info", [id]);
    if (res !== undefined) {
      this._selectedInfo = { id, text: typeof res === "string" ? res : JSON.stringify(res, null, 2) };
      this.paint();
    }
  }

  async searchCatalog() {
    const args = [];
    if (this._searchQuery.trim()) args.push(this._searchQuery.trim());
    if (this._searchTier) args.push("--tier", this._searchTier);
    if (this._searchChannel) args.push("--channel", this._searchChannel);
    if (this._searchBricksOnly) args.push("--bricks-only");
    if (this._searchOffline) args.push("--offline");
    args.push("--json");
    const res = await this.runAction("Unified Model A search", "search", args);
    if (res && typeof res === "object") {
      this._searchReport = res;
      this.paint();
    }
  }

  async loadDiscover() {
    if (this._loading) return;
    this._loading = true;
    this._error = null;
    this.paint();
    try {
      const [searchRes, avail, peers] = await Promise.allSettled([
        this.call("search", [this._searchOffline ? "--offline" : "", "--json"].filter(Boolean)),
        this.call("available", []),
        this.call("peers", []),
      ]);
      if (searchRes.status === "fulfilled" && searchRes.value && typeof searchRes.value === "object") {
        this._searchReport = searchRes.value;
      }
      this._availableText = avail.status === "fulfilled"
        ? (typeof avail.value === "string" ? avail.value : JSON.stringify(avail.value, null, 2))
        : `Unavailable: ${avail.reason?.message || avail.reason}`;
      this._peersText = peers.status === "fulfilled"
        ? (typeof peers.value === "string" ? peers.value : JSON.stringify(peers.value, null, 2))
        : `Unavailable: ${peers.reason?.message || peers.reason}`;
    } finally {
      this._loading = false;
      this.paint();
    }
  }

  async previewCompositionAction() {
    const goal=this._composeGoal.trim(), owner=this._composeOwner.trim();
    if(!goal&&!owner) {this._error="Describe a goal or enter an owner plugin ID.";this.paint();return;}
    const args=["--json"];
    if(goal) args.push("--goal",goal);
    if(owner) args.push("--owner",owner);
    const res=await this.runAction("Composition preview","composition-preview",args);
    if(res && typeof res==="object") {this._composePreview=res;this.paint();}
  }

  async createPluginAction() {
    const id = this._createId.trim().toLowerCase();
    if (!/^[a-z][a-z0-9-]{1,48}$/.test(id)) {
      this._error = "Plugin ID must be kebab-case (e.g. invoice-sync).";
      this.paint();
      return;
    }
    const args = [id, "--tier", this._createTier, "--archetype", this._createArchetype];
    if (this._createDescription.trim()) args.push("--description", this._createDescription.trim());
    if (this._createLocalOnly) args.push("--local-only");
    const res = await this.runAction(`Create plugin ${id}`, "create", args);
    if (res !== undefined) {
      this._createOutput = typeof res === "string" ? res : JSON.stringify(res, null, 2);
      this.paint();
    }
  }

  async scaffoldAppAction(checkOnly = false) {
    if (checkOnly) {
      const dir = this._appDir.trim();
      if (!dir) {
        this._error = "Enter a target app directory to check bricks.lock.json drift.";
        this.paint();
        return;
      }
      const res = await this.runAction("Check app brick drift", "scaffold-app", ["--check", dir, "--json"]);
      if (res !== undefined) {
        this._appOutput = typeof res === "string" ? res : JSON.stringify(res, null, 2);
        this.paint();
      }
      return;
    }
    const name = this._appName.trim().toLowerCase();
    if (!/^[a-z][a-z0-9-]{1,48}$/.test(name)) {
      this._error = "App name must be kebab-case (e.g. billing-portal).";
      this.paint();
      return;
    }
    const args = [name, "--template", this._appTemplate];
    if (this._appBricks.trim()) args.push("--bricks", this._appBricks.trim());
    if (this._appDir.trim()) args.push("--dir", this._appDir.trim());
    args.push("--json");
    const res = await this.runAction(`Scaffold ${name}`, "scaffold-app", args);
    if (res !== undefined) {
      this._appOutput = typeof res === "string" ? res : JSON.stringify(res, null, 2);
      this.paint();
    }
  }

  async runDependencyAudit() {
    const res = await this.runAction("Dependency audit", "dependency-audit", ["--json"]);
    if (res !== undefined) {
      this._depAudit = typeof res === "string" ? res : JSON.stringify(res, null, 2);
      this.paint();
    }
  }

  async runVisibilityAudit() {
    const res = await this.runAction("Visibility & PII audit", "audit-visibility", ["--all", "--local-only", "--json"]);
    if (res !== undefined) {
      this._visAudit = typeof res === "string" ? res : JSON.stringify(res, null, 2);
      this.paint();
    }
  }

  async runLifecycleAudit(all = false) {
    const target = this._auditTargetPlugin.trim() || "plugin-manager";
    const args = all ? ["--all", "--json"] : ["--plugin", target, "--json"];
    const label = all ? "Fleet lifecycle audit" : `Lifecycle audit (${target})`;
    const res = await this.runAction(label, "audit-lifecycle", args);
    if (res !== undefined) {
      this._lifeAudit = typeof res === "string" ? res : JSON.stringify(res, null, 2);
      this.paint();
    }
  }

  async runDevStaticAudit(all = false) {
    const target = this._auditTargetPlugin.trim() || "plugin-manager";
    const args = all ? ["--check", "--all", "--json"] : ["--plugin", target, "--check", "--json"];
    const label = all ? "Fleet Home UI surface check" : `Dev preview static check (${target})`;
    const res = await this.runAction(label, "dev", args);
    if (res !== undefined) {
      this._devAudit = typeof res === "string" ? res : JSON.stringify(res, null, 2);
      this.paint();
    }
  }

  installedPlugins() {
    const auditRows = Array.isArray(this._audit?.plugins) ? this._audit.plugins : [];
    const base = auditRows.length
      ? auditRows.map((p) => {
          const id = p.id || p.plugin || p.name;
          const meta = this._installedMeta.get(id) || {};
          return { ...meta, ...p, id };
        })
      : [...this._installedMeta.values()];

    const q = this._filter.trim().toLowerCase();
    return base.filter((p) => {
      if (this._tierFilter !== "all" && (p.tier || "open") !== this._tierFilter) return false;
      if (!q) return true;
      return `${p.id || ""} ${p.name || ""} ${p.description || ""}`.toLowerCase().includes(q);
    });
  }

  buildPluginSpecPreview() {
    const id = this._createId.trim().toLowerCase() || "my-plugin";
    const isCommercial = this._createTier === "commercial";
    return {
      specVersion: 1,
      id,
      tier: this._createTier,
      archetype: this._createArchetype,
      license: isCommercial ? "UNLICENSED" : "MIT",
      visibility: isCommercial ? "private" : (this._createLocalOnly ? "local-only" : "private-default"),
      description: this._createDescription.trim() || `Present plugin (${this._createArchetype})`,
    };
  }

  renderInstalledWorkspace(audit) {
    const plugins = this.installedPlugins();
    const allKnown = [...this._installedMeta.values()];
    const brickCount = allKnown.filter((p) => p.brickReady).length;
    const commercialCount = allKnown.filter((p) => p.tier === "commercial").length;

    const kpis = el("div", { class: "kpi-grid" }, [
      el("div", { class: "kpi-card" }, [
        el("div", { class: "kpi-val", text: String(audit?.total ?? allKnown.length) }),
        el("div", { class: "kpi-lbl", text: "Installed Plugins" }),
      ]),
      el("div", { class: "kpi-card" }, [
        el("div", { class: "kpi-val", text: audit ? `${audit.compliant}/${audit.total}` : "—" }),
        el("div", { class: "kpi-lbl", text: "SKILL.md Compliant" }),
      ]),
      el("div", { class: "kpi-card" }, [
        el("div", { class: "kpi-val", text: String(brickCount) }),
        el("div", { class: "kpi-lbl", text: "Portable Bricks" }),
      ]),
      el("div", { class: "kpi-card" }, [
        el("div", { class: "kpi-val", text: String(commercialCount) }),
        el("div", { class: "kpi-lbl", text: "Commercial Private" }),
      ]),
    ]);

    return el("div", {}, [
      kpis,
      el("section", { class: "panel" }, [
        el("h2", { text: "Installed Plugins & Link Health" }),
        el("div", { class: "row" }, [
          el("input", {
            type: "search",
            "aria-label": "Filter installed plugins",
            value: this._filter,
            placeholder: "Filter installed plugins by id or capability…",
            oninput: (e) => { this._filter = e.target.value; this.paint(); },
          }),
          el("select", {
            "aria-label": "Filter by tier",
            style: "flex:0 1 160px",
            onchange: (e) => { this._tierFilter = e.target.value; this.paint(); },
          }, [
            el("option", { value: "all", selected: this._tierFilter === "all", text: "All Tiers" }),
            el("option", { value: "core", selected: this._tierFilter === "core", text: "Core (MIT)" }),
            el("option", { value: "open", selected: this._tierFilter === "open", text: "Open (MIT)" }),
            el("option", { value: "commercial", selected: this._tierFilter === "commercial", text: "Commercial (Private)" }),
          ]),
          el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "Update all", onclick: () => this.runAction("Update", "update", ["--json"], true) }),
        ]),
        plugins.length
          ? el("div", {}, plugins.map((p) => {
              const id = p.id || p.plugin || p.name;
              const compliant = p.compliant !== false && !p.missing;
              const tier = p.tier || "open";
              return el("div", { component: "plugin-row" }, [
                el("div", { style: "flex:1 1 240px" }, [
                  el("div", {}, [
                    el("strong", { class: "mono", text: id }),
                    el("span", { class: "muted", text: p.version ? ` v${p.version}` : "" }),
                  ]),
                  el("div", { class: "meta-chips" }, [
                    el("span", { class: `chip tier-${tier}`, text: tier }),
                    p.license ? el("span", { class: "chip", text: p.license }) : null,
                    p.brickReady ? el("span", { class: "chip brick", text: "brick-ready" }) : null,
                  ]),
                ]),
                el("div", { class: "row", style: "margin:0" }, [
                  el("span", { component: "status-pill", "data-state": compliant ? "ok" : "warn", text: compliant ? "SKILL ok" : "SKILL missing" }),
                  el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "Inspect", onclick: () => this.inspectPlugin(id) }),
                  el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "On", onclick: () => this.runAction(`Enable ${id}`, "on", [id]) }),
                  el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "Off", onclick: () => this.runAction(`Disable ${id}`, "off", [id]) }),
                ]),
              ]);
            }))
          : (this._installedText
              ? el("pre", { component: "detail-box", text: this._installedText })
              : el("p", { class: "muted", text: this._loading ? "Loading installed plugins…" : "No installed plugins match this filter." })),
        this._selectedInfo
          ? el("div", { style: "margin-top:14px" }, [
              el("h2", { text: `Plugin Info · ${this._selectedInfo.id}` }),
              el("pre", { component: "detail-box", text: this._selectedInfo.text }),
            ])
          : null,
      ]),
    ]);
  }

  renderDiscoverWorkspace() {
    const report = this._searchReport;
    const cs = report?.channelsStatus;
    const items = Array.isArray(report?.plugins) ? report.plugins : [];

    return el("div", {}, [
      el("section", { class: "panel" }, [
        el("h2", { text: "Unified Model A Discovery (Zero Social-Proof Ranking)" }),
        el("div", { class: "row" }, [
          el("input", {
            type: "search",
            "aria-label": "Search plugins",
            value: this._searchQuery,
            placeholder: "Search by capability, task, command, or plugin id…",
            oninput: (e) => { this._searchQuery = e.target.value; },
          }),
          el("select", {
            "aria-label": "Tier filter",
            style: "flex:0 1 150px",
            onchange: (e) => { this._searchTier = e.target.value; },
          }, [
            el("option", { value: "", selected: !this._searchTier, text: "Any Tier" }),
            el("option", { value: "core", selected: this._searchTier === "core", text: "Core" }),
            el("option", { value: "open", selected: this._searchTier === "open", text: "Open" }),
            el("option", { value: "commercial", selected: this._searchTier === "commercial", text: "Commercial" }),
          ]),
          el("select", {
            "aria-label": "Channel filter",
            style: "flex:0 1 160px",
            onchange: (e) => { this._searchChannel = e.target.value; },
          }, [
            el("option", { value: "", selected: !this._searchChannel, text: "All Channels" }),
            el("option", { value: "installed", selected: this._searchChannel === "installed", text: "Installed" }),
            el("option", { value: "bundled", selected: this._searchChannel === "bundled", text: "Bundled Core" }),
            el("option", { value: "official", selected: this._searchChannel === "official", text: "Official Signed" }),
            el("option", { value: "community", selected: this._searchChannel === "community", text: "GitHub Community" }),
            el("option", { value: "peer", selected: this._searchChannel === "peer", text: "Mesh Peers" }),
          ]),
        ]),
        el("div", { class: "row" }, [
          el("label", { class: "inline-check" }, [
            el("input", { type: "checkbox", checked: this._searchBricksOnly, onchange: (e) => { this._searchBricksOnly = e.target.checked; } }),
            "Bricks only",
          ]),
          el("label", { class: "inline-check" }, [
            el("input", { type: "checkbox", checked: this._searchOffline, onchange: (e) => { this._searchOffline = e.target.checked; } }),
            "Offline mode",
          ]),
          el("button", { component: "action-button", disabled: this._loading, text: "Search", onclick: () => this.searchCatalog() }),
          el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "Reload peers & bundled", onclick: () => this.loadDiscover() }),
        ]),
        cs
          ? el("div", { class: "meta-chips", style: "margin-bottom:12px" }, [
              el("span", { class: "chip", text: `installed: ${cs.installed?.count ?? 0}` }),
              el("span", { class: "chip", text: `official: ${cs.official?.count ?? 0}${cs.official?.verified ? " (verified)" : ""}` }),
              el("span", { class: "chip", text: `community: ${cs.community?.offline ? "offline" : (cs.community?.count ?? 0)}` }),
              el("span", { class: "chip", text: `peer: ${cs.peer?.offline ? "offline" : (cs.peer?.count ?? 0)}` }),
            ])
          : null,
        items.length
          ? el("div", {}, items.map((p) => el("div", { component: "plugin-row" }, [
              el("div", { style: "flex:1 1 280px" }, [
                el("div", {}, [
                  el("strong", { text: p.name || p.id }),
                  el("span", { class: "mono muted", text: ` · ${p.id} v${p.version || "0.0.0"}` }),
                ]),
                p.description ? el("p", { class: "muted", style: "margin:4px 0 6px", text: p.description }) : null,
                el("div", { class: "meta-chips" }, [
                  el("span", { class: `chip tier-${p.tier || "open"}`, text: p.tier || "open" }),
                  el("span", { class: "chip", text: p.license || "MIT" }),
                  ...(p.channels || []).map((c) => el("span", { class: "chip", text: c })),
                  p.officialVerified ? el("span", { class: "chip brick", text: "signed official" }) : null,
                  p.brickReady ? el("span", { class: "chip brick", text: "brick" }) : null,
                ]),
                el("div", { class: "mono muted", style: "margin-top:6px", text: `Install: total-recall plugin install ${p.installHint || p.id}` }),
              ]),
              el("div", { class: "row", style: "margin:0" }, [
                p.installed
                  ? el("span", { component: "status-pill", "data-state": "ok", text: "Installed" })
                  : (p.requiresCommitPin
                      ? el("span", { component: "status-pill", "data-state": "warn", text: "Pin SHA to install" })
                      : el("button", { component: "action-button", disabled: this._loading, text: "Install", onclick: () => this.runAction(`Install ${p.id}`, "install", [p.installHint || p.id], true) })),
              ]),
            ])))
          : el("p", { class: "muted", text: report ? "No matching plugins found." : "Run Search to query Installed, Official Signed Catalog, GitHub topic:present-plugin, and Mesh Peers." }),
      ]),
      el("div", { class: "studio-grid" }, [
        el("section", { class: "panel" }, [
          el("h2", { text: "Bundled Core Available" }),
          el("pre", { component: "detail-box", text: this._availableText || "Click Reload peers & bundled to inspect bundled core plugins." }),
        ]),
        el("section", { class: "panel" }, [
          el("h2", { text: "Mesh Peers" }),
          el("pre", { component: "detail-box", text: this._peersText || "Click Reload peers & bundled to inspect mesh peer plugins." }),
        ]),
      ]),
    ]);
  }

  renderCompositionPanel() {
    const r=this._composePreview;
    const versionLabel=s=>s.bundledVersion ? "Bundled baseline "+s.bundledVersion+" · installed "+(s.installedVersion||s.version||"unavailable") : "External dependency · pin "+(s.externalPin||"unavailable");
    return el("section",{class:"panel"},[
      el("h2",{text:"Compose a bespoke workflow"}),
      el("p",{class:"muted",text:"Preview existing capabilities and required versions before creating a plugin or workflow-only Home. No commands are run or installed."}),
      el("div",{class:"row"},[
        el("label",{},["Goal",el("input",{type:"text",value:this._composeGoal,placeholder:"Research and produce a documentary",oninput:e=>{this._composeGoal=e.target.value;}})]),
        el("label",{},["Owner plugin (optional)",el("input",{type:"text",value:this._composeOwner,placeholder:"movie-director",oninput:e=>{this._composeOwner=e.target.value;}})]),
      ]),
      el("button",{component:"action-button",disabled:this._loading,text:"Preview capabilities",onclick:()=>this.previewCompositionAction()}),
      r ? el("div",{},[
        el("p",{class:"muted",text:r.ok===false ? "Preview unavailable." : r.status+" · "+r.inventory?.bundled+" bundled plugins / "+r.inventory?.plugins+" installed declarations. Provider readiness not tested."}),
        ...(r.suggestions||[]).map(profile=>el("section",{component:"notice"},[
          el("h3",{text:profile.label}),
          ...profile.stages.map(s=>el("div",{component:"plugin-row"},[
            el("div",{},[el("strong",{text:s.purpose}),el("p",{class:"mono",text:s.plugin+":"+s.operation+" · "+s.status+" · "+(s.effect||"unknown effect")}),el("p",{class:"muted",text:versionLabel(s)}),
              s.authorizationRequired?el("span",{class:"chip",text:"Approval needed before action"}):null]),
          ])),
          ...profile.sourceProfiles.map(p=>el("div",{component:"plugin-row"},[
            el("div",{},[el("strong",{text:p.purpose}),el("p",{class:"mono",text:p.sources.join(", ")}),el("p",{class:"muted",text:"Installed version "+(p.versionQualified?"qualified":"not qualified")+" · bundled version "+(p.bundledVersionQualified?"qualified":"not qualified")+" · minimum "+p.minimum})]),
          ])),
        ])),
        el("p",{class:"muted",text:"Semantic discovery: "+(r.semantic?.status||"not requested")+" (retrieval only)"}),
        ...(r.semantic?.matches||[]).map(s=>el("div",{component:"plugin-row"},[el("div",{},[el("strong",{text:s.command}),el("p",{class:"muted",text:versionLabel(s)+" · "+s.effect+" · "+(s.callable?"declared callable":"unavailable")+(s.authorizationRequired?" · approval needed before action":"")})])])),
        el("p",{class:"muted",text:"Suggestions aren't an executable workflow. Validate an existing WorkflowHomeSpec plus explicit dependency requirements with composition-preview --spec."}),
      ]):null,
    ]);
  }

  renderStudioWorkspace() {
    const brickPlugins = [...this._installedMeta.values()].filter((p) => p.brickReady).map((p) => p.id);
    const specPreview = this.buildPluginSpecPreview();
    const cliPreview = [
      "total-recall plugin-manager create",
      specPreview.id,
      `--tier ${this._createTier}`,
      `--archetype ${this._createArchetype}`,
      this._createLocalOnly ? "--local-only" : "",
    ].filter(Boolean).join(" ");

    return el("div", { class: "studio-grid" }, [
      this.renderCompositionPanel(),
      el("section", { class: "panel" }, [
        el("h2", { text: "Create Plugin (PluginSpec v1 & 6 Archetypes)" }),
        el("div", { class: "row" }, [
          el("label", {}, [
            "Plugin ID (kebab-case)",
            el("input", { type: "text", value: this._createId, placeholder: "e.g. invoice-sync", oninput: (e) => { this._createId = e.target.value; this.paint(); } }),
          ]),
          el("label", {}, [
            "Tier",
            el("select", { onchange: (e) => { this._createTier = e.target.value; this.paint(); } }, [
              el("option", { value: "open", selected: this._createTier === "open", text: "open (MIT)" }),
              el("option", { value: "commercial", selected: this._createTier === "commercial", text: "commercial (UNLICENSED, private-only)" }),
              el("option", { value: "core", selected: this._createTier === "core", text: "core (Bundled MIT)" }),
            ]),
          ]),
        ]),
        el("div", { class: "row" }, [
          el("label", {}, [
            "Archetype",
            el("select", { onchange: (e) => { this._createArchetype = e.target.value; this.paint(); } },
              ARCHETYPES.map((a) => el("option", { value: a, selected: this._createArchetype === a, text: a }))
            ),
          ]),
          el("label", {}, [
            "Description",
            el("input", { type: "text", value: this._createDescription, placeholder: "What does this plugin own?", oninput: (e) => { this._createDescription = e.target.value; } }),
          ]),
        ]),
        el("div", { class: "row" }, [
          el("label", { class: "inline-check" }, [
            el("input", { type: "checkbox", checked: this._createLocalOnly, onchange: (e) => { this._createLocalOnly = e.target.checked; this.paint(); } }),
            "Local-only (skip GitHub provisioning)",
          ]),
          el("button", { component: "action-button", disabled: this._loading, text: "Create Plugin", onclick: () => this.createPluginAction() }),
        ]),
        el("p", { class: "mono muted", text: cliPreview }),
        el("pre", { component: "detail-box", text: JSON.stringify(specPreview, null, 2) }),
        this._createOutput ? el("pre", { component: "detail-box", text: this._createOutput }) : null,
      ]),

      el("section", { class: "panel" }, [
        el("h2", { text: "Scaffold Standalone App (Multi-Brick Composer)" }),
        el("div", { class: "row" }, [
          el("label", {}, [
            "App Name (kebab-case)",
            el("input", { type: "text", value: this._appName, placeholder: "e.g. billing-portal", oninput: (e) => { this._appName = e.target.value; } }),
          ]),
          el("label", {}, [
            "Template",
            el("select", { onchange: (e) => { this._appTemplate = e.target.value; } },
              APP_TEMPLATES.map((t) => el("option", { value: t, selected: this._appTemplate === t, text: t }))
            ),
          ]),
        ]),
        el("div", { class: "row" }, [
          el("label", {}, [
            "Capability Bricks (comma-separated)",
            el("input", { type: "text", value: this._appBricks, placeholder: "e.g. stripe,payments", oninput: (e) => { this._appBricks = e.target.value; } }),
          ]),
          el("label", {}, [
            "Target Directory (optional / required for --check)",
            el("input", { type: "text", value: this._appDir, placeholder: "/path/to/app", oninput: (e) => { this._appDir = e.target.value; } }),
          ]),
        ]),
        brickPlugins.length
          ? el("div", { class: "row" }, [
              el("span", { class: "muted", text: "Available bricks:" }),
              ...brickPlugins.slice(0, 8).map((id) =>
                el("button", {
                  component: "action-button",
                  "data-variant": "quiet",
                  text: `+ ${id}`,
                  onclick: () => {
                    const current = this._appBricks.split(",").map((s) => s.trim()).filter(Boolean);
                    if (!current.includes(id)) current.push(id);
                    this._appBricks = current.join(",");
                    this.paint();
                  },
                })
              ),
            ])
          : null,
        el("div", { class: "row" }, [
          el("button", { component: "action-button", disabled: this._loading, text: "Scaffold App", onclick: () => this.scaffoldAppAction(false) }),
          el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "Check Brick Drift", onclick: () => this.scaffoldAppAction(true) }),
        ]),
        this._appOutput ? el("pre", { component: "detail-box", text: this._appOutput }) : null,
      ]),
    ]);
  }

  renderAuditsWorkspace(audit) {
    return el("section", { class: "panel" }, [
      el("h2", { text: "Lifecycle, Visibility, Skill, Dependency & Dev Preview Audits" }),
      el("p", { class: "muted", text: "Lifecycle coverage requires browser-eligible operations in page blocks. Explicit terminal-only operations stay in their owning CLI." }),
      el("div", { class: "row" }, [
        el("label", { style: "max-width:260px" }, [
          "Target Plugin (for Lifecycle & Dev Check)",
          el("input", { type: "text", value: this._auditTargetPlugin, placeholder: "plugin-manager", oninput: (e) => { this._auditTargetPlugin = e.target.value; } }),
        ]),
      ]),
      el("div", { class: "row" }, [
        el("button", { component: "action-button", disabled: this._loading, text: "Skill Audit", onclick: () => this.load() }),
        el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "Visibility & PII Audit", onclick: () => this.runVisibilityAudit() }),
        el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "Lifecycle Audit", onclick: () => this.runLifecycleAudit(false) }),
        el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "Audit All Lifecycles", onclick: () => this.runLifecycleAudit(true) }),
        el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "Dependency Audit", onclick: () => this.runDependencyAudit() }),
        el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "Dev Preview Check", onclick: () => this.runDevStaticAudit(false) }),
        el("button", { component: "action-button", "data-variant": "quiet", disabled: this._loading, text: "Check All Home UIs", onclick: () => this.runDevStaticAudit(true) }),
      ]),
      audit ? el("div", {}, [el("h3", { text: "SKILL.md Coverage" }), el("pre", { component: "detail-box", text: JSON.stringify(audit, null, 2) })]) : null,
      this._visAudit ? el("div", { style: "margin-top:12px" }, [el("h3", { text: "Visibility & Commercial IP Audit" }), el("pre", { component: "detail-box", text: this._visAudit })]) : null,
      this._lifeAudit ? el("div", { style: "margin-top:12px" }, [el("h3", { text: "Unified Lifecycle Audit" }), el("pre", { component: "detail-box", text: this._lifeAudit })]) : null,
      this._depAudit ? el("div", { style: "margin-top:12px" }, [el("h3", { text: "Shared Dependency Audit" }), el("pre", { component: "detail-box", text: this._depAudit })]) : null,
      this._devAudit ? el("div", { style: "margin-top:12px" }, [el("h3", { text: "Dev Preview Static & Token Check" }), el("pre", { component: "detail-box", text: this._devAudit })]) : null,
    ]);
  }

  renderNative() {
    const state = this._native || {};
    const ready = state.scope?.status === "ready";
    const glyph = text => el("span", { class: "glyph", "aria-hidden": "true", text });
    const refresh = () => this.tab === "discover" ? this.nativeDiscover() : this.tab === "audits" ? this.nativeAudit() : this.nativeLoad();
    const header = el("header", {}, [
      el("h1", { text: "Plugins" }),
      el("button", { class: "icon-btn", title: "Refresh", "aria-label": "Refresh", disabled: !ready || state.loading, onclick: refresh }, [glyph("↻")]),
    ]);
    if (!ready) {
      this.shadowRoot.replaceChildren(el("style", { text: STYLE }), el("div", {class:"native"}, [
        header, el("div", { class: "notice", role: "status", text: state.scope?.status === "resolving" ? "Connecting…" : "Selected workspace unavailable." })
      ]));
      return;
    }
    const tabs = el("div", { class: "tabs", role: "tablist", "aria-label": "Plugin Manager" },
      [["installed","▦","Installed"],["discover","⌕","Discover"],["compose","◇","Compose"],["audits","✓","Health"]].map(([id, icon, label]) =>
        el("button", { class:"tab", role:"tab", "aria-selected":String(this.tab === id), disabled:state.loading,
          onclick:() => {
            this.tab = id; state.query = ""; state.selected = null;
            if (id === "discover" && !state.report) this.nativeDiscover();
            else if (id === "audits" && !state.audit) this.nativeAudit();
            else this.paint();
          } }, [glyph(icon), el("span",{text:label})])));
    let body;
    const permitted = this.tab === "installed" || this.tab === "discover";
    if (permitted) {
      const plugins = (this.tab === "installed" ? state.plugins : state.report || []);
      const query = state.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const matched = plugins.filter(p => query.every(term => [p.id,p.name,p.description,p.tier,...(p.use_cases || [])].join(" ").toLowerCase().includes(term)));
      const tiles = () => el("div", { class:"tiles" }, matched.map(p =>
        el("button", { class:"tile", onclick:()=> { state.selected=p; this.paint(); },
          "aria-label": "Inspect " + (p.name || p.id) }, [
            glyph(p.bundled ? "▦" : "◇"), el("strong", {text:p.name || p.id}),
            el("small", {text: [p.bundled ? "Bundled" : p.installed ? "Installed" : "Catalog", p.version ? "v"+p.version : ""].filter(Boolean).join(" · ")})
          ])));
      const search = el("input", { type:"search", placeholder:"Find a plugin", "aria-label":"Find a plugin", value:state.query,
        oninput:e=>{ state.query=e.target.value; this.paint(); } });
      const selected = state.selected;
      body = el("section", { class:"summary" }, [
        el("div", { class:"row" }, [search, el("p", { text: matched.length+" plugins" })]),
        selected ? el("section", { class:"panel summary" }, [
          el("div", {class:"row"}, [el("h2",{text:selected.name||selected.id,style:"flex:1"}),el("button",{class:"icon-btn", "aria-label":"Close details",onclick:()=>{state.selected=null;this.paint();}},[glyph("×")])]),
          el("p",{text:selected.description || "No description supplied."}),
          el("p",{text:[selected.id,selected.license,selected.version&&"v"+selected.version].filter(Boolean).join(" · ")}),
          el("details",{},[el("summary",{text:"Capabilities"}),el("ul",{},(selected.subcommands||[]).slice(0,30).map(cmd=>el("li",{text:typeof cmd==="string"?cmd:cmd.name||"Operation"})))]),
          selected.installed ? el("button",{class:"primary",onclick:()=>{this.tab="compose";state.owner=selected.id;state.selected=null;this.paint();}},[glyph("◇")," Preview workflow"]) : null
        ]) : null,
        matched.length ? tiles() : el("p",{text:state.loading?"Loading…":"No matching plugins."})
      ]);
    } else if (this.tab === "compose") {
      const composition = state.composition;
      body = el("section",{class:"panel summary"}, [
        el("h2",{text:"Workflow preview"}),
        el("select",{"aria-label":"Owner plugin",onchange:e=>{state.owner=e.target.value;state.composition=null;this.paint();}},[
          el("option",{value:"",selected:!state.owner,text:"Choose a plugin"}),
          ...state.plugins.map(p=>el("option",{value:p.id,selected:p.id===state.owner,text:p.name||p.id}))
        ]),
        el("button",{class:"primary",disabled:state.loading||!state.owner,onclick:()=>this.nativeCompose(),text:"Preview capabilities"}),
        composition ? el("div",{class:"summary"},[
          el("p",{text:composition.status || "Preview complete"}),
          ...(composition.suggestions||[]).map(profile=>el("details",{},[
            el("summary",{text:profile.label || "Workflow"}),
            el("ul",{},(profile.stages||[]).map(stage=>el("li",{text:[stage.purpose,stage.plugin,stage.status].filter(Boolean).join(" · ")})))
          ])),
          (composition.reuse||[]).length ? el("details",{},[el("summary",{text:"Declared dependencies"}),el("ul",{},composition.reuse.map(r=>el("li",{text:[r.plugin,r.operation,r.status].filter(Boolean).join(" · ")})))]) : null,
          !(composition.suggestions||[]).length && !(composition.reuse||[]).length ? el("p",{text:"No declared workflow profile or dependency references for this owner."}) : null,
          el("p",{text:"Preview only. Run changes in the owning CLI."})
        ]) : null
      ]);
    } else {
      const health = state.audit;
      body = el("section",{class:"panel summary"},[
        el("h2",{text:"Skill coverage"}),
        health ? el("div",{class:"summary"},[
          el("output",{text:health.compliant+" / "+health.total}),
          el("p",{text:(health.staleCount||0)+" needing documentation updates"}),
          (health.missing||[]).length ? el("details",{},[el("summary",{text:"Missing skills"}),el("ul",{},health.missing.map(p=>el("li",{text:p.id||"Unknown"})))]) : null,
          (health.stale||[]).length ? el("details",{},[el("summary",{text:"Documentation to review"}),el("ul",{},health.stale.map(p=>el("li",{text:p.id||"Unknown"})))]) : null
        ]) : el("p",{text:state.loading?"Checking…":"No audit yet."}),
        el("button",{class:"primary",disabled:state.loading,onclick:()=>this.nativeAudit(),text:"Check skills"})
      ]);
    }
    const active = this.shadowRoot.activeElement;
    const filterFocused = active?.getAttribute("aria-label")==="Find a plugin";
    const cursor = filterFocused ? [active.selectionStart, active.selectionEnd] : null;
    this.shadowRoot.replaceChildren(el("style",{text:STYLE}),el("div",{class:"native"},[
      header, tabs, state.error ? el("div",{class:"notice",role:"alert",text:"Unable to complete this read. Retry in the selected workspace."}) : null,
      state.loading ? el("p",{role:"status",text:"Loading…"}) : null, body,
      el("details",{class:"panel"},[el("summary",{text:"Manage plugins"}),el("p",{text:"Install, enable, remove, update and create through the owning CLI. This scoped Home previews and inspects only."})])
    ]));
    if (filterFocused) {
      const replacement=this.shadowRoot.querySelector('input[aria-label="Find a plugin"]');
      replacement?.focus({preventScroll:true});
      try { replacement?.setSelectionRange(...cursor); } catch {}
    }
  }

  paint() {
    if (!this.shadowRoot) return;
    if (this.nativeMode) { this.renderNative(); return; }
    const audit = this._audit;
    const ok = audit && audit.compliant === audit.total && !(audit.staleCount > 0);
    const pillState = this._error ? "bad" : !audit ? "warn" : ok ? "ok" : "warn";
    const driftSuffix = audit?.staleCount > 0 ? ` · ${audit.staleCount} drift` : "";
    const pillText = !audit ? "Loading" : `${audit.compliant}/${audit.total} SKILL.md compliant${driftSuffix}`;

    const header = el("header", {}, [
      el("div", {}, [
        el("h1", { text: "Plugin Manager Studio" }),
        el("p", { class: "muted", text: "Installed health, Model A discovery, PluginSpec v1 & app scaffolding, and lifecycle audits." }),
      ]),
      el("div", { class: "row", style: "margin:0" }, [
        el("span", { component: "status-pill", "data-state": pillState, text: pillText }),
        el("button", { component: "action-button", disabled: this._loading, text: this._loading ? "Working…" : "Refresh inventory", onclick: () => this.runAction("Refresh", "refresh", ["--json"], true) }),
      ]),
    ]);

    const tabs = el("div", { class: "tabs", role: "tablist" }, [
      el("button", { class: "tab", role: "tab", "aria-selected": String(this.tab === "installed"), text: `Installed (${audit?.total ?? "—"})`, onclick: () => { this.tab = "installed"; this.paint(); } }),
      el("button", { class: "tab", role: "tab", "aria-selected": String(this.tab === "discover"), text: "Model A Discovery", onclick: () => { this.tab = "discover"; this.paint(); if (!this._availableText) this.loadDiscover(); } }),
      el("button", { class: "tab", role: "tab", "aria-selected": String(this.tab === "studio"), text: "Create & Scaffold", onclick: () => { this.tab = "studio"; this.paint(); } }),
      el("button", { class: "tab", role: "tab", "aria-selected": String(this.tab === "audits"), text: "Audits & Dev Check", onclick: () => { this.tab = "audits"; this.paint(); } }),
    ]);

    let body;
    if (this.tab === "installed") body = this.renderInstalledWorkspace(audit);
    else if (this.tab === "discover") body = this.renderDiscoverWorkspace();
    else if (this.tab === "studio") body = this.renderStudioWorkspace();
    else body = this.renderAuditsWorkspace(audit);

    this.shadowRoot.replaceChildren(
      el("style", { text: STYLE }),
      header,
      ...(this._error ? [el("div", { component: "notice", "data-tone": "bad", role: "alert", text: this._error })] : []),
      ...(this._notice ? [el("div", { component: "notice", role: "status", text: this._notice })] : []),
      tabs,
      body,
    );
  }
}

if (!customElements.get("tr-plugin-manager-home")) {
  customElements.define("tr-plugin-manager-home", PluginManagerHome);
}
export default PluginManagerHome;
