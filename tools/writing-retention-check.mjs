#!/usr/bin/env node
/**
 * WRITING-RETENTION-01 — offline pure policy, topological leaf-to-root planner,
 * scheduler configuration and CLI argument/boundary checks. No database required.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_DRAFT_RETENTION_DAYS,
  DEFAULT_SUBMISSION_RETENTION_DAYS,
  DEFAULT_SWEEP_INITIAL_DELAY_MS,
  DEFAULT_SWEEP_INTERVAL_MS,
  planOwnerWritingExpiry,
  readRetentionSweepConfig,
  validateRetentionPolicy,
} from '../server/writing-retention.mjs';
import { parseExpireWritingArguments } from '../server/expire-writing.mjs';

const AS_OF = '2026-12-18T12:00:00.000Z';
const DAY_MS = 86400000;
const ago = (ms) => new Date(Date.parse(AS_OF) - ms).toISOString();
const daysAgo = (days, deltaMs = 0) => ago(days * DAY_MS - deltaMs);

const makeAttempt = (overrides = {}) => ({
  id: randomUUID(),
  createdAt: daysAgo(120),
  deletedAt: null,
  parentSubmissionId: null,
  hasDraft: true,
  draftUpdatedAt: daysAgo(120),
  mockBound: false,
  activeJobs: 0,
  submissions: [],
  ...overrides,
});

// 1. Adopted defaults (90d drafts, 365d submissions) and inclusive boundaries.
const defaultPolicy = validateRetentionPolicy({ asOf: AS_OF });
assert.equal(defaultPolicy.draftRetentionDays, 90);
assert.equal(defaultPolicy.submissionRetentionDays, 365);
assert.equal(defaultPolicy.draftCutoffIso, daysAgo(90));
assert.equal(defaultPolicy.submissionCutoffIso, daysAgo(365));
assert.equal(defaultPolicy.dryRun, false);
assert.equal(validateRetentionPolicy(defaultPolicy), defaultPolicy, 'already-validated policy passes through idempotently');

const exactDraft = makeAttempt({ draftUpdatedAt: daysAgo(90, 0) });
const newerDraft = makeAttempt({ draftUpdatedAt: daysAgo(90, 1) }); // 1ms inside retention window
const savedOldDraft = makeAttempt({ createdAt: daysAgo(150), draftUpdatedAt: daysAgo(10) }); // save reset clock
const pre0065Draft = makeAttempt({ createdAt: daysAgo(90, 0), draftUpdatedAt: null }); // null falls back to createdAt
const pre0065Fresh = makeAttempt({ createdAt: daysAgo(89), draftUpdatedAt: null });
const futureDraft = makeAttempt({ createdAt: daysAgo(0, 1), draftUpdatedAt: daysAgo(0, 1) });
const tombstonedOld = makeAttempt({ hasDraft: false, draftUpdatedAt: null, createdAt: daysAgo(120), deletedAt: daysAgo(90, 0) });
const tombstonedFresh = makeAttempt({ hasDraft: false, draftUpdatedAt: null, createdAt: daysAgo(120), deletedAt: daysAgo(89) });
const mockDraft = makeAttempt({ draftUpdatedAt: daysAgo(200), mockBound: true });

const expiredSubId = randomUUID();
const expiredSubmitted = makeAttempt({
  createdAt: daysAgo(400),
  draftUpdatedAt: daysAgo(400),
  submissions: [{ id: expiredSubId, createdAt: daysAgo(365, 0) }],
});
const freshSubmitted = makeAttempt({
  createdAt: daysAgo(400),
  draftUpdatedAt: daysAgo(400),
  submissions: [{ id: randomUUID(), createdAt: daysAgo(365, 1) }],
});
const tombstonedSubmitted = makeAttempt({
  createdAt: daysAgo(200),
  deletedAt: daysAgo(190),
  hasDraft: false,
  draftUpdatedAt: null,
  submissions: [{ id: randomUUID(), createdAt: daysAgo(180) }], // >90d draft cutoff but <365d submission cutoff
});
const activeJobSubmitted = makeAttempt({
  createdAt: daysAgo(500),
  draftUpdatedAt: daysAgo(500),
  activeJobs: 1,
  submissions: [{ id: randomUUID(), createdAt: daysAgo(450) }],
});
const mockSubmitted = makeAttempt({
  createdAt: daysAgo(500),
  draftUpdatedAt: daysAgo(500),
  mockBound: true,
  submissions: [{ id: randomUUID(), createdAt: daysAgo(450) }],
});

const basicPlan = planOwnerWritingExpiry([
  exactDraft, newerDraft, savedOldDraft, pre0065Draft, pre0065Fresh, futureDraft,
  tombstonedOld, tombstonedFresh, mockDraft,
  expiredSubmitted, freshSubmitted, tombstonedSubmitted, activeJobSubmitted, mockSubmitted,
], { asOf: AS_OF });

assert.deepEqual(
  new Set(basicPlan.attemptIds),
  new Set([exactDraft.id, pre0065Draft.id, tombstonedOld.id, expiredSubmitted.id]),
);
assert.deepEqual(basicPlan.submissionIds, [expiredSubId]);
assert.deepEqual(basicPlan.counts, {
  evaluatedAttempts: 14,
  expiredDrafts: 2,
  expiredTombstonedDrafts: 1,
  expiredSubmittedAttempts: 1,
  expiredSubmissions: 1,
  skippedNotExpired: 6,
  skippedFutureClock: 1,
  skippedMockBound: 2,
  skippedActiveJob: 1,
  skippedRevisionParent: 0,
  deferredByLimit: 0,
});
assert.equal(basicPlan.truncated, false);

// 2. Revision chains: protected when any descendant survives, peeled leaf-to-root when all expire.
const rootSubA = randomUUID();
const childSubA = randomUUID();
const chainProtected = [
  makeAttempt({ createdAt: daysAgo(500), submissions: [{ id: rootSubA, createdAt: daysAgo(500) }] }),
  makeAttempt({ createdAt: daysAgo(450), parentSubmissionId: rootSubA, submissions: [{ id: childSubA, createdAt: daysAgo(450) }] }),
  makeAttempt({ createdAt: daysAgo(10), draftUpdatedAt: daysAgo(10), parentSubmissionId: childSubA }),
];
const protectedPlan = planOwnerWritingExpiry(chainProtected, { asOf: AS_OF });
assert.deepEqual(protectedPlan.attemptIds, []);
assert.equal(protectedPlan.counts.skippedNotExpired, 1);
assert.equal(protectedPlan.counts.skippedRevisionParent, 2);

const rootSubB = randomUUID();
const childSubB = randomUUID();
const rootB = makeAttempt({ createdAt: daysAgo(500), submissions: [{ id: rootSubB, createdAt: daysAgo(500) }] });
const childB = makeAttempt({ createdAt: daysAgo(450), parentSubmissionId: rootSubB, submissions: [{ id: childSubB, createdAt: daysAgo(450) }] });
const leafB = makeAttempt({ createdAt: daysAgo(100), draftUpdatedAt: daysAgo(100), parentSubmissionId: childSubB });

const fullChainPlan = planOwnerWritingExpiry([rootB, childB, leafB], { asOf: AS_OF });
assert.deepEqual(fullChainPlan.attemptIds, [leafB.id, childB.id, rootB.id], 'must select strictly leaf-to-root');
assert.deepEqual(fullChainPlan.submissionIds, [childSubB, rootSubB]);
assert.equal(fullChainPlan.counts.expiredDrafts, 1);
assert.equal(fullChainPlan.counts.expiredSubmittedAttempts, 2);
assert.equal(fullChainPlan.counts.skippedRevisionParent, 0);

// Bounded batch truncation on a 3-deep chain picks only the leaf so remaining chain stays FK-valid,
// and reports childB as deferredByLimit (now unblocked for the next pass) while rootB stays blocked.
const cappedChainPlan = planOwnerWritingExpiry([rootB, childB, leafB], { asOf: AS_OF, maxAttemptsPerOwner: 1 });
assert.deepEqual(cappedChainPlan.attemptIds, [leafB.id]);
assert.equal(cappedChainPlan.counts.skippedRevisionParent, 1);
assert.equal(cappedChainPlan.counts.deferredByLimit, 1);
assert.equal(cappedChainPlan.truncated, true);
const pass2 = planOwnerWritingExpiry([rootB, childB], { asOf: AS_OF, maxAttemptsPerOwner: 1 });
assert.deepEqual(pass2.attemptIds, [childB.id]);
assert.equal(pass2.truncated, true);
const pass3 = planOwnerWritingExpiry([rootB], { asOf: AS_OF, maxAttemptsPerOwner: 1 });
assert.deepEqual(pass3.attemptIds, [rootB.id]);
assert.equal(pass3.truncated, false);

// Bounded batch truncation across independent expired leaves reports deferredByLimit + truncated.
const old1 = makeAttempt({ draftUpdatedAt: daysAgo(150) });
const old2 = makeAttempt({ draftUpdatedAt: daysAgo(140) });
const old3 = makeAttempt({ draftUpdatedAt: daysAgo(130) });
const cappedLeaves = planOwnerWritingExpiry([old3, old1, old2], { asOf: AS_OF, maxAttemptsPerOwner: 2 });
assert.deepEqual(cappedLeaves.attemptIds, [old1.id, old2.id], 'oldest leaves selected first deterministically');
assert.equal(cappedLeaves.counts.deferredByLimit, 1);
assert.equal(cappedLeaves.truncated, true);

// 3. Policy and scheduler environment validation.
for (const bad of [
  { draftRetentionDays: 0 },
  { draftRetentionDays: -1 },
  { draftRetentionDays: 36501 },
  { submissionRetentionDays: 1.5 },
  { submissionRetentionDays: '365' },
  { maxOwners: 0 },
  { maxOwners: 1001 },
  { maxAttemptsPerOwner: 0 },
  { maxAttemptsPerOwner: 1001 },
  { dryRun: 'yes' },
  { asOf: '2026-12-18T12:00:00Z' },
  { asOf: '2026-02-30T12:00:00.000Z' },
  { unknownKey: true },
]) {
  assert.throws(() => validateRetentionPolicy(bad), /writing_retention_invalid/, JSON.stringify(bad));
}

const defaultSweep = readRetentionSweepConfig({});
assert.deepEqual(defaultSweep, {
  enabled: true,
  intervalMs: DEFAULT_SWEEP_INTERVAL_MS,
  initialDelayMs: DEFAULT_SWEEP_INITIAL_DELAY_MS,
  draftRetentionDays: DEFAULT_DRAFT_RETENTION_DAYS,
  submissionRetentionDays: DEFAULT_SUBMISSION_RETENTION_DAYS,
  maxOwners: 100,
  maxAttemptsPerOwner: 200,
});
assert.equal(readRetentionSweepConfig({ HATOVE_WRITING_RETENTION_SWEEP: '0' }).enabled, false);
for (const badEnv of [
  { HATOVE_WRITING_RETENTION_SWEEP: 'true' },
  { HATOVE_WRITING_RETENTION_INTERVAL_MS: '10' },
  { HATOVE_WRITING_RETENTION_DRAFT_DAYS: '0' },
  { HATOVE_WRITING_RETENTION_SUBMISSION_DAYS: 'abc' },
  { HATOVE_WRITING_RETENTION_MAX_OWNERS: '1001' },
]) {
  assert.throws(() => readRetentionSweepConfig(badEnv), /writing_retention_config_invalid/, JSON.stringify(badEnv));
}

// 4. CLI argument parsing and subprocess safety (no secrets leaked, inert --help).
assert.equal(parseExpireWritingArguments(['--help']).help, true);
assert.equal(parseExpireWritingArguments(['--once', '--dry-run']).dryRun, true);
const customCli = parseExpireWritingArguments([
  `--as-of=${AS_OF}`, '--draft-days=30', '--submission-days=180', '--max-owners=10', '--max-attempts-per-owner=25',
]);
assert.equal(customCli.draftRetentionDays, 30);
assert.equal(customCli.submissionRetentionDays, 180);
assert.equal(customCli.maxOwners, 10);
assert.equal(customCli.maxAttemptsPerOwner, 25);

for (const badArgs of [
  ['--help', '--once'],
  ['--once', '--interval=1000'],
  ['--max-iterations=2'],
  ['--interval=1000', `--as-of=${AS_OF}`],
  ['--draft-days=0'],
  ['--submission-days=36501'],
  ['--dry-run', '--dry-run'],
  ['--unknown=1'],
]) {
  assert.throws(() => parseExpireWritingArguments(badArgs), /writing_retention_arguments_invalid/, JSON.stringify(badArgs));
}

const script = fileURLToPath(new URL('../server/expire-writing.mjs', import.meta.url));
const runCli = (args, extraEnv = {}) => spawnSync(process.execPath, [script, ...args], {
  encoding: 'utf8',
  timeout: 10000,
  env: {
    ...process.env,
    OWNAPI_PG_DATABASE: '',
    OWNAPI_PG_USER: '',
    OWNAPI_PG_PASSWORD: 'must-never-leak-secret',
    OWNAPI_PG_DELETION_PASSWORD: 'must-never-leak-deletion-secret',
    ...extraEnv,
  },
});

const helpRun = runCli(['--help']);
assert.equal(helpRun.status, 0, helpRun.stderr);
assert.match(helpRun.stdout, /restricted deletion role/);
assert.equal(helpRun.stderr, '');

const badArgRun = runCli(['--draft-days=0']);
assert.equal(badArgRun.status, 2);
assert.equal(badArgRun.stdout, '');
assert.deepEqual(JSON.parse(badArgRun.stderr), {
  event: 'writing_retention_error',
  code: 'writing_retention_arguments_invalid',
});

const missingDbRun = runCli(['--once', '--dry-run']);
assert.equal(missingDbRun.status, 2);
assert.equal(missingDbRun.stdout, '');
assert.deepEqual(JSON.parse(missingDbRun.stderr), {
  event: 'writing_retention_error',
  code: 'writing_retention_configuration_invalid',
});
assert(!missingDbRun.stderr.includes('must-never-leak'));

console.log('PASS writing retention pure policy, leaf-to-root chains, batch caps, scheduler config and CLI guards');
