---
palette:
  background: "#0b1120"
  surface: "#0f172a"
  border: "#334155"
  text: "#e2e8f0"
  muted: "#94a3b8"
  primary: "#3b82f6"
  accent: "#38bdf8"
  success: "#4ade80"
  warning: "#facc15"
  danger: "#f87171"
components:
  status-pill: Compliance and lifecycle status indicator.
  action-button: Primary and quiet buttons with 44px minimum touch target.
  plugin-row: Installed or discoverable plugin row with metadata and actions.
  detail-box: Structured inspection output for plugin info, dependency audit, and chunks.
  notice: Explicit error or status banner.
---
# Plugin Manager Design Tokens

The legacy operational console uses the slate palette above. The scoped Present Home panel uses shared `--ph-*` material and ink tokens, `--glass-radius-card` / `--glass-radius-button` rounded rectangles, soft gray light/dark fallback materials and a distinctive blue accent. Four icon-led tabs lead to searchable installed/catalog tiles, an owner capability preview and skill health. Technical details expand on demand; 44px touch targets and reduced-motion support are built in. The selected scoped host is authoritative: unavailable scopes clear prior data and lifecycle writes remain in the owning CLI. Bounded `overscroll-behavior: contain` applies to both surfaces.
