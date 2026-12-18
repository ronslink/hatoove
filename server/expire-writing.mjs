#!/usr/bin/env node
/**
 * WRITING-RETENTION-01 — bounded writing retention expiry CLI.
 * Connects exclusively as the restricted `deletion` role; never logs owner IDs,
 * learner writing text, emails or database credentials.
 */
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_DRAFT_RETENTION_DAYS,
  DEFAULT_MAX_ATTEMPTS_PER_OWNER,
  DEFAULT_MAX_OWNERS,
  DEFAULT_SUBMISSION_RETENTION_DAYS,
  validateRetentionPolicy,
} from './writing-retention.mjs';

const USAGE = `Usage: node server/expire-writing.mjs [options]
Expires standalone unsubmitted drafts (default ${DEFAULT_DRAFT_RETENTION_DAYS}d since last save) and submitted writing (default ${DEFAULT_SUBMISSION_RETENTION_DAYS}d since submission).
Connects only as the restricted deletion role. Requires OWNAPI_PG_DATABASE and OWNAPI_PG_USER.
Options:
  --help                           Print this usage text and exit 0
  --once                           Run one bounded sweep and exit (default)
  --dry-run                        Report exact aggregate counts without deleting rows
  --interval=<ms>                  Repeat sweeps every <ms> (1..2147483647)
  --max-iterations=<n>             Stop after <n> iterations when using --interval
  --as-of=<UTC ISO ms>             Explicit UTC reference clock ending in .sssZ
  --draft-days=<n>                 Unsubmitted draft retention period in fixed 24h days (1..36500)
  --submission-days=<n>            Submitted writing retention period in fixed 24h days (1..36500)
  --max-owners=<n>                 Maximum candidate owners scanned per sweep (1..1000)
  --max-attempts-per-owner=<n>     Maximum expired attempts deleted per owner per sweep (1..1000)`;

const failArgs = () => {
  const error = new TypeError('writing_retention_arguments_invalid');
  error.code = 'writing_retention_arguments_invalid';
  throw error;
};

export function parseExpireWritingArguments(argv) {
  const result = {
    help: false,
    once: false,
    dryRun: false,
    intervalMs: null,
    maxIterations: null,
    asOf: undefined,
    draftRetentionDays: DEFAULT_DRAFT_RETENTION_DAYS,
    submissionRetentionDays: DEFAULT_SUBMISSION_RETENTION_DAYS,
    maxOwners: DEFAULT_MAX_OWNERS,
    maxAttemptsPerOwner: DEFAULT_MAX_ATTEMPTS_PER_OWNER,
  };
  const seen = new Set();
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      if (seen.has('help')) failArgs();
      seen.add('help');
      result.help = true;
      continue;
    }
    if (arg === '--once') {
      if (seen.has('once')) failArgs();
      seen.add('once');
      result.once = true;
      continue;
    }
    if (arg === '--dry-run') {
      if (seen.has('dry-run')) failArgs();
      seen.add('dry-run');
      result.dryRun = true;
      continue;
    }
    const asOfMatch = /^--as-of=(.+)$/.exec(arg);
    if (asOfMatch) {
      if (seen.has('as-of')) failArgs();
      seen.add('as-of');
      result.asOf = asOfMatch[1];
      continue;
    }
    const intMatch = /^--(interval|max-iterations|draft-days|submission-days|max-owners|max-attempts-per-owner)=(\d+)$/.exec(arg);
    if (!intMatch || seen.has(intMatch[1])) failArgs();
    seen.add(intMatch[1]);
    const value = Number(intMatch[2]);
    if (!Number.isSafeInteger(value) || value < 1) failArgs();
    if (intMatch[1] === 'interval') {
      if (value > 2147483647) failArgs();
      result.intervalMs = value;
    } else if (intMatch[1] === 'max-iterations') {
      result.maxIterations = value;
    } else if (intMatch[1] === 'draft-days') {
      result.draftRetentionDays = value;
    } else if (intMatch[1] === 'submission-days') {
      result.submissionRetentionDays = value;
    } else if (intMatch[1] === 'max-owners') {
      result.maxOwners = value;
    } else if (intMatch[1] === 'max-attempts-per-owner') {
      result.maxAttemptsPerOwner = value;
    }
  }
  if (result.help) {
    if (seen.size > 1) failArgs();
    return result;
  }
  if (result.once && result.intervalMs !== null) failArgs();
  if (result.once && result.maxIterations !== null) failArgs();
  if (result.intervalMs === null && result.maxIterations !== null) failArgs();
  if (result.intervalMs !== null && result.asOf !== undefined) failArgs();
  // Validate policy ranges/timestamps eagerly without touching the database.
  try {
    validateRetentionPolicy({
      ...(result.asOf === undefined ? {} : { asOf: result.asOf }),
      draftRetentionDays: result.draftRetentionDays,
      submissionRetentionDays: result.submissionRetentionDays,
      maxOwners: result.maxOwners,
      maxAttemptsPerOwner: result.maxAttemptsPerOwner,
      dryRun: result.dryRun,
    });
  } catch {
    failArgs();
  }
  return result;
}

const emitError = (code) => console.error(JSON.stringify({ event: 'writing_retention_error', code }));

export async function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseExpireWritingArguments(argv);
  } catch {
    emitError('writing_retention_arguments_invalid');
    return 2;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }

  let config, pool, engine;
  let exit = 0;
  let stopping = false;
  let cancelSleep = null;

  try {
    if (!process.env.OWNAPI_PG_DATABASE || !process.env.OWNAPI_PG_USER) throw new Error();
    const { persistentConfig, persistentRolePool } = await import('./owned-postgres/provision.mjs');
    const { createPostgresWritingRetention } = await import('./owned-postgres/writing-retention.mjs');
    config = persistentConfig();
    pool = persistentRolePool(config, 'deletion', { max: 1 });
    pool.on('error', () => {
      emitError('writing_retention_iteration_failed');
      exit = 1;
      stopping = true;
      cancelSleep?.();
    });
    engine = createPostgresWritingRetention({ pool });
  } catch {
    if (pool) await pool.end().catch(() => {});
    emitError('writing_retention_configuration_invalid');
    return 2;
  }

  const stop = (signal) => {
    stopping = true;
    console.log(JSON.stringify({ event: 'writing_retention_stopping', signal }));
    cancelSleep?.();
  };
  const onInt = () => stop('SIGINT');
  const onTerm = () => stop('SIGTERM');
  process.on('SIGINT', onInt);
  process.on('SIGTERM', onTerm);

  const iterations = options.intervalMs === null ? 1 : (options.maxIterations ?? Infinity);
  try {
    for (let n = 0; !stopping && n < iterations; n++) {
      const summary = await engine.runSweep({
        ...(options.asOf === undefined ? {} : { asOf: options.asOf }),
        draftRetentionDays: options.draftRetentionDays,
        submissionRetentionDays: options.submissionRetentionDays,
        maxOwners: options.maxOwners,
        maxAttemptsPerOwner: options.maxAttemptsPerOwner,
        dryRun: options.dryRun,
      });
      console.log(JSON.stringify({ event: 'writing_retention_completed', ...summary }));
      if (!stopping && options.intervalMs !== null && n + 1 < iterations) {
        await new Promise((resolve) => {
          const timer = setTimeout(() => { cancelSleep = null; resolve(); }, options.intervalMs);
          cancelSleep = () => { clearTimeout(timer); cancelSleep = null; resolve(); };
        });
      }
    }
  } catch {
    emitError('writing_retention_iteration_failed');
    exit = 1;
  } finally {
    process.removeListener('SIGINT', onInt);
    process.removeListener('SIGTERM', onTerm);
    cancelSleep?.();
    try { await pool.end(); } catch { emitError('writing_retention_cleanup_failed'); exit = 1; }
  }
  return exit;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => { process.exitCode = code; }, () => { emitError('writing_retention_initialization_failed'); process.exitCode = 1; });
}
