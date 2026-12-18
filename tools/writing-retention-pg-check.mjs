#!/usr/bin/env node
/**
 * WRITING-RETENTION-01 — real PostgreSQL integration proof on a disposable schema.
 *
 * Proves:
 *   1. Forward upgrade through migration 0065 preserves pre-0065 drafts and finalised
 *      attached mock drafts (zero trigger collision), keeps `drafts.updated_at = NULL`
 *      for pre-0065 rows (falling back to `attempts.created_at`), and stamps
 *      `drafts.updated_at` on every subsequent draft save.
 *   2. Restricted-role isolation: `find_expired_writing_owners` and `expireOwner`
 *      refuse learner/worker/auth/payments/operator roles with SQLSTATE 42501.
 *   3. Exact expiry across drafts (90d last-save), tombstoned drafts (90d), submitted
 *      attempts (365d with assessments, usage_ledger, saved writing explanations and
 *      chained provider attempt observations), active jobs skipped, mock bindings
 *      skipped, partial vs fully-expired revision chains, entitlements/payments/other
 *      owners untouched, dry-run non-mutating, and atomic rollback on mid-transaction fault.
 *   4. Aggregate-only reporting (no owner IDs, row IDs or writing text leaked).
 *   5. Automatic `createWritingRetentionScheduler` fires on a short test interval and
 *      shuts down cleanly.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createFixture } from '../server/owned-postgres/bootstrap.mjs';
import { createPostgresWorld } from '../server/owned-postgres/fixture.mjs';
import { importPackage } from '../server/owned-postgres/package-importer.mjs';
import { createWorker } from '../server/owned-postgres/worker.mjs';
import {
  createPostgresWritingRetention,
  createWritingRetentionScheduler,
} from '../server/owned-postgres/writing-retention.mjs';
import { createExamCatalogue } from '../server/preparation-contract.mjs';
import { syntheticS4Package } from './exam-s4-check.mjs';

const env = process.env;
const local = env.OWNAPI_PG_PORT === '62659' && env.OWNAPI_PG_DATABASE === 'hatoove_spike';
const ci = env.CI === 'true' && env.GITHUB_ACTIONS === 'true' && env.OWNAPI_PG_PORT === '5432' && env.OWNAPI_PG_DATABASE === 'hatoove_ci';
assert(env.OWNAPI_PG_ALLOW === '1' && env.OWNAPI_PG_HOST === '127.0.0.1' && (local || ci),
  'isolated disposable PostgreSQL fixture required');

const savedEnv = Object.fromEntries(['B1PREP_CONTENT_MODE', 'B1PREP_SERVE_REVIEW', 'B1PREP_SERVE_RIGHTS'].map((k) => [k, env[k]]));
env.B1PREP_CONTENT_MODE = 'internal-preview';
env.B1PREP_SERVE_REVIEW = 'approved+unreviewed';
env.B1PREP_SERVE_RIGHTS = 'generated';

const TELC = 'telc-deutsch-b1';
const DTZ = 'dtz-a2-b1';
const AS_OF = new Date(Date.now() + 60000).toISOString();
const DAY_MS = 86400000;
const daysBefore = (days, deltaMs = 0) => new Date(Date.parse(AS_OF) - days * DAY_MS + deltaMs).toISOString();

let db;
let world;
try {
  // 1. Pre-0065 upgrade proof: seed a standalone draft AND a finalised attached mock draft before 0065!
  db = await createFixture({ stopBefore: '0065-' });
  await importPackage(db.migration, syntheticS4Package(), { publisher: 'synthetic-writing-retention-fixture' });
  world = await createPostgresWorld({
    fixture: db,
    allowance: 40,
    examCatalogue: createExamCatalogue({ enabled: [TELC, DTZ] }),
  });
  const port = world.store.port;

  async function makeUser(label) {
    const signup = await world.sessions.signUp({
      name: `Retention ${label}`,
      email: `retention-${label}-${randomUUID()}@example.invalid`,
      password: 'synthetic-retention-password',
    });
    const ownerId = (await world.sessions.getSession({ cookie: String(signup.setCookie).split(';')[0] })).userId;
    const telcPrep = (await port.listPreparations(ownerId)).find((p) => p.exam_id === TELC).id;
    return { ownerId, telcPrep };
  }

  const alice = await makeUser('alice');
  const bob = await makeUser('bob');

  // Helper for admin fixture updates on drafts (0036's BEFORE UPDATE trigger requires hatoove.owner_id).
  async function updateDraftAsOwner(ownerId, sql, params) {
    const client = await db.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('hatoove.owner_id', $1, true)", [ownerId]);
      await client.query(sql, params);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  // Pre-0065 standalone draft & finalised mock draft (must survive 0065 upgrade without mock_finalised error).
  const legacyDraft = await port.create(alice.ownerId, null, null, alice.telcPrep);
  const dtzPrep = (await port.createPreparation(alice.ownerId, DTZ)).preparation;
  const finalisedRun = (await port.startMockRun(alice.ownerId, {
    preparationId: dtzPrep.id, formId: 's4-writing', formVersion: 'v1', releaseVersion: 'v8100', eventId: randomUUID(),
  })).run;
  const finalisedChoice = await port.selectMockWriting(alice.ownerId, finalisedRun.id, {
    expectedRevision: finalisedRun.revision, eventId: randomUUID(), choiceGroupId: 'SA1', optionId: 'A',
  });
  // Pre-0065 save (before migration 0065 adds drafts.updated_at).
  await updateDraftAsOwner(
    alice.ownerId,
    'UPDATE drafts SET revision = 2, text = $2 WHERE attempt_id = $1',
    [finalisedChoice.writing.attempt_id, 'Pre-0065 finalised mock writing text.'],
  );
  await port.finaliseMockRun(alice.ownerId, finalisedRun.id, {
    expectedRevision: finalisedChoice.revision,
    expectedWritingRevision: 2,
    eventId: randomUUID(),
    explanationLanguage: 'de',
  });
  // Complete the mock writing job so the finalised mock has a terminal succeeded job.
  const finalisedMockSub = (await db.admin.query(
    'SELECT submission_id FROM mock_writing WHERE attempt_id = $1', [finalisedChoice.writing.attempt_id],
  )).rows[0].submission_id;
  assert(await world.store.worker.claim(finalisedMockSub));
  assert(await world.store.worker.complete(finalisedMockSub, 'synthetic'));

  // Apply 0065-writing-retention.sql on top of live pre-0065 rows + finalised mock.
  const applied = await db.applyRemaining();
  assert.deepEqual(applied, ['0065-writing-retention.sql']);

  const legacyRow = (await db.admin.query('SELECT updated_at FROM drafts WHERE attempt_id = $1', [legacyDraft.id])).rows[0];
  assert.equal(legacyRow.updated_at, null, 'pre-0065 draft keeps NULL updated_at and falls back to attempts.created_at');
  console.log('PASS migration 0065 upgrades cleanly with finalised mock drafts and preserves NULL updated_at for pre-0065 rows');

  // 2. Role isolation on find_expired_writing_owners and expireOwner.
  for (const [name, pool] of [
    ['learner', db.learner], ['worker', db.worker], ['auth', db.auth],
    ['payments', db.payments], ['operator', db.operator],
  ]) {
    await assert.rejects(
      pool.query('SELECT * FROM find_expired_writing_owners($1::timestamptz, 90, 365, 10)', [AS_OF]),
      (err) => err && err.code === '42501',
      `${name} role must be refused by find_expired_writing_owners`,
    );
  }
  await assert.rejects(
    createPostgresWritingRetention({ pool: db.learner }).runSweep({ asOf: AS_OF }),
    (err) => err && err.code === '42501',
    'learner role cannot run runSweep',
  );
  console.log('PASS restricted role isolation: non-deletion roles refused (42501) on discovery and sweep');

  // Helper to create & submit standalone attempts.
  async function createSubmitted(user, text, parentSubmissionId = null) {
    const attempt = await port.create(user.ownerId, parentSubmissionId, null, parentSubmissionId ? null : user.telcPrep);
    const saved = await port.save(user.ownerId, attempt.id, 1, text);
    const receipt = await port.submit(user.ownerId, attempt.id, saved.revision, randomUUID());
    return { attemptId: attempt.id, submissionId: receipt.submissionId };
  }

  // Verify new draft + save stamps updated_at.
  const savedRecentDraft = await port.create(alice.ownerId, null, null, alice.telcPrep);
  const createdUpdatedAt = (await db.admin.query('SELECT updated_at FROM drafts WHERE attempt_id = $1', [savedRecentDraft.id])).rows[0].updated_at;
  assert(createdUpdatedAt instanceof Date, 'new post-0065 draft gets default updated_at');
  await port.save(alice.ownerId, savedRecentDraft.id, 1, 'Actively edited draft must NOT expire.');
  const afterSaveUpdatedAt = (await db.admin.query('SELECT updated_at FROM drafts WHERE attempt_id = $1', [savedRecentDraft.id])).rows[0].updated_at;
  assert(afterSaveUpdatedAt.getTime() >= createdUpdatedAt.getTime(), 'save() updates drafts.updated_at');

  // Seed all test scenarios for Alice:
  // A) Pre-0065 draft backdated to 91 days ago -> MUST EXPIRE.
  await db.admin.query('UPDATE attempts SET created_at = $2 WHERE id = $1', [legacyDraft.id, daysBefore(91)]);

  // B) Created 150d ago, saved 10d ago -> MUST SURVIVE (last-save clock wins).
  await db.admin.query('UPDATE attempts SET created_at = $2 WHERE id = $1', [savedRecentDraft.id, daysBefore(150)]);
  await updateDraftAsOwner(alice.ownerId, 'UPDATE drafts SET updated_at = $2 WHERE attempt_id = $1', [savedRecentDraft.id, daysBefore(10)]);

  // C) Post-0065 draft last saved exactly 90d ago -> MUST EXPIRE.
  const expiredDraft = await port.create(alice.ownerId, null, null, alice.telcPrep);
  await port.save(alice.ownerId, expiredDraft.id, 1, 'Expired standalone draft secret text');
  await updateDraftAsOwner(alice.ownerId, 'UPDATE drafts SET updated_at = $2 WHERE attempt_id = $1', [expiredDraft.id, daysBefore(90)]);

  // D) Tombstoned discarded draft 91d ago -> MUST EXPIRE.
  const discardedDraft = await port.create(alice.ownerId, null, null, alice.telcPrep);
  await port.remove(alice.ownerId, discardedDraft.id);
  await db.admin.query('UPDATE attempts SET created_at = $2, deleted_at = $2 WHERE id = $1', [discardedDraft.id, daysBefore(91)]);

  // E) Expired submitted writing (366d ago) with succeeded assessment, usage_ledger,
  //    saved writing explanations (head + rep), and provider_attempt + 2 chained observations!
  const expiredRich = await createSubmitted(
    alice,
    'Sehr geehrte Frau Weber, vielen Dank für Ihre Nachricht. Expired rich submission secret text. Ich komme am Freitag und bringe die Unterlagen mit. Mit freundlichen Grüßen',
  );
  // Run the real worker so it writes assessments, usage_ledger, 5-locale explanations AND chained provider telemetry!
  const workerRun = await createWorker({ pool: db.worker }).runOnce();
  assert.equal(workerRun.claimed, true);
  assert.equal(workerRun.submissionId, expiredRich.submissionId);
  assert.equal(workerRun.outcome, 'succeeded');
  // Verify rich dependent rows actually exist before expiry (non-vacuous proof!).
  const preCounts = (await db.admin.query(`
    SELECT
      (SELECT count(*)::int FROM assessments WHERE submission_id = $1) AS assessments,
      (SELECT count(*)::int FROM usage_ledger WHERE submission_id = $1) AS usage_ledger,
      (SELECT count(*)::int FROM writing_explanation_head WHERE submission_id = $1) AS exp_head,
      (SELECT count(*)::int FROM writing_explanation_representation WHERE submission_id = $1) AS exp_rep,
      (SELECT count(*)::int FROM provider_attempt WHERE submission_id = $1) AS prov_att,
      (SELECT count(*)::int FROM provider_attempt_observation WHERE submission_id = $1) AS prov_obs`,
    [expiredRich.submissionId])).rows[0];
  assert.equal(preCounts.assessments, 1);
  assert.equal(preCounts.usage_ledger, 1);
  assert(preCounts.exp_head >= 1 && preCounts.exp_rep >= 1, 'writing explanation rows exist before expiry');
  assert(preCounts.prov_att >= 1 && preCounts.prov_obs >= 1, 'provider attempt telemetry exists before expiry');
  await db.admin.query('UPDATE attempts SET created_at = $2 WHERE id = $1', [expiredRich.attemptId, daysBefore(370)]);
  await db.admin.query('ALTER TABLE submissions DISABLE TRIGGER immutable_submission');
  try {
    await db.admin.query('UPDATE submissions SET created_at = $2 WHERE id = $1', [expiredRich.submissionId, daysBefore(366)]);
  } finally {
    await db.admin.query('ALTER TABLE submissions ENABLE TRIGGER immutable_submission');
  }

  // F) Expired submitted attempts with queued job (SURVIVE), running job (SURVIVE), failed job (EXPIRE).
  const queuedCase = await createSubmitted(alice, 'Queued old submission');
  const runningCase = await createSubmitted(alice, 'Running old submission');
  assert(await world.store.worker.claim(runningCase.submissionId));
  const failedCase = await createSubmitted(alice, 'Failed old submission');
  assert(await world.store.worker.claim(failedCase.submissionId));
  assert(await world.store.worker.fail(failedCase.submissionId, 'synthetic_failure'));

  // G) Historical tombstoned submitted attempt 120d old (>90d draft cutoff, <365d submission cutoff) -> MUST SURVIVE.
  const tombstonedSub = await createSubmitted(alice, 'Historical tombstoned submission');
  assert(await world.store.worker.claim(tombstonedSub.submissionId));
  assert(await world.store.worker.fail(tombstonedSub.submissionId, 'synthetic_failure'));
  await db.admin.query('UPDATE attempts SET deleted_at = $2 WHERE id = $1', [tombstonedSub.attemptId, daysBefore(120)]);

  // H) Revision chain PROTECTED by fresh grandchild: root(400d) -> child(380d) -> grandchild(10d) -> ALL SURVIVE.
  const protRoot = await createSubmitted(alice, 'Protected chain root');
  assert(await world.store.worker.claim(protRoot.submissionId));
  assert(await world.store.worker.complete(protRoot.submissionId, 'synthetic'));
  const protChild = await createSubmitted(alice, 'Protected chain child', protRoot.submissionId);
  assert(await world.store.worker.claim(protChild.submissionId));
  assert(await world.store.worker.complete(protChild.submissionId, 'synthetic'));
  const protLeaf = await port.create(alice.ownerId, protChild.submissionId);
  await port.save(alice.ownerId, protLeaf.id, 1, 'Fresh grandchild protects chain');

  // I) Revision chain FULLY EXPIRED: root(400d) -> child(380d) -> leafDraft(95d) -> ALL 3 EXPIRE leaf-to-root!
  const expRoot = await createSubmitted(alice, 'Expired chain root');
  assert(await world.store.worker.claim(expRoot.submissionId));
  assert(await world.store.worker.complete(expRoot.submissionId, 'synthetic'));
  const expChild = await createSubmitted(alice, 'Expired chain child', expRoot.submissionId);
  assert(await world.store.worker.claim(expChild.submissionId));
  assert(await world.store.worker.complete(expChild.submissionId, 'synthetic'));
  const expLeaf = await port.create(alice.ownerId, expChild.submissionId);
  await port.save(alice.ownerId, expLeaf.id, 1, 'Expired chain leaf draft');

  // J) Active mock-bound draft backdated 400d + finalised mock backdated 400d -> BOTH SURVIVE!
  const activeRun = (await port.startMockRun(alice.ownerId, {
    preparationId: dtzPrep.id, formId: 's4-writing', formVersion: 'v1', releaseVersion: 'v8100', eventId: randomUUID(),
  })).run;
  const activeChoice = await port.selectMockWriting(alice.ownerId, activeRun.id, {
    expectedRevision: activeRun.revision, eventId: randomUUID(), choiceGroupId: 'SA1', optionId: 'B',
  });
  await db.admin.query('UPDATE attempts SET created_at = $2 WHERE id = ANY($1::uuid[])', [
    [finalisedChoice.writing.attempt_id, activeChoice.writing.attempt_id], daysBefore(400),
  ]);
  await updateDraftAsOwner(alice.ownerId, 'UPDATE drafts SET updated_at = $2 WHERE attempt_id = $1', [activeChoice.writing.attempt_id, daysBefore(400)]);

  // Backdate submission timestamps for F, G, H, I, and finalised mock (temporarily disabling immutable_submission).
  await db.admin.query('ALTER TABLE submissions DISABLE TRIGGER immutable_submission');
  try {
    for (const [subId, days] of [
      [queuedCase.submissionId, 400],
      [runningCase.submissionId, 400],
      [failedCase.submissionId, 400],
      [tombstonedSub.submissionId, 120],
      [protRoot.submissionId, 400],
      [protChild.submissionId, 380],
      [expRoot.submissionId, 400],
      [expChild.submissionId, 380],
      [finalisedMockSub, 400],
    ]) {
      await db.admin.query('UPDATE submissions SET created_at = $2 WHERE id = $1', [subId, daysBefore(days)]);
    }
  } finally {
    await db.admin.query('ALTER TABLE submissions ENABLE TRIGGER immutable_submission');
  }
  await updateDraftAsOwner(alice.ownerId, 'UPDATE drafts SET updated_at = $2 WHERE attempt_id = $1', [protLeaf.id, daysBefore(10)]);
  await updateDraftAsOwner(alice.ownerId, 'UPDATE drafts SET updated_at = $2 WHERE attempt_id = $1', [expLeaf.id, daysBefore(95)]);

  // Bob has a fresh draft and a fresh submission -> MUST NOT BE TOUCHED.
  const bobDraft = await port.create(bob.ownerId, null, null, bob.telcPrep);
  const bobSub = await createSubmitted(bob, 'Bob fresh writing');
  assert(await world.store.worker.claim(bobSub.submissionId));
  assert(await world.store.worker.complete(bobSub.submissionId, 'synthetic'));

  const snapshotAll = async () => {
    const out = {};
    for (const [table, order] of [
      ['attempts', 'id'], ['drafts', 'attempt_id'], ['submissions', 'id'], ['jobs', 'id'],
      ['assessments', 'submission_id'], ['usage_ledger', 'submission_id'],
      ['writing_explanation_head', 'owner_id,submission_id,language'],
      ['writing_explanation_representation', 'owner_id,submission_id,language,representation_version'],
      ['provider_attempt', 'attempt_id'], ['provider_attempt_observation', 'event_id'],
      ['entitlements', 'owner_id,exam_id'], ['mock_run', 'id'], ['mock_writing', 'run_id,binding_id'],
    ]) {
      out[table] = (await db.admin.query(`SELECT * FROM ${table} ORDER BY ${order}`)).rows;
    }
    return JSON.stringify(out, (_, v) => (v instanceof Date ? v.toISOString() : v));
  };

  const entitlementsBefore = (await db.admin.query('SELECT * FROM entitlements ORDER BY owner_id, exam_id')).rows;
  const bobBefore = (await db.admin.query('SELECT * FROM attempts WHERE owner_id = $1 ORDER BY id', [bob.ownerId])).rows;
  const fullBefore = await snapshotAll();

  const retention = createPostgresWritingRetention({ pool: db.deletion });

  // Restricted learner role cannot execute expireOwner when rows are actually eligible (42501), and mutates nothing.
  await assert.rejects(
    createPostgresWritingRetention({ pool: db.learner }).expireOwner(alice.ownerId, { asOf: AS_OF }),
    (err) => err && err.code === '42501',
    'learner role cannot delete expired writing rows',
  );
  assert.equal(await snapshotAll(), fullBefore, 'refused learner expireOwner must leave all rows intact');

  // 3. Dry-run reports exact counts and mutates ZERO rows.
  const drySummary = await retention.runSweep({ asOf: AS_OF, dryRun: true });
  assert.equal(drySummary.dryRun, true);
  assert.equal(drySummary.ownersScanned, 1, 'only Alice has expired writing');
  assert.equal(drySummary.ownersWithDeletions, 0);
  assert.equal(drySummary.counts.expiredDrafts, 3, 'legacyDraft + expiredDraft + expLeaf');
  assert.equal(drySummary.counts.expiredTombstonedDrafts, 1, 'discardedDraft');
  assert.equal(drySummary.counts.expiredSubmittedAttempts, 4, 'expiredRich + failedCase + expRoot + expChild');
  assert.equal(drySummary.counts.expiredSubmissions, 4);
  assert.equal(drySummary.counts.skippedMockBound, 2, 'active + finalised mock attempts');
  assert.equal(drySummary.counts.skippedActiveJob, 2, 'queued + running');
  assert.equal(drySummary.counts.skippedRevisionParent, 2, 'protRoot + protChild');
  assert.equal(await snapshotAll(), fullBefore, 'dry-run must not mutate any table');
  console.log('PASS dry-run sweep reports exact counts across all scenarios and mutates zero rows');

  // 4. Forced mid-transaction failure rolls back completely.
  let hookCalled = false;
  const failingRetention = createPostgresWritingRetention({
    pool: db.deletion,
    afterStep: async (_idx, name) => {
      if (name === 'drafts') {
        hookCalled = true;
        throw new Error('synthetic_retention_fault');
      }
    },
  });
  await assert.rejects(failingRetention.expireOwner(alice.ownerId, { asOf: AS_OF }), /synthetic_retention_fault/);
  assert(hookCalled);
  assert.equal(await snapshotAll(), fullBefore, 'mid-transaction failure must roll back all deletions atomically');
  console.log('PASS mid-transaction failure rolls back atomically with zero data loss');

  // 5. Real sweep deletes ONLY the 8 expired attempts + their 4 submissions and dependents.
  const liveSummary = await retention.runSweep({ asOf: AS_OF, dryRun: false });
  assert.equal(liveSummary.dryRun, false);
  assert.equal(liveSummary.ownersScanned, 1);
  assert.equal(liveSummary.ownersWithDeletions, 1);
  assert.equal(liveSummary.verifiedAbsent, true);
  assert.equal(liveSummary.removed.attempts, 8);
  assert.equal(liveSummary.removed.submissions, 4);
  assert.equal(liveSummary.removed.assessments, 3, 'expiredRich + expRoot + expChild');
  assert.equal(liveSummary.removed.usage_ledger, 3);
  assert.equal(liveSummary.removed.jobs, 4, 'expiredRich + failedCase + expRoot + expChild');
  assert(liveSummary.removed.writing_explanation_head >= 1 && liveSummary.removed.writing_explanation_representation >= 1);
  assert(liveSummary.removed.provider_attempt >= 1 && liveSummary.removed.provider_attempt_observation >= 1);

  // Verify aggregate JSON contains zero owner IDs, row IDs, or learner text.
  const serialized = JSON.stringify(liveSummary);
  for (const forbidden of [
    alice.ownerId, bob.ownerId, legacyDraft.id, expiredDraft.id, expiredRich.submissionId,
    'Expired standalone draft secret text', 'Expired rich submission secret text',
  ]) {
    assert(!serialized.includes(forbidden), `output leaked ${forbidden}`);
  }

  // Superuser read-back verifies exact survivors and exact deletions.
  const expectedDeletedAttempts = [
    legacyDraft.id, expiredDraft.id, discardedDraft.id, expiredRich.attemptId,
    failedCase.attemptId, expRoot.attemptId, expChild.attemptId, expLeaf.id,
  ];
  const expectedSurvivingAliceAttempts = [
    savedRecentDraft.id, queuedCase.attemptId, runningCase.attemptId, tombstonedSub.attemptId,
    protRoot.attemptId, protChild.attemptId, protLeaf.id,
    finalisedChoice.writing.attempt_id, activeChoice.writing.attempt_id,
  ];
  const aliceRemaining = (await db.admin.query('SELECT id FROM attempts WHERE owner_id = $1', [alice.ownerId])).rows.map((r) => r.id);
  assert.deepEqual(new Set(aliceRemaining), new Set(expectedSurvivingAliceAttempts));
  assert.equal(
    (await db.admin.query('SELECT count(*)::int AS n FROM attempts WHERE id = ANY($1::uuid[])', [expectedDeletedAttempts])).rows[0].n,
    0,
  );

  // Entitlements (including used and reserved!), finalised mock run and Bob's rows are 100% untouched.
  const entitlementsAfter = (await db.admin.query('SELECT * FROM entitlements ORDER BY owner_id, exam_id')).rows;
  assert.deepEqual(entitlementsAfter, entitlementsBefore, 'entitlement balances/used/reserved must remain untouched');
  const bobAfter = (await db.admin.query('SELECT * FROM attempts WHERE owner_id = $1 ORDER BY id', [bob.ownerId])).rows;
  assert.deepEqual(bobAfter, bobBefore, 'other owner rows must remain untouched');
  const readFinalised = await port.readMockRun(alice.ownerId, finalisedRun.id);
  assert.equal(readFinalised.state, 'finalised');
  assert.equal(readFinalised.writing.attempt_id, finalisedChoice.writing.attempt_id);

  // Second sweep at same timestamp is an idempotent no-op.
  const secondSweep = await retention.runSweep({ asOf: AS_OF, dryRun: false });
  assert.equal(secondSweep.ownersScanned, 0);
  assert.equal(secondSweep.removed.attempts, 0);
  console.log('PASS real expiry deletes exact expired rows across 10 tables while preserving mocks, active jobs, protected chains, entitlements and other owners');

  // 6. Scheduler fires automatically on short interval and shuts down cleanly.
  const schedDraft = await port.create(bob.ownerId, null, null, bob.telcPrep);
  await updateDraftAsOwner(bob.ownerId, 'UPDATE drafts SET updated_at = $2 WHERE attempt_id = $1', [schedDraft.id, daysBefore(100)]);
  const logs = [];
  const errors = [];
  const scheduler = createWritingRetentionScheduler({
    pool: db.deletion,
    now: () => AS_OF,
    env: {
      HATOVE_WRITING_RETENTION_SWEEP: '1',
      HATOVE_WRITING_RETENTION_INITIAL_DELAY_MS: '10',
      HATOVE_WRITING_RETENTION_INTERVAL_MS: '50',
    },
    log: (line) => logs.push(JSON.parse(line)),
    logError: (line) => errors.push(line),
  });
  try {
    const deadline = Date.now() + 5000;
    while (!logs.length && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
    assert.equal(errors.length, 0, `unexpected scheduler errors: ${errors.join('; ')}`);
    assert(logs.length >= 1, 'scheduler must fire automatically');
    assert.equal(logs[0].event, 'writing_retention_sweep');
    assert.equal(logs[0].removed.attempts, 1);
    assert.equal(
      (await db.admin.query('SELECT count(*)::int AS n FROM attempts WHERE id = $1', [schedDraft.id])).rows[0].n,
      0,
    );
    // Bob's fresh draft & submission still survive.
    assert.equal(
      (await db.admin.query('SELECT count(*)::int AS n FROM attempts WHERE id = ANY($1::uuid[])', [[bobDraft.id, bobSub.attemptId]])).rows[0].n,
      2,
    );
  } finally {
    await scheduler.stop();
  }
  console.log('PASS automatic retention scheduler expires eligible writing and stops cleanly');
} finally {
  if (world) await world.teardown().catch(() => {});
  else if (db) await db.cleanup().catch(() => {});
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
}
console.log('PASS writing retention PostgreSQL proof complete and disposable fixture removed');
