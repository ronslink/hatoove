/** Metadata-only writing inventory proof in a unique, explicitly isolated synthetic database schema. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createFixture} from '../server/owned-postgres/bootstrap.mjs';
import {createPostgresWorld} from '../server/owned-postgres/fixture.mjs';
import {importPackage} from '../server/owned-postgres/package-importer.mjs';
import {syntheticS4Package} from './exam-s4-check.mjs';
import {readRetentionInventorySnapshot} from '../server/owned-postgres/retention-inventory.mjs';
import {buildRetentionInventory} from '../server/retention-inventory.mjs';

const env = process.env;
const local = env.OWNAPI_PG_PORT === '62659' && env.OWNAPI_PG_DATABASE === 'hatoove_spike';
const ci = env.CI === 'true' && env.GITHUB_ACTIONS === 'true' && env.OWNAPI_PG_PORT === '5432' && env.OWNAPI_PG_DATABASE === 'hatoove_ci';
assert(env.OWNAPI_PG_ALLOW === '1' && env.OWNAPI_PG_HOST === '127.0.0.1' && (local || ci), 'isolated retention inventory fixture required');
const saved = Object.fromEntries(['B1PREP_CONTENT_MODE', 'B1PREP_SERVE_REVIEW', 'B1PREP_SERVE_RIGHTS'].map(key => [key, env[key]]));
env.B1PREP_CONTENT_MODE = 'internal-preview'; env.B1PREP_SERVE_REVIEW = 'approved+unreviewed'; env.B1PREP_SERVE_RIGHTS = 'generated';
const TELC = 'telc-deutsch-b1', DTZ = 'dtz-a2-b1';
let db;
try {
  db = await createFixture();
  await importPackage(db.migration, syntheticS4Package(), {publisher: 'synthetic-retention-inventory-fixture'});
  const world = await createPostgresWorld({fixture: db, allowance: 30}), port = world.store.port;
  async function owner(label) {
    const signup = await world.sessions.signUp({name: 'Synthetic inventory ' + label,
      email: `inventory-${label}-${randomUUID()}@example.invalid`, password: 'synthetic-retention-fixture-password'});
    const ownerId = (await world.sessions.getSession({cookie: String(signup.setCookie).split(';')[0]})).userId;
    const preparationId = (await port.listPreparations(ownerId)).find(prep => prep.exam_id === TELC).id;
    return {ownerId, preparationId};
  }
  const alice = await owner('alice'), bob = await owner('bob');
  async function submitted(user, parent = null) {
    const attempt = await port.create(user.ownerId, parent, null, parent ? null : user.preparationId);
    const draft = await port.save(user.ownerId, attempt.id, 1, 'Synthetic private inventory text; never report this.');
    const receipt = await port.submit(user.ownerId, attempt.id, draft.revision, randomUUID());
    return {attemptId: attempt.id, submissionId: receipt.submissionId};
  }
  const cases = {};
  for (const status of ['queued', 'running', 'succeeded', 'failed', 'cancelled']) {
    const record = cases[status] = await submitted(alice);
    if (['running', 'succeeded', 'failed'].includes(status)) assert(await world.store.worker.claim(record.submissionId));
    if (status === 'succeeded') assert(await world.store.worker.complete(record.submissionId, 'synthetic'));
    if (status === 'failed') assert(await world.store.worker.fail(record.submissionId, 'synthetic_failure'));
    if (status === 'cancelled') {
      await db.worker.query("UPDATE jobs SET status='cancelled' WHERE submission_id=$1", [record.submissionId]);
      await db.worker.query('UPDATE entitlements SET reserved=reserved-1 WHERE owner_id=$1 AND exam_id=$2', [alice.ownerId, TELC]);
    }
  }
  const child = await submitted(alice, cases.succeeded.submissionId);
  const grandchild = await port.create(alice.ownerId, child.submissionId);
  const open = await port.create(alice.ownerId, null, null, alice.preparationId);
  const foreign = await submitted(bob);
  const foreignDraft = await port.create(bob.ownerId, null, null, bob.preparationId);
  await assert.rejects(port.remove(alice.ownerId, cases.failed.attemptId), error => error.code === 'submitted_attempt');
  // Model only a historical tombstone in the disposable fixture, preserving the submitted text/job.
  await db.admin.query('UPDATE attempts SET deleted_at=now() WHERE id=$1 AND owner_id=$2', [cases.failed.attemptId, alice.ownerId]);
  async function attachMock(user) {
    const prep = (await port.createPreparation(user.ownerId, DTZ)).preparation;
    const run = (await port.startMockRun(user.ownerId, {preparationId: prep.id, formId: 's4-writing', formVersion: 'v1',
      releaseVersion: 'v8100', eventId: randomUUID()})).run;
    const chosen = await port.selectMockWriting(user.ownerId, run.id, {expectedRevision: run.revision,
      eventId: randomUUID(), choiceGroupId: 'SA1', optionId: 'A'});
    return chosen.writing.attempt_id;
  }
  const mockAttempt = await attachMock(alice), foreignMock = await attachMock(bob);
  const scope = {ownerId: alice.ownerId, examIds: [TELC, DTZ]};
  async function state() {
    const result = {};
    for (const [table, order] of [['attempts', 'id'], ['drafts', 'attempt_id'], ['submissions', 'id'], ['jobs', 'id'],
      ['assessments', 'submission_id'], ['usage_ledger', 'submission_id'], ['entitlements', 'owner_id,exam_id'],
      ['mock_run', 'id'], ['mock_writing', 'run_id,binding_id'], ['learner_preparation', 'id']]) {
      result[table] = (await db.admin.query(`SELECT * FROM ${table} ORDER BY ${order}`)).rows;
    }
    return result;
  }
  const before = await state();
  const snapshot = await readRetentionInventorySnapshot(db.learner, scope);
  assert.equal(snapshot.rows.length, 15, 'nine drafts and six immutable submissions');
  assert(snapshot.rows.every(row => row.ownerId === alice.ownerId));
  for (const id of [foreign.attemptId, foreign.submissionId, foreignDraft.id, foreignMock]) assert(!snapshot.rows.some(row => row.id === id));
  const byId = (id, kind = 'submission') => snapshot.rows.find(row => row.id === id && row.kind === kind);
  for (const status of ['queued', 'running', 'succeeded', 'failed', 'cancelled']) {
    assert.equal(byId(cases[status].submissionId).dependencies[status + 'Jobs'], 1);
  }
  assert.equal(byId(cases.succeeded.submissionId).dependencies.directRevisionChildren, 1, 'direct link count excludes grandchild');
  assert.equal(byId(child.submissionId).dependencies.directRevisionChildren, 1);
  assert.equal(byId(grandchild.id, 'draft').dependencies.parentSubmissions, 1);
  assert.equal(byId(mockAttempt, 'draft').dependencies.mockBindings, 1);
  assert.equal(byId(open.id, 'draft').dependencies.submissions, 0);
  assert(byId(cases.failed.submissionId).tombstoned && byId(cases.failed.attemptId, 'draft').tombstoned);
  assert.equal(snapshot.rows.filter(row => row.examId === DTZ).length, 1);
  assert.equal((await readRetentionInventorySnapshot(db.learner, {ownerId: bob.ownerId, examIds: [TELC]})).rows.length, 3);
  assert.equal((await readRetentionInventorySnapshot(db.learner, {ownerId: alice.ownerId, examIds: ['absent-exam']})).rows.length, 0);
  assert.deepEqual(await state(), before, 'all synthetic source rows, immutable text, jobs, ledger and bindings unchanged');
  assert.equal((await db.learner.query('SELECT count(*)::int AS n FROM attempts')).rows[0].n, 0, 'local owner context does not leak to next transaction');
  await assert.rejects(db.learner.query('SELECT * FROM objective_key'), error => error.code === '42501');
  console.log('PASS exact owner/exam scope, all five job states, direct revision links, mock binding, historical tombstone and unchanged synthetic rows');

  const request = {asOf: '2099-12-03T12:00:00.000Z', targets: [
    {examId: TELC, kind: 'draft', clock: 'created-at', periodDays: 2},
    {examId: TELC, kind: 'submission', clock: 'created-at', periodDays: 2},
    {examId: DTZ, kind: 'draft', clock: 'created-at', periodDays: 2},
    {examId: TELC, kind: 'draft', clock: 'last-save', periodDays: 2}]};
  const report = buildRetentionInventory(request, snapshot, {provenance: 'database-derived'});
  assert.equal(report.inventory[0].counts.rows, 8); assert.equal(report.inventory[0].counts.ageMatched, 8);
  assert(report.inventory[0].counts.ageMatchedWithDependencies >= 6, 'naive age-only deletion conclusion ignores retained dependencies');
  assert.equal(report.inventory[1].counts.ageMatched, 6);
  assert.equal(report.inventory[2].dependencyReferences.ageMatchedRows.mockBindings, 1);
  assert.equal(report.inventory[3].counts.unsupportedClock, 8); assert.equal(report.inventory[3].counts.ageMatched, 0);
  assert.equal(report.deletionEligibility, 'not-evaluated');
  const output = JSON.stringify(report);
  for (const forbidden of [alice.ownerId, bob.ownerId, ...snapshot.rows.map(row => row.id), 'Synthetic private inventory text']) assert(!output.includes(forbidden));
  const exactTime = byId(cases.queued.submissionId).createdAt;
  const exactRequest = {asOf: new Date(Date.parse(exactTime) + 2 * 86400000).toISOString(),
    targets: [{examId: TELC, kind: 'submission', clock: 'created-at', periodDays: 2}]};
  assert.equal(buildRetentionInventory(exactRequest, snapshot).inventory[0].counts.ageMatched, 1, 'immutable submission exact cutoff is inclusive');
  assert.deepEqual(await state(), before);
  console.log('PASS aggregate-only age inventory, exact immutable cutoff, unsupported last-save and age-only deletion discrimination');

  let probed = false;
  const guarded = {connect: async () => {
    const client = await db.learner.connect();
    return {release: () => client.release(), query: async (sql, params) => {
      const result = await client.query(sql, params);
      if (sql.startsWith('BEGIN')) {
        assert.equal((await client.query('SHOW transaction_read_only')).rows[0].transaction_read_only, 'on');
        assert.equal((await client.query('SHOW transaction_isolation')).rows[0].transaction_isolation, 'repeatable read');
        assert.equal((await client.query('SELECT current_user AS role')).rows[0].role, db.roles.learner);
        await client.query('SAVEPOINT inventory_read_only');
        await assert.rejects(client.query('CREATE TABLE inventory_write_probe(id integer)'), error => error.code === '25006');
        await client.query('ROLLBACK TO SAVEPOINT inventory_read_only'); probed = true;
      }
      return result;
    }};
  }};
  assert.deepEqual(await readRetentionInventorySnapshot(guarded, scope), snapshot); assert(probed);
  let changed = false;
  const interleaved = {connect: async () => {
    const client = await db.learner.connect();
    return {release: () => client.release(), query: async (sql, params) => {
      const result = await client.query(sql, params);
      if (!changed && sql.includes('set_config')) {
        changed = true; assert(await world.store.worker.fail(cases.running.submissionId, 'synthetic_concurrent_failure'));
      }
      return result;
    }};
  }};
  const consistent = await readRetentionInventorySnapshot(interleaved, scope);
  assert.equal(consistent.rows.find(row => row.id === cases.running.submissionId).dependencies.runningJobs, 1);
  const updated = await readRetentionInventorySnapshot(db.learner, scope);
  assert.equal(updated.rows.find(row => row.id === cases.running.submissionId).dependencies.failedJobs, 1);
  const afterChange = await state(); await readRetentionInventorySnapshot(db.learner, scope); assert.deepEqual(await state(), afterChange);
  await assert.rejects(db.learner.query('SELECT * FROM objective_key'), error => error.code === '42501');
  console.log('PASS real restricted read-only transaction, rejected DDL, repeatable snapshot under concurrent job change and persistent key denial');
} finally {
  if (db) await db.cleanup();
  for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete env[key]; else env[key] = value; }
}
console.log('PASS retention inventory PostgreSQL fixture cleaned');
