/**
 * WRITING-RETENTION-01 — pure policy validation, topological leaf-to-root expiry
 * planning and runtime sweep configuration. No database import, no I/O.
 *
 * Adopted defaults (Ron, 18 December 2026):
 *   - Unsubmitted drafts & tombstoned unsubmitted attempts: 90 fixed 24-hour days
 *   - Submitted writing attempts & assessments:            365 fixed 24-hour days
 *   - Dependencies skipped: mock-bound attempts, queued/running jobs, parents of
 *     any surviving revision child, and rows with future timestamps (> asOf).
 */

export const DEFAULT_DRAFT_RETENTION_DAYS = 90;
export const DEFAULT_SUBMISSION_RETENTION_DAYS = 365;
export const DEFAULT_MAX_OWNERS = 100;
export const DEFAULT_MAX_ATTEMPTS_PER_OWNER = 200;
export const DEFAULT_SWEEP_INTERVAL_MS = 21600000; // 6 hours
export const DEFAULT_SWEEP_INITIAL_DELAY_MS = 300000; // 5 minutes
export const MAX_RETENTION_DAYS = 36500;
export const MAX_BATCH_OWNERS = 1000;
export const MAX_BATCH_ATTEMPTS_PER_OWNER = 1000;

const DAY_MS = 86400000;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const POLICY_KEYS = new Set([
  'asOf', 'draftRetentionDays', 'submissionRetentionDays',
  'maxOwners', 'maxAttemptsPerOwner', 'dryRun',
]);
const VALIDATED_POLICY = Symbol('writing_retention_validated_policy');

export const EXPIRY_COUNT_FIELDS = Object.freeze([
  'evaluatedAttempts',
  'expiredDrafts',
  'expiredTombstonedDrafts',
  'expiredSubmittedAttempts',
  'expiredSubmissions',
  'skippedNotExpired',
  'skippedFutureClock',
  'skippedMockBound',
  'skippedActiveJob',
  'skippedRevisionParent',
  'deferredByLimit',
]);

export const EXPIRY_REMOVAL_STEPS = Object.freeze([
  'provider_attempt_observation',
  'provider_attempt',
  'attempts_unlinked',
  'writing_explanation_head',
  'writing_explanation_representation',
  'usage_ledger',
  'assessments',
  'jobs',
  'drafts',
  'submissions',
  'attempts',
]);

const invalid = (code = 'writing_retention_invalid') => {
  const error = new TypeError(code);
  error.code = code;
  throw error;
};

const demand = (condition, code) => {
  if (!condition) invalid(code);
};

function parseUtcMillis(value, code = 'writing_retention_invalid') {
  demand(typeof value === 'string' && DATE.test(value), code);
  const ms = Date.parse(value);
  demand(Number.isFinite(ms) && new Date(ms).toISOString() === value, code);
  return ms;
}

function boundedInt(value, min, max, code = 'writing_retention_invalid') {
  demand(Number.isSafeInteger(value) && value >= min && value <= max, code);
  return value;
}

export function emptyExpiryCounts() {
  return Object.fromEntries(EXPIRY_COUNT_FIELDS.map((field) => [field, 0]));
}

export function emptyExpiryRemovals() {
  return Object.fromEntries(EXPIRY_REMOVAL_STEPS.map((step) => [step, 0]));
}

export function addExpiryCounts(target, source) {
  for (const field of EXPIRY_COUNT_FIELDS) target[field] += source[field];
  return target;
}

export function addExpiryRemovals(target, source) {
  for (const step of EXPIRY_REMOVAL_STEPS) target[step] += source[step];
  return target;
}

/**
 * Validate and normalise a writing retention policy request.
 * Uses adopted defaults (90d drafts, 365d submissions) when fields are omitted,
 * while strictly refusing unknown keys or out-of-range values.
 */
export function validateRetentionPolicy(input = {}) {
  if (input && typeof input === 'object' && input[VALIDATED_POLICY] === true) return input;
  demand(input !== null && typeof input === 'object' && !Array.isArray(input));
  for (const key of Object.keys(input)) demand(POLICY_KEYS.has(key));
  const asOf = input.asOf === undefined ? new Date().toISOString() : input.asOf;
  const asOfMs = parseUtcMillis(asOf);
  const draftRetentionDays = input.draftRetentionDays === undefined
    ? DEFAULT_DRAFT_RETENTION_DAYS
    : boundedInt(input.draftRetentionDays, 1, MAX_RETENTION_DAYS);
  const submissionRetentionDays = input.submissionRetentionDays === undefined
    ? DEFAULT_SUBMISSION_RETENTION_DAYS
    : boundedInt(input.submissionRetentionDays, 1, MAX_RETENTION_DAYS);
  const maxOwners = input.maxOwners === undefined
    ? DEFAULT_MAX_OWNERS
    : boundedInt(input.maxOwners, 1, MAX_BATCH_OWNERS);
  const maxAttemptsPerOwner = input.maxAttemptsPerOwner === undefined
    ? DEFAULT_MAX_ATTEMPTS_PER_OWNER
    : boundedInt(input.maxAttemptsPerOwner, 1, MAX_BATCH_ATTEMPTS_PER_OWNER);
  const dryRun = input.dryRun === undefined ? false : input.dryRun;
  demand(typeof dryRun === 'boolean');
  const draftCutoffMs = asOfMs - draftRetentionDays * DAY_MS;
  const submissionCutoffMs = asOfMs - submissionRetentionDays * DAY_MS;
  const draftCutoffIso = new Date(draftCutoffMs).toISOString();
  const submissionCutoffIso = new Date(submissionCutoffMs).toISOString();
  demand(DATE.test(draftCutoffIso) && DATE.test(submissionCutoffIso));
  return Object.freeze({
    [VALIDATED_POLICY]: true,
    asOf,
    asOfMs,
    draftRetentionDays,
    submissionRetentionDays,
    draftCutoffMs,
    submissionCutoffMs,
    draftCutoffIso,
    submissionCutoffIso,
    maxOwners,
    maxAttemptsPerOwner,
    dryRun,
  });
}

function parseEnvInt(env, key, fallback, min, max) {
  if (!Object.hasOwn(env, key) || env[key] === undefined || env[key] === '') return fallback;
  const raw = String(env[key]);
  demand(/^(0|[1-9][0-9]*)$/.test(raw), 'writing_retention_config_invalid');
  const parsed = Number(raw);
  return boundedInt(parsed, min, max, 'writing_retention_config_invalid');
}

/** Parse optional environment configuration for the hosted background sweep. */
export function readRetentionSweepConfig(env = {}) {
  demand(env !== null && typeof env === 'object' && !Array.isArray(env), 'writing_retention_config_invalid');
  const flag = Object.hasOwn(env, 'HATOVE_WRITING_RETENTION_SWEEP') && env.HATOVE_WRITING_RETENTION_SWEEP !== undefined && env.HATOVE_WRITING_RETENTION_SWEEP !== ''
    ? String(env.HATOVE_WRITING_RETENTION_SWEEP)
    : '1';
  demand(flag === '0' || flag === '1', 'writing_retention_config_invalid');
  return Object.freeze({
    enabled: flag === '1',
    intervalMs: parseEnvInt(env, 'HATOVE_WRITING_RETENTION_INTERVAL_MS', DEFAULT_SWEEP_INTERVAL_MS, 50, 86400000),
    initialDelayMs: parseEnvInt(env, 'HATOVE_WRITING_RETENTION_INITIAL_DELAY_MS', DEFAULT_SWEEP_INITIAL_DELAY_MS, 0, 86400000),
    draftRetentionDays: parseEnvInt(env, 'HATOVE_WRITING_RETENTION_DRAFT_DAYS', DEFAULT_DRAFT_RETENTION_DAYS, 1, MAX_RETENTION_DAYS),
    submissionRetentionDays: parseEnvInt(env, 'HATOVE_WRITING_RETENTION_SUBMISSION_DAYS', DEFAULT_SUBMISSION_RETENTION_DAYS, 1, MAX_RETENTION_DAYS),
    maxOwners: parseEnvInt(env, 'HATOVE_WRITING_RETENTION_MAX_OWNERS', DEFAULT_MAX_OWNERS, 1, MAX_BATCH_OWNERS),
    maxAttemptsPerOwner: parseEnvInt(env, 'HATOVE_WRITING_RETENTION_MAX_ATTEMPTS_PER_OWNER', DEFAULT_MAX_ATTEMPTS_PER_OWNER, 1, MAX_BATCH_ATTEMPTS_PER_OWNER),
  });
}

function validateAttemptSnapshot(row) {
  demand(row !== null && typeof row === 'object' && !Array.isArray(row));
  demand(typeof row.id === 'string' && UUID.test(row.id));
  const createdAtMs = parseUtcMillis(row.createdAt);
  const deletedAtMs = row.deletedAt === null ? null : parseUtcMillis(row.deletedAt);
  demand(row.parentSubmissionId === null || (typeof row.parentSubmissionId === 'string' && UUID.test(row.parentSubmissionId)));
  demand(typeof row.hasDraft === 'boolean');
  const draftUpdatedAtMs = row.draftUpdatedAt === null ? null : parseUtcMillis(row.draftUpdatedAt);
  demand(typeof row.mockBound === 'boolean');
  demand(Number.isSafeInteger(row.activeJobs) && row.activeJobs >= 0);
  demand(Array.isArray(row.submissions));
  const submissions = row.submissions.map((sub) => {
    demand(sub !== null && typeof sub === 'object' && !Array.isArray(sub));
    demand(typeof sub.id === 'string' && UUID.test(sub.id));
    return { id: sub.id, createdAtMs: parseUtcMillis(sub.createdAt) };
  });
  return {
    id: row.id,
    createdAtMs,
    deletedAtMs,
    parentSubmissionId: row.parentSubmissionId,
    hasDraft: row.hasDraft,
    draftUpdatedAtMs,
    mockBound: row.mockBound,
    activeJobs: row.activeJobs,
    submissions,
  };
}

/**
 * Compute the exact leaf-to-root set of writing attempts eligible for expiry for one owner.
 *
 * Invariant: no returned attempt has a surviving revision child, an active grading job,
 * a mock_writing attachment, or a clock newer than its applicable retention cutoff.
 * Truncating at `policy.maxAttemptsPerOwner` always keeps the remaining graph FK-valid.
 */
export function planOwnerWritingExpiry(attempts, policyInput = {}) {
  demand(Array.isArray(attempts));
  const policy = validateRetentionPolicy(policyInput);
  const counts = emptyExpiryCounts();
  counts.evaluatedAttempts = attempts.length;

  const seenAttempt = new Set();
  const seenSubmission = new Set();
  const nodes = new Map();
  const submissionToAttempt = new Map();

  for (const raw of attempts) {
    const node = validateAttemptSnapshot(raw);
    demand(!seenAttempt.has(node.id));
    seenAttempt.add(node.id);
    for (const sub of node.submissions) {
      demand(!seenSubmission.has(sub.id));
      seenSubmission.add(sub.id);
      submissionToAttempt.set(sub.id, node.id);
    }

    let kind = null;
    let clockMs = null;
    let cutoffMs = null;
    if (node.submissions.length > 0) {
      kind = 'submitted';
      clockMs = Math.max(...node.submissions.map((sub) => sub.createdAtMs));
      cutoffMs = policy.submissionCutoffMs;
    } else if (node.hasDraft) {
      kind = 'draft';
      clockMs = node.draftUpdatedAtMs ?? node.createdAtMs;
      cutoffMs = policy.draftCutoffMs;
    } else if (node.deletedAtMs !== null) {
      kind = 'tombstoned_draft';
      clockMs = node.deletedAtMs;
      cutoffMs = policy.draftCutoffMs;
    }

    let intrinsicallyEligible = false;
    if (kind === null || clockMs === null) {
      counts.skippedNotExpired += 1;
    } else if (clockMs > policy.asOfMs) {
      counts.skippedFutureClock += 1;
    } else if (clockMs > cutoffMs) {
      counts.skippedNotExpired += 1;
    } else if (node.mockBound) {
      counts.skippedMockBound += 1;
    } else if (node.activeJobs > 0) {
      counts.skippedActiveJob += 1;
    } else {
      intrinsicallyEligible = true;
    }

    nodes.set(node.id, { ...node, kind, clockMs, intrinsicallyEligible, children: new Set() });
  }

  // Link direct revision children (child.parentSubmissionId -> parent attempt).
  for (const node of nodes.values()) {
    if (!node.parentSubmissionId) continue;
    const parentAttemptId = submissionToAttempt.get(node.parentSubmissionId);
    if (parentAttemptId) {
      nodes.get(parentAttemptId).children.add(node.id);
    }
  }

  // Leaf-to-root peel: an attempt can only be selected once every direct child is selected.
  const selectedIds = [];
  const selectedSet = new Set();
  const remainingChildren = new Map();
  for (const [id, node] of nodes.entries()) {
    remainingChildren.set(id, node.children.size);
  }

  while (selectedIds.length < policy.maxAttemptsPerOwner) {
    const ready = [];
    for (const node of nodes.values()) {
      if (!node.intrinsicallyEligible || selectedSet.has(node.id)) continue;
      if (remainingChildren.get(node.id) === 0) ready.push(node);
    }
    if (!ready.length) break;
    ready.sort((a, b) => (a.clockMs - b.clockMs) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const next = ready[0];
    selectedSet.add(next.id);
    selectedIds.push(next.id);

    if (next.kind === 'draft') counts.expiredDrafts += 1;
    else if (next.kind === 'tombstoned_draft') counts.expiredTombstonedDrafts += 1;
    else if (next.kind === 'submitted') {
      counts.expiredSubmittedAttempts += 1;
      counts.expiredSubmissions += next.submissions.length;
    }

    if (next.parentSubmissionId) {
      const parentAttemptId = submissionToAttempt.get(next.parentSubmissionId);
      if (parentAttemptId && parentAttemptId !== next.id) {
        remainingChildren.set(parentAttemptId, remainingChildren.get(parentAttemptId) - 1);
      }
    }
  }

  for (const node of nodes.values()) {
    if (!node.intrinsicallyEligible || selectedSet.has(node.id)) continue;
    if (remainingChildren.get(node.id) > 0) counts.skippedRevisionParent += 1;
    else counts.deferredByLimit += 1;
  }

  const submissionIds = [];
  for (const attemptId of selectedIds) {
    const node = nodes.get(attemptId);
    for (const sub of node.submissions) submissionIds.push(sub.id);
  }

  return {
    attemptIds: selectedIds,
    submissionIds,
    counts,
    truncated: counts.deferredByLimit > 0,
  };
}
