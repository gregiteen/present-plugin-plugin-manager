---
type: ui-chunk:chunk
plugin: plugin-manager
id: native-home
title: Scoped Plugin Manager Home
description: Inspect the offline inventory, selected installed owner capability preview and minimized skill health.
timestamp: "2026-12-31T15:50:00Z"
intents:
  - inspect scoped plugin inventory
  - preview installed owner capabilities
  - check skill health
surfaces: [page, right]
panel: home
operations: [home-inventory, home-health, home-compose]
data:
  - "home-inventory:/plugins"
  - "home-health:/compliant"
  - "home-health:/total"
---

<section data-design-component="notice" aria-label="Scoped Plugin Manager Home">
  <h2>Plugins</h2>
  <p>Browse the selected workspace offline, preview capabilities for an installed owner, and inspect skill coverage. Lifecycle changes require the owning CLI.</p>
</section>
