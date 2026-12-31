import path from 'node:path';
import { loadPluginSpecFile, resolveTierAndArchetype, specToCreateArgs } from './plugin-spec.mjs';

// Plugin Manager owns creation intent; Core owns the scaffold and GitHub adapter.
export function supportsManagedLifecycle(help) {
  return typeof help === 'string' && /--managed-lifecycle\s+Require complete SSSS, Project Manager and quality provisioning/.test(help) && /--managed-branding\s+Generate verified repo-native brand and Home scaffold/.test(help);
}

function readOptionValue(args, flag) {
  const index = args.indexOf(flag);
  if (index === -1) return null;
  const value = args[index + 1];
  if (typeof value !== 'string' || !value.trim() || value.startsWith('-')) {
    throw new Error(`Missing or invalid value for ${flag}`);
  }
  return value.trim();
}

export function creationArgs(args, { readFileSync } = {}) {
  if (!args.length || args.includes('--help') || args.includes('-h')) return args.slice();

  let working = args.slice();
  const specIdx = working.indexOf('--spec');
  if (specIdx !== -1) {
    const specPath = working[specIdx + 1];
    if (typeof specPath !== 'string' || !specPath.trim() || (specPath.startsWith('-') && specPath !== '-')) {
      throw new Error('Missing or invalid value for --spec');
    }
    const spec = loadPluginSpecFile(specPath, readFileSync ? { readFileSync } : undefined);
    const remaining = [...working.slice(0, specIdx), ...working.slice(specIdx + 2)];
    working = [...specToCreateArgs(spec), ...remaining];
  }

  const local = working.includes('--local-only');
  const isPublic = working.includes('--public');
  if (local && (working.includes('--github') || isPublic)) {
    throw new Error('--local-only cannot be combined with --github or --public');
  }

  const tier = readOptionValue(working, '--tier');
  const archetype = readOptionValue(working, '--archetype');
  if (tier || archetype) {
    const resolved = resolveTierAndArchetype({ tier, archetype, isPublic });
    if (resolved.definition?.capability && !working.includes('--capability')) {
      working.push('--capability');
    }
    if (resolved.definition?.withUi && !working.includes('--with-ui')) {
      working.push('--with-ui');
    }
    if (resolved.tier && !tier) {
      working.push('--tier', resolved.tier);
    }
  }

  const forwarded = working.filter(arg => arg !== '--local-only' && arg !== '--managed-lifecycle' && arg !== '--managed-branding');
  forwarded.push('--managed-lifecycle', '--managed-branding');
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
  const matchedPrefix = ['present-plugin-', 'tr-plugin-'].find((p) => base.startsWith(p)) || '';
  const prefixSuffix = matchedPrefix ? base.slice(matchedPrefix.length) : '';
  const normalizedId = pluginId.replace(/^tr-/, '');
  const exactMatch =
    (matchedPrefix !== '' && (prefixSuffix === pluginId || prefixSuffix === normalizedId)) ||
    (pluginId === 'present-home' && (base === 'present-home' || base === 'tr-plugin-vibebrain-remote'));
  const validAlias =
    matchedPrefix !== '' &&
    /^[a-z0-9][a-z0-9-]*$/.test(prefixSuffix) &&
    (pluginId.startsWith(prefixSuffix + '-') || normalizedId.startsWith(prefixSuffix + '-'));
  if (!exactMatch && !validAlias) {
    throw new Error('Owner checkout name does not match plugin ID');
  }
  if (revision !== undefined && !/^[a-f0-9]{64}$/.test(revision)) {
    throw new Error('Supply the reviewed Git provisioning revision');
  }
  return ['git', 'provision-private', base, ...(revision === undefined ? [] : ['--apply', revision]), '--json'];
}
