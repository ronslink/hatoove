/**
 * WRITING-RETENTION-01 — PostgreSQL hard-deletion expiry engine and bounded
 * background scheduler running exclusively over the restricted `__DELETION__` role.
 *
 * Lock order matches `adapter.mjs` and `deleteAccount()`:
 *   1. `lockMockOwner(client, ownerId)` (`pg_advisory_xact_lock(hashtextextended(ownerId, 7352))`)
 *   2. `SELECT 1 FROM entitlements WHERE owner_id = $1 ORDER BY exam_id FOR UPDATE`
 *
 * Every eligibility rule is re-evaluated inside the owner lock under FORCE RLS before
 * any row is deleted, and a pre-COMMIT read-back proves zero rows remain for the
 * expired attempt/submission IDs. Entitlements, payments, mock runs and account rows
 * are never modified.
 */

import { lockMockOwner } from './mock-runs.mjs';
import {
  addExpiryCounts,
  addExpiryRemovals,
  emptyExpiryCounts,
  emptyExpiryRemovals,
  planOwnerWritingExpiry,
  readRetentionSweepConfig,
  validateRetentionPolicy,
} from '../writing-retention.mjs';

const OWNER_RE = /^[A-Za-z0-9][A-Za-z0-9_.:@-]{0,127}$/;

/** Exact FK-safe deletion order for a bounded set of expired writing attempts/submissions. */
export const WRITING_EXPIRY_STEPS = Object.freeze([
  ['provider_attempt_observation', 'submissions', 'DELETE FROM provider_attempt_observation WHERE owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['provider_attempt', 'submissions', 'DELETE FROM provider_attempt WHERE owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['attempts_unlinked', 'attempts', 'UPDATE attempts SET parent_submission_id = NULL WHERE owner_id = $1 AND id = ANY($2::uuid[]) AND parent_submission_id IS NOT NULL'],
  ['writing_explanation_head', 'submissions', 'DELETE FROM writing_explanation_head WHERE owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['writing_explanation_representation', 'submissions', 'DELETE FROM writing_explanation_representation WHERE owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['usage_ledger', 'submissions', 'DELETE FROM usage_ledger WHERE owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['assessments', 'submissions', 'DELETE FROM assessments WHERE owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['jobs', 'submissions', 'DELETE FROM jobs WHERE owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['drafts', 'drafts_only', 'DELETE FROM drafts WHERE attempt_id = ANY($1::uuid[])'],
  ['submissions', 'submissions', 'DELETE FROM submissions WHERE owner_id = $1 AND id = ANY($2::uuid[])'],
  ['attempts', 'attempts', 'DELETE FROM attempts WHERE owner_id = $1 AND id = ANY($2::uuid[])'],
].map((step) => Object.freeze(step)));

/** Pre-COMMIT read-back targets proving every deleted writing row is absent. */
export const WRITING_EXPIRY_VERIFY_TABLES = Object.freeze([
  ['provider_attempt_observation', 'submissions', 'owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['provider_attempt', 'submissions', 'owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['writing_explanation_head', 'submissions', 'owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['writing_explanation_representation', 'submissions', 'owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['usage_ledger', 'submissions', 'owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['assessments', 'submissions', 'owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['jobs', 'submissions', 'owner_id = $1 AND submission_id = ANY($2::uuid[])'],
  ['drafts', 'drafts_only', 'attempt_id = ANY($1::uuid[])'],
  ['submissions', 'submissions', 'owner_id = $1 AND id = ANY($2::uuid[])'],
  ['attempts', 'attempts', 'owner_id = $1 AND id = ANY($2::uuid[])'],
].map((entry) => Object.freeze(entry)));

const toIso = (value) => (value instanceof Date ? value.toISOString() : value === null || value === undefined ? null : new Date(value).toISOString());

async function loadOwnerWritingGraph(client, ownerId) {
  const attemptRows = (await client.query(`
    SELECT
      a.id,
      a.created_at,
      a.deleted_at,
      a.parent_submission_id,
      (d.attempt_id IS NOT NULL) AS has_draft,
      d.updated_at AS draft_updated_at,
      EXISTS (SELECT 1 FROM mock_writing w WHERE w.attempt_id = a.id AND w.owner_id = a.owner_id) AS mock_bound
    FROM attempts a
    LEFT JOIN drafts d ON d.attempt_id = a.id
    WHERE a.owner_id = $1
    ORDER BY a.created_at ASC, a.id ASC`, [ownerId])).rows;

  if (!attemptRows.length) return [];

  const submissionRows = (await client.query(`
    SELECT
      s.id,
      s.attempt_id,
      s.created_at,
      EXISTS (
        SELECT 1 FROM jobs j
        WHERE j.submission_id = s.id AND j.owner_id = s.owner_id
          AND j.status IN ('queued', 'running')
      ) AS has_active_job
    FROM submissions s
    WHERE s.owner_id = $1
    ORDER BY s.created_at ASC, s.id ASC`, [ownerId])).rows;

  const byAttempt = new Map();
  for (const row of attemptRows) {
    byAttempt.set(row.id, {
      id: row.id,
      createdAt: toIso(row.created_at),
      deletedAt: toIso(row.deleted_at),
      parentSubmissionId: row.parent_submission_id ?? null,
      hasDraft: Boolean(row.has_draft),
      draftUpdatedAt: toIso(row.draft_updated_at),
      mockBound: Boolean(row.mock_bound),
      activeJobs: 0,
      submissions: [],
    });
  }
  for (const sub of submissionRows) {
    const attempt = byAttempt.get(sub.attempt_id);
    if (!attempt) continue;
    attempt.submissions.push({ id: sub.id, createdAt: toIso(sub.created_at) });
    if (sub.has_active_job) attempt.activeJobs += 1;
  }
  return [...byAttempt.values()];
}

/**
 * Create the PostgreSQL writing-retention expiry port over the restricted deletion pool.
 * @param {{pool: object, afterStep?: (index: number, name: string, client: object) => (void|Promise<void>)}} options
 */
export function createPostgresWritingRetention({ pool, afterStep } = {}) {
  if (!pool || typeof pool.connect !== 'function' || typeof pool.query !== 'function') {
    throw new TypeError('createPostgresWritingRetention requires a pg Pool');
  }
  const hook = typeof afterStep === 'function' ? afterStep : null;

  async function expireOwner(ownerId, policyInput = {}) {
    if (typeof ownerId !== 'string' || !OWNER_RE.test(ownerId)) {
      const error = new TypeError('writing_retention_invalid');
      error.code = 'writing_retention_invalid';
      throw error;
    }
    const policy = validateRetentionPolicy(policyInput);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('hatoove.owner_id', $1, true)", [ownerId]);
      await lockMockOwner(client, ownerId);
      await client.query('SELECT 1 FROM entitlements WHERE owner_id = $1 ORDER BY exam_id FOR UPDATE', [ownerId]);

      const graph = await loadOwnerWritingGraph(client, ownerId);
      const plan = planOwnerWritingExpiry(graph, policy);
      const removed = emptyExpiryRemovals();

      if (policy.dryRun || plan.attemptIds.length === 0) {
        await client.query(policy.dryRun ? 'ROLLBACK' : 'COMMIT');
        return {
          dryRun: policy.dryRun,
          expired: false,
          verifiedAbsent: true,
          counts: plan.counts,
          removed,
          truncated: plan.truncated,
        };
      }

      await client.query("SELECT set_config('hatoove.deleting_attempts', $1, true)", [plan.attemptIds.join(',')]);

      for (const [index, [name, bind, sql]] of WRITING_EXPIRY_STEPS.entries()) {
        if (bind === 'submissions') {
          removed[name] = plan.submissionIds.length
            ? (await client.query(sql, [ownerId, plan.submissionIds])).rowCount
            : 0;
        } else if (bind === 'drafts_only') {
          removed[name] = (await client.query(sql, [plan.attemptIds])).rowCount;
        } else {
          removed[name] = (await client.query(sql, [ownerId, plan.attemptIds])).rowCount;
        }
        if (hook) await hook(index + 1, name, client);
      }

      for (const [table, bind, predicate] of WRITING_EXPIRY_VERIFY_TABLES) {
        if (bind === 'submissions' && !plan.submissionIds.length) continue;
        const params = bind === 'drafts_only'
          ? [plan.attemptIds]
          : bind === 'submissions'
            ? [ownerId, plan.submissionIds]
            : [ownerId, plan.attemptIds];
        const left = (await client.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${predicate}`, params)).rows[0].n;
        if (left !== 0) throw new Error(`writing expiry left ${left} row(s) in ${table}`);
      }

      await client.query('COMMIT');
      return {
        dryRun: false,
        expired: true,
        verifiedAbsent: true,
        counts: plan.counts,
        removed,
        truncated: plan.truncated,
      };
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
      throw error;
    } finally {
      client.release();
    }
  }

  async function runSweep(policyInput = {}) {
    const policy = validateRetentionPolicy(policyInput);
    const candidates = (await pool.query(
      'SELECT owner_id FROM find_expired_writing_owners($1::timestamptz, $2::integer, $3::integer, $4::integer)',
      [policy.asOf, policy.draftRetentionDays, policy.submissionRetentionDays, policy.maxOwners],
    )).rows.map((row) => row.owner_id);

    const counts = emptyExpiryCounts();
    const removed = emptyExpiryRemovals();
    let ownersWithDeletions = 0;
    let ownersTruncated = 0;

    for (const ownerId of candidates) {
      const outcome = await expireOwner(ownerId, policy);
      addExpiryCounts(counts, outcome.counts);
      addExpiryRemovals(removed, outcome.removed);
      if (outcome.expired) ownersWithDeletions += 1;
      if (outcome.truncated) ownersTruncated += 1;
    }

    return {
      schemaVersion: 1,
      purpose: 'writing-retention-expiry',
      asOf: policy.asOf,
      dryRun: policy.dryRun,
      policy: {
        draftRetentionDays: policy.draftRetentionDays,
        submissionRetentionDays: policy.submissionRetentionDays,
        maxOwners: policy.maxOwners,
        maxAttemptsPerOwner: policy.maxAttemptsPerOwner,
      },
      ownersScanned: candidates.length,
      ownersWithDeletions,
      ownersTruncated,
      counts,
      removed,
      verifiedAbsent: true,
      moreOwnersPossible: candidates.length === policy.maxOwners,
    };
  }

  return Object.freeze({ expireOwner, runSweep });
}

/**
 * Start a non-overlapping, unref'd periodic retention sweep on the hosted runtime's
 * existing restricted deletion pool. Cancels cleanly on `stop()`.
 */
export function createWritingRetentionScheduler({
  pool,
  env = process.env,
  now = () => new Date().toISOString(),
  log = (line) => console.log(line),
  logError = (line) => console.error(line),
} = {}) {
  const config = readRetentionSweepConfig(env);
  if (!config.enabled) {
    return Object.freeze({ enabled: false, config, stop: async () => {} });
  }
  const engine = createPostgresWritingRetention({ pool });
  let timer = null;
  let stopped = false;
  let inFlight = null;

  const scheduleNext = (delayMs) => {
    if (stopped) return;
    timer = setTimeout(() => {
      timer = null;
      if (stopped) return;
      inFlight = (async () => {
        try {
          const summary = await engine.runSweep({
            asOf: now(),
            draftRetentionDays: config.draftRetentionDays,
            submissionRetentionDays: config.submissionRetentionDays,
            maxOwners: config.maxOwners,
            maxAttemptsPerOwner: config.maxAttemptsPerOwner,
            dryRun: false,
          });
          if (summary.ownersScanned > 0 || summary.removed.attempts > 0) {
            log(JSON.stringify({ event: 'writing_retention_sweep', ...summary }));
          }
        } catch {
          logError(JSON.stringify({ event: 'writing_retention_error', code: 'writing_retention_sweep_failed' }));
        } finally {
          inFlight = null;
          scheduleNext(config.intervalMs);
        }
      })();
    }, delayMs);
    if (typeof timer.unref === 'function') timer.unref();
  };

  scheduleNext(config.initialDelayMs);

  return Object.freeze({
    enabled: true,
    config,
    async stop() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (inFlight) await inFlight.catch(() => {});
    },
  });
}
