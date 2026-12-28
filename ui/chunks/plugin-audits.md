---
type: ui-chunk:chunk
plugin: plugin-manager
id: plugin-audits
title: Lifecycle, Visibility, Skill & Dependency Audits
description: Verify SKILL.md compliance, unified lifecycle conformance, 3-tier GitHub repository visibility policies, and shared dependency store migrations.
timestamp: "2026-12-25T22:20:00Z"
intents:
  - audit plugin skills coverage
  - audit plugin lifecycle and conformance
  - audit or update plugin github visibility and commercial privacy
  - audit and migrate shared plugin dependencies
surfaces: [page, right]
panel: home
operations: [dev, audit-skills, audit-lifecycle, audit-visibility, set-visibility, dependency-audit, dependency-migrate, dependency-finalize]
data:
  - "audit-skills:/compliant"
  - "audit-skills:/total"
  - "audit-visibility:/compliant"
---

<section data-design-component="notice" aria-label="Lifecycle, Visibility, Skill and Dependency Audits">
  <h2>Lifecycle, Visibility, Skill &amp; Dependency Audits</h2>
  <p>Verify every installed plugin ships <code>SKILL.md</code>, passes unified lifecycle and SSSS UI conformance, enforces commercial private-repo protections, and shares host dependencies.</p>
</section>
