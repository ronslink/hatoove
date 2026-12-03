/** Pure contract and CLI regression checks; no database, provider or browser. */
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {buildPoolCoverageReport, validateCoverageTargets, validateCoverageSnapshot} from '../server/pool-coverage.mjs';
import {parseCoverageArguments} from './pool-coverage-report.mjs';

const target = {examId: 'telc-deutsch-b1', family: 'HV1', version: 'v1', targetSets: 2};
const sample = {schemaVersion: 1, policy: {mode: 'public', review: ['approved'], rights: ['generated']},
  exams: [{examId: target.examId, status: 'eligible', releaseVersion: 'v3'}],
  sets: [{examId: target.examId, family: 'HV1', version: 'v1', setId: 'fixture-a', itemCount: 5, servable: true, kind: 'exam-format'},
    {examId: target.examId, family: 'HV1', version: 'v1', setId: 'fixture-b', itemCount: 5, servable: false, kind: 'exam-format'},
    {examId: target.examId, family: 'HV1', version: 'v1', setId: 'fixture-drill', itemCount: 12, servable: true, kind: 'grammar-drill'}]};
const report = buildPoolCoverageReport([target], sample);
assert.deepEqual(report.totals, {targetSets: 2, storedSets: 3, storedItems: 22, admittedSets: 1, admittedItems: 5, excludedDrillSets: 1, deficitSets: 1});
assert.equal(report.provenance, 'supplied-snapshot');
assert.equal(report.units, 'sets');
for (const count of [0, 1]) assert.equal(buildPoolCoverageReport([{...target, targetSets: count}], sample).totals.deficitSets, 0);
const separated = buildPoolCoverageReport([
  {...target, version: 'v2'}, {...target, examId: 'another-exam'}, {...target, family: 'new-family'}], sample);
assert.equal(separated.totals.storedSets, 0); assert.equal(separated.totals.deficitSets, 6);
assert.equal(separated.coverage.find(row => row.examId === 'another-exam').examStatus, 'exam_unavailable');
assert.equal(separated.coverage.find(row => row.family === 'new-family').examStatus, 'eligible');
const repeated = structuredClone(sample); repeated.sets.push({...sample.sets[0]});
assert.deepEqual(buildPoolCoverageReport([target], repeated), report, 'identical join duplicates count once');
repeated.sets.at(-1).family = 'HV2';
assert.throws(() => validateCoverageSnapshot(repeated), /pool_coverage_invalid/);
const unavailable = structuredClone(sample); unavailable.exams[0].status = 'release_unavailable';
assert.equal(buildPoolCoverageReport([target], unavailable).totals.admittedSets, 0);
assert.equal(buildPoolCoverageReport([target], unavailable).totals.storedSets, 3);
const reversed = structuredClone(sample); reversed.sets.reverse();
assert.deepEqual(buildPoolCoverageReport([target], reversed), report);
for (const bad of [null, [], [target, target], [{...target, unknown: true}], [{...target, targetSets: -1}],
  [{...target, targetSets: 0.1}], [{...target, targetSets: Number.MAX_SAFE_INTEGER + 1}],
  [{...target, targetSets: '2'}], [{...target, version: 'v1;SELECT'}], [{...target, examId: '../private'}],
  [{...target, family: ''}], Array(257).fill(target),
  [{...target, targetSets: Number.MAX_SAFE_INTEGER}, {...target, family: 'HV2'}]]) {
  assert.throws(() => validateCoverageTargets(bad), /pool_coverage_invalid/);
}
for (const mutate of [s => s.answer = 'secret', s => s.sets[0].transcript = 'secret',
  s => s.sets[0].itemCount = 101, s => s.sets[0].servable = 'true', s => s.sets[0].kind = 'drill',
  s => s.exams.push({...s.exams[0]}), s => s.policy.review = ['unreviewed'],
  s => s.policy.rights = ['unknown'], s => s.policy.rights = [], s => s.policy.mode = 'invalid',
  s => s.exams[0].releaseVersion = 'private text', s => s.sets = Array(10001).fill(s.sets[0])]) {
  const bad = structuredClone(sample); mutate(bad);
  assert.throws(() => validateCoverageSnapshot(bad), /pool_coverage_invalid/);
}
assert.throws(() => buildPoolCoverageReport([target], sample, {provenance: 'human-approved'}), /pool_coverage_invalid/);
for (const argv of [['--mode=postgres'], ['--mode=snapshot', '--targets=a'],
  ['--mode=postgres', '--targets=a', '--snapshot=b'], ['--mode=snapshot', '--targets=a', '--snapshot=b', '--generate'],
  ['--mode=postgres', '--targets=a', '--targets=b'], ['--help', '--mode=postgres'], ['--mode=postgres', '--targets=']]) {
  assert.throws(() => parseCoverageArguments(argv), /pool_coverage_invalid/);
}
assert.equal(parseCoverageArguments([]), null); assert.equal(parseCoverageArguments(['--help']), null);
const cli = fileURLToPath(new URL('./pool-coverage-report.mjs', import.meta.url));
const scratch = await mkdtemp(path.join(tmpdir(), 'pool-coverage-check-'));
try {
  const targetsPath = path.join(scratch, 'targets.json'), snapshotPath = path.join(scratch, 'snapshot.json');
  await writeFile(targetsPath, JSON.stringify([target])); await writeFile(snapshotPath, JSON.stringify(sample));
  const run = args => spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8', timeout: 10000,
    env: {...process.env, OWNAPI_PG_SCHEMA: 'secret-invalid-schema!', OWNAPI_PG_PASSWORD: 'must-never-appear'}});
  for (const args of [[], ['--help']]) {
    const result = run(args); assert.equal(result.status, 0); assert.match(result.stdout, /No default target/); assert.equal(result.stderr, '');
  }
  const success = run(['--mode=snapshot', `--targets=${targetsPath}`, `--snapshot=${snapshotPath}`]);
  assert.equal(success.status, 0, success.stderr); assert.deepEqual(JSON.parse(success.stdout), report);
  assert(!/fixture-a|transcript|must-never-appear|secret-invalid-schema/.test(success.stdout));
  for (const args of [['--mode=postgres', '--targets=missing', '--unknown=secret'],
    ['--mode=snapshot', `--targets=${targetsPath}`, '--snapshot=missing-secret-file']]) {
    const result = run(args); assert.equal(result.status, 2); assert.equal(result.stdout, '');
    assert.deepEqual(JSON.parse(result.stderr), {event: 'pool_coverage_error', code: 'pool_coverage_invalid'});
  }
  await writeFile(targetsPath, JSON.stringify([{...target, targetSets: 'secret'}]));
  const malformed = run(['--mode=postgres', `--targets=${targetsPath}`]);
  assert.equal(malformed.status, 2, 'invalid targets rejected before PostgreSQL configuration');
  assert(!/secret|password/.test(malformed.stderr));
  // The read path imports the two actual shared serving boundaries, without maintaining a private SQL approximation.
  const source = await readFile(new URL('../server/owned-postgres/pool-coverage.mjs', import.meta.url), 'utf8');
  assert.match(source, /servablePartSetSql\('\$2', '\$3'\)/);
  assert.match(source, /readCurrentReleaseEligibility\(client, examId/);
  assert.match(source, /BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/);
} finally { await rm(scratch, {recursive: true, force: true}); }
console.log('PASS pool coverage: explicit targets, strict snapshots, identity deduplication, set deficits, admission/exam/version separation and fail-closed offline CLI');
