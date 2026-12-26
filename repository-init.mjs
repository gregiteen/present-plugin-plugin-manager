import path from 'node:path';

// Plugin Manager owns creation intent; Core owns the scaffold and GitHub adapter.
export function supportsManagedLifecycle(help) {
  return typeof help === 'string' && /--managed-lifecycle\s+Require complete SSSS, Project Manager and quality provisioning/.test(help);
}

export function creationArgs(args) {
  if (!args.length || args.includes('--help') || args.includes('-h')) return args.slice();
  const local = args.includes('--local-only');
  if (local && (args.includes('--github') || args.includes('--public'))) {
    throw new Error('--local-only cannot be combined with --github or --public');
  }
  const forwarded = args.filter(arg => arg !== '--local-only' && arg !== '--managed-lifecycle');
  forwarded.push('--managed-lifecycle');
  if (!local && !forwarded.includes('--github')) forwarded.push('--github');
  return forwarded;
}

/** Resume only an installed registered owner. Git owns provider credentials and writes. */
export function resumePrivateArgs(report, pluginId, revision) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(pluginId || '')) throw new Error('Select an exact installed plugin ID');
  if (
    !report ||
    report.pluginId !== pluginId ||
    typeof report.checkout !== 'string' ||
    !report.checks?.brainAndSsss?.ok ||
    !report.checks?.skills?.ok ||
    !report.checks?.projectDocs?.ok
  ) {
    throw new Error('Registered owner lifecycle is not verified');
  }
  const base = path.basename(report.checkout.replace(/\/+$/, ''));
  const exactName = 'tr-plugin-' + pluginId;
  const prefixSuffix = base.startsWith('tr-plugin-') ? base.slice('tr-plugin-'.length) : '';
  const validAlias = /^[a-z0-9][a-z0-9-]*$/.test(prefixSuffix) && pluginId.startsWith(prefixSuffix + '-');
  if (base !== exactName && !validAlias) {
    throw new Error('Owner checkout name does not match plugin ID');
  }
  if (revision !== undefined && !/^[a-f0-9]{64}$/.test(revision)) {
    throw new Error('Supply the reviewed Git provisioning revision');
  }
  return ['git', 'provision-private', base, ...(revision === undefined ? [] : ['--apply', revision]), '--json'];
}
