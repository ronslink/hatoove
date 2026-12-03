/** Pure explicit-clock and supplied-snapshot CLI proof. No database or learner content. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {DEPENDENCY_FIELDS, buildRetentionInventory, validateInventoryRequest, validateInventorySnapshot} from '../server/retention-inventory.mjs';
import {parseInventoryArguments} from './retention-inventory-report.mjs';

const examId = 'telc-deutsch-b1', ownerId = 'synthetic-owner-private';
const dependencies = values => ({...Object.fromEntries(DEPENDENCY_FIELDS.map(key => [key, 0])), ...values});
const target = {examId, kind: 'draft', clock: 'created-at', periodDays: 2};
const request = {asOf: '2026-12-03T12:00:00.000Z', targets: [target]};
const row = (createdAt, values = {}) => ({id: randomUUID(), ownerId, examId, kind: 'draft', createdAt,
  tombstoned: false, dependencies: dependencies({}), ...values});
const snapshot = {schemaVersion: 1, scope: {ownerId, examIds: [examId, 'another-exam']}, rows: [
  row('2026-12-01T11:59:59.999Z', {dependencies: dependencies({submissions: 1, queuedJobs: 1, directRevisionChildren: 2})}),
  row('2026-12-01T12:00:00.000Z', {tombstoned: true}), row('2026-12-01T12:00:00.001Z'),
  row('2026-12-03T12:00:00.001Z'), row(null),
  row('2026-12-01T12:00:00.000Z', {examId: 'another-exam'}),
  row('2026-12-01T12:00:00.000Z', {kind: 'submission', dependencies: dependencies({submissions: 1, failedJobs: 1})})]};
const report = buildRetentionInventory(request, snapshot), item = report.inventory[0];
assert.deepEqual(item.counts, {rows: 5, ageMatched: 2, newer: 1, future: 1, missingClock: 1,
  unsupportedClock: 0, tombstonedRows: 1, rowsWithDependencies: 1, ageMatchedWithDependencies: 1, ageMatchedTombstoned: 1});
assert.equal(item.cutoffInclusive, '2026-12-01T12:00:00.000Z');
assert.equal(item.clockBasis, 'attempts.created_at-backfill-possible');
assert.equal(item.dependencyReferences.ageMatchedRows.queuedJobs, 1);
assert.equal(report.deletionEligibility, 'not-evaluated');
assert.equal(report.provenance, 'supplied-snapshot');
const lastSave = buildRetentionInventory({...request, targets: [{...target, clock: 'last-save'}]}, snapshot).inventory[0];
assert.equal(lastSave.counts.unsupportedClock, 5); assert.equal(lastSave.counts.ageMatched, 0);
assert.equal(lastSave.clockBasis, 'unsupported-unobserved');
const submission = buildRetentionInventory({...request, targets: [{...target, kind: 'submission'}]}, snapshot).inventory[0];
assert.equal(submission.counts.rows, 1); assert.equal(submission.counts.ageMatched, 1);
assert.equal(submission.clockBasis, 'submissions.created_at-immutable'); assert.equal(submission.dependencyReferences.allRows.failedJobs, 1);
assert.equal(buildRetentionInventory({...request, targets: [{...target, examId: 'another-exam'}]}, snapshot).inventory[0].counts.rows, 1);
assert.equal(buildRetentionInventory({...request, targets: [{...target, periodDays: 0}]}, snapshot).inventory[0].counts.ageMatched, 3);
assert.deepEqual(buildRetentionInventory(request, {...snapshot, rows: [...snapshot.rows].reverse()}), report);
for (const mutate of [r => r.targets = [], r => r.asOf = '2026-02-30T12:00:00.000Z', r => r.asOf = '2026-12-03T12:00:00Z',
  r => r.asOf = '2026-12-03T13:00:00.000+01:00', r => r.targets[0].periodDays = -1,
  r => r.targets[0].periodDays = 1.5, r => r.targets[0].periodDays = Number.MAX_SAFE_INTEGER,
  r => r.targets[0].periodDays = '2', r => r.targets[0].clock = 'updated-at', r => r.policy = 'delete',
  r => r.targets.push({...r.targets[0], periodDays: 9}), r => r.targets = Array(257).fill(target)]) {
  const bad = structuredClone(request); mutate(bad); assert.throws(() => validateInventoryRequest(bad), /retention_inventory_invalid/);
}
for (const mutate of [s => s.rows[0].text = 'must-not-appear', s => s.rows[0].ownerId = 'different-owner',
  s => s.rows[0].examId = 'outside-scope', s => s.rows.push({...s.rows[0]}), s => s.rows[0].createdAt = 'not-a-date',
  s => s.rows[0].dependencies.queuedJobs = -1, s => s.rows[0].dependencies.submissions = 1000001,
  s => s.rows[0].dependencies.key = 'secret', s => s.rows[0].tombstoned = 'yes',
  s => s.scope.examIds.push(examId), s => s.rows = Array(10001).fill(s.rows[0])]) {
  const bad = structuredClone(snapshot); mutate(bad); assert.throws(() => validateInventorySnapshot(bad), /retention_inventory_invalid/);
}
assert.throws(() => buildRetentionInventory({...request, targets: [{...target, examId: 'outside-scope'}]}, snapshot), /retention_inventory_invalid/);
assert.throws(() => buildRetentionInventory(request, snapshot, {provenance: 'human-approved'}), /retention_inventory_invalid/);
const serialized = JSON.stringify(report);
assert(!serialized.includes(ownerId)); for (const record of snapshot.rows) assert(!serialized.includes(record.id));
assert(report.limitations.some(line => line.includes('backfill')) && report.limitations.some(line => line.includes('backup')));
for (const args of [['--request=a'], ['--snapshot=b'], ['--request=a', '--snapshot=b', '--mode=postgres'],
  ['--request=a', '--request=b', '--snapshot=c'], ['--help', '--request=a']]) assert.throws(() => parseInventoryArguments(args), /retention_inventory_invalid/);
const scratch = await mkdtemp(path.join(tmpdir(), 'retention-inventory-check-'));
try {
  const requestFile = path.join(scratch, 'request.json'), snapshotFile = path.join(scratch, 'snapshot.json');
  await writeFile(requestFile, JSON.stringify(request)); await writeFile(snapshotFile, JSON.stringify(snapshot));
  const script = fileURLToPath(new URL('./retention-inventory-report.mjs', import.meta.url));
  const run = args => spawnSync(process.execPath, [script, ...args], {encoding: 'utf8', timeout: 10000,
    env: {...process.env, OWNAPI_PG_PASSWORD: 'must-never-appear', OWNAPI_PG_SCHEMA: 'invalid-secret-config!'}});
  for (const args of [[], ['--help']]) { const result = run(args); assert.equal(result.status, 0); assert.match(result.stdout, /no database mode/); assert.equal(result.stderr, ''); }
  const result = run([`--request=${requestFile}`, `--snapshot=${snapshotFile}`]);
  assert.equal(result.status, 0, result.stderr); assert.deepEqual(JSON.parse(result.stdout), report);
  await writeFile(snapshotFile, JSON.stringify({...snapshot, secret: 'must-never-appear'}));
  const invalid = run([`--request=${requestFile}`, `--snapshot=${snapshotFile}`]);
  assert.equal(invalid.status, 2); assert.equal(invalid.stdout, '');
  assert.deepEqual(JSON.parse(invalid.stderr), {event: 'retention_inventory_error', code: 'retention_inventory_invalid'});
} finally { await rm(scratch, {recursive: true, force: true}); }
console.log('PASS retention inventory: explicit UTC cutoffs/periods, exact age boundaries, missing/future/unsupported clocks, scope/dependency separation and aggregate-only CLI');
