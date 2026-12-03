/** Real restricted-role coverage proof on an explicitly isolated synthetic PostgreSQL fixture. */
import assert from 'node:assert/strict';
import {randomUUID, createHash} from 'node:crypto';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createFixture} from '../server/owned-postgres/bootstrap.mjs';
import {importDefaultPackage, importBundledDtzPackage} from '../server/owned-postgres/package-importer.mjs';
import {readPoolCoverageSnapshot} from '../server/owned-postgres/pool-coverage.mjs';
import {buildPoolCoverageReport} from '../server/pool-coverage.mjs';
import {createExamCatalogue} from '../server/preparation-contract.mjs';
import {recordContentReview} from '../server/owned-postgres/content-review.mjs';
import {POOL_COMPLETE_APPROVAL, applyPoolCompleteApprovedReviews} from '../server/owned-postgres/pool-complete-approval.mjs';
import {applyPool02ApprovedReviews} from '../server/owned-postgres/pool-02-approval.mjs';
import {applyPool03ApprovedReviews} from '../server/owned-postgres/pool-03-approval.mjs';
import {applyPool04ApprovedReviews} from '../server/owned-postgres/pool-04-approval.mjs';
import {applyPool05ApprovedReviews} from '../server/owned-postgres/pool-05-approval.mjs';
import {applyPool06ApprovedReviews} from '../server/owned-postgres/pool-06-approval.mjs';
import {applyPool07ApprovedReviews} from '../server/owned-postgres/pool-07-approval.mjs';
import {applyPool08ApprovedReviews} from '../server/owned-postgres/pool-08-approval.mjs';
import {applyPool09ApprovedReviews} from '../server/owned-postgres/pool-09-approval.mjs';
import {syntheticContentReview} from './exam-s6-fixture.mjs';

const env = process.env;
const local = env.OWNAPI_PG_PORT === '62629' && env.OWNAPI_PG_DATABASE === 'hatoove_spike';
const ci = env.CI === 'true' && env.GITHUB_ACTIONS === 'true' && env.OWNAPI_PG_PORT === '5432' && env.OWNAPI_PG_DATABASE === 'hatoove_ci';
assert(env.OWNAPI_PG_ALLOW === '1' && env.OWNAPI_PG_HOST === '127.0.0.1' && (local || ci), 'isolated pool coverage fixture required');
const preserved = Object.fromEntries(['B1PREP_CONTENT_MODE', 'B1PREP_SERVE_REVIEW', 'B1PREP_SERVE_RIGHTS'].map(key => [key, env[key]]));
env.B1PREP_CONTENT_MODE = 'public'; env.B1PREP_SERVE_REVIEW = 'approved'; env.B1PREP_SERVE_RIGHTS = 'generated,licensed,commissioned';
const examId = 'telc-deutsch-b1';
const targets = ['LV1', 'LV2', 'LV3', 'SB1', 'SB2', 'HV1', 'HV2', 'HV3'].map(family => ({examId, family, version: 'v1', targetSets: 6}));
let db, scratch;
const coverage = async (requested = targets, options) => buildPoolCoverageReport(requested,
  await readPoolCoverageSnapshot(db.learner, requested, options), {provenance: 'database-derived'});
async function digest() {
  // Hash source/review facts locally; no content or learner records are emitted by this check.
  const hash = createHash('sha256');
  for (const [table, order] of [['content_version', 'content_version_id'], ['content_rights', 'content_version_id'],
    ['objective_set', 'set_id,version'], ['objective_key', 'set_id,version'], ['exam_media', 'media_id,version'],
    ['content_review_decision', 'decision_id'], ['content_review_authority', 'authority_id']]) {
    hash.update(JSON.stringify((await db.migration.query(`SELECT * FROM ${table} ORDER BY ${order}`)).rows));
  }
  return hash.digest('hex');
}
async function laterDecision(subjectId, decision) {
  const row = (await db.migration.query('SELECT * FROM content_review_decision WHERE subject_id=$1 ORDER BY revision DESC LIMIT 1', [subjectId])).rows[0];
  assert(row);
  const client = await db.migration.connect();
  try {
    await client.query('BEGIN');
    await recordContentReview(client, {eventId: randomUUID(), subject: {kind: 'content', examId, subjectId,
      version: '', sha256: row.subject_sha256}, category: row.category, language: row.language,
      authorityId: row.authority_id, expectedDecisionId: row.decision_id, decision,
      packetSha256: POOL_COMPLETE_APPROVAL.packetSha256, evidenceRef: 'fixture://pool-coverage-later-review',
      evidenceSha256: '1'.repeat(64), rationale: 'Synthetic coverage proof of a later review decision.'});
    await client.query('COMMIT');
  } finally { client.release(); }
}
function cli(args, variables) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('./pool-coverage-report.mjs', import.meta.url)), ...args],
      {env: {...env, ...variables}, stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; }); child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject); child.on('close', status => resolve({status, stdout, stderr}));
  });
}
try {
  db = await createFixture();
  await importDefaultPackage(db.migration, {initializeListening: true});
  await importBundledDtzPackage(db.migration);
  for (const apply of [applyPool02ApprovedReviews, applyPool03ApprovedReviews, applyPool04ApprovedReviews,
    applyPool05ApprovedReviews, applyPool06ApprovedReviews, applyPool07ApprovedReviews,
    applyPool08ApprovedReviews, applyPool09ApprovedReviews, applyPoolCompleteApprovedReviews]) await apply(db.migration);
  const before = await digest();
  const baseline = await coverage();
  assert.deepEqual(baseline.totals, {targetSets: 48, storedSets: 58, storedItems: 432, admittedSets: 48,
    admittedItems: 360, excludedDrillSets: 1, deficitSets: 0});
  assert(baseline.coverage.every(row => row.admittedSets === 6 && row.examStatus === 'eligible'));
  const higher = await coverage(targets.map(row => ({...row, targetSets: 7})));
  assert.equal(higher.totals.deficitSets, 8);
  for (const family of ['HV1', 'HV2', 'HV3', 'SB1']) {
    const row = higher.coverage.find(value => value.family === family);
    assert(row.storedSets >= row.targetSets && row.deficitSets === 1, 'stored-count mutant falsely closes ' + family);
  }
  const snapshot = await readPoolCoverageSnapshot(db.learner, targets);
  assert.equal(snapshot.sets.filter(row => row.family.startsWith('HV') && !row.servable).length, 9, 'recordingless historical seeds excluded');
  assert.equal(snapshot.sets.filter(row => row.kind === 'grammar-drill').length, 1);
  assert.equal((await coverage(targets.map(row => ({...row, version: 'v9999'})))).totals.admittedSets, 0);
  assert.equal((await coverage([{examId: 'missing-exam', family: 'LV1', version: 'v1', targetSets: 2}])).totals.deficitSets, 2);
  const disabled = await coverage(targets, {catalogue: createExamCatalogue({enabled: []})});
  assert.equal(disabled.totals.storedSets, 58); assert.equal(disabled.totals.admittedSets, 0);
  assert(disabled.coverage.every(row => row.examStatus === 'exam_unavailable'));
  const dtzFamily = (await db.learner.query("SELECT family FROM objective_set WHERE exam_id='dtz-a2-b1' ORDER BY family LIMIT 1")).rows[0].family;
  const dtz = await coverage([{examId: 'dtz-a2-b1', family: dtzFamily, version: 'v1', targetSets: 1}]);
  assert.equal(dtz.coverage[0].examStatus, 'release_unavailable'); assert.equal(dtz.totals.admittedSets, 0);
  await assert.rejects(db.learner.query('SELECT * FROM objective_key'), error => error.code === '42501');
  assert.equal(await digest(), before, 'reporting preserves all source and review facts');

  let probed = false;
  const guardedPool = {connect: async () => {
    const client = await db.learner.connect();
    return {release: () => client.release(), query: async (sql, params) => {
      const result = await client.query(sql, params);
      if (sql.startsWith('BEGIN')) {
        assert.equal((await client.query('SHOW transaction_read_only')).rows[0].transaction_read_only, 'on');
        assert.equal((await client.query('SHOW transaction_isolation')).rows[0].transaction_isolation, 'repeatable read');
        assert.equal((await client.query('SELECT current_user AS role')).rows[0].role, db.roles.learner);
        await client.query('SAVEPOINT read_only_probe');
        await assert.rejects(client.query('CREATE TABLE coverage_write_probe(id integer)'), error => error.code === '25006');
        await client.query('ROLLBACK TO SAVEPOINT read_only_probe'); probed = true;
      }
      return result;
    }};
  }};
  assert.equal(buildPoolCoverageReport(targets, await readPoolCoverageSnapshot(guardedPool, targets)).totals.admittedSets, 48);
  assert(probed);
  scratch = await mkdtemp(path.join(tmpdir(), 'pool-coverage-pg-'));
  const targetFile = path.join(scratch, 'targets.json'); await writeFile(targetFile, JSON.stringify(targets));
  const cliResult = await cli(['--mode=postgres', `--targets=${targetFile}`], {
    OWNAPI_PG_SCHEMA: db.schema, OWNAPI_PG_ROLE_PREFIX: db.schema, OWNAPI_PG_LEARNER_PASSWORD: 'synthetic-unused-trust-password'});
  assert.equal(cliResult.status, 0, cliResult.stderr); assert.deepEqual(JSON.parse(cliResult.stdout), baseline);
  assert.equal(await digest(), before);
  console.log('PASS 58/432 stored, 48/360 admitted, target7 deficit8, drill/recordingless exclusion, role denial, read-only transaction and PostgreSQL CLI');

  env.B1PREP_SERVE_RIGHTS = 'licensed';
  const narrowed = await coverage(); assert.equal(narrowed.totals.admittedSets, 0); assert.deepEqual(narrowed.policy.rights, ['licensed']);
  env.B1PREP_SERVE_RIGHTS = 'unknown'; assert.equal((await coverage()).totals.admittedSets, 0);
  env.B1PREP_SERVE_RIGHTS = 'generated,licensed,commissioned';
  env.B1PREP_CONTENT_MODE = 'invalid'; assert.equal((await coverage()).totals.admittedSets, 0);
  env.B1PREP_CONTENT_MODE = 'internal-preview'; env.B1PREP_SERVE_REVIEW = 'approved+unreviewed';
  const preview = await coverage(); assert.deepEqual(preview.policy.review, ['approved']); assert.equal(preview.totals.admittedSets, 48);
  env.B1PREP_CONTENT_MODE = 'public'; env.B1PREP_SERVE_REVIEW = 'approved';
  const meta = POOL_COMPLETE_APPROVAL;
  // Revocation between the release read and set query must not tear a repeatable-read snapshot.
  let changed = false;
  const interleaved = {connect: async () => {
    const client = await db.learner.connect();
    return {release: () => client.release(), query: async (sql, params) => {
      const result = await client.query(sql, params);
      if (!changed && sql.includes('current_release_eligibility')) {
        changed = true; await laterDecision(meta.subjects.at(-1).setId + '@v1', 'reject');
      }
      return result;
    }};
  }};
  assert.equal(buildPoolCoverageReport(targets, await readPoolCoverageSnapshot(interleaved, targets)).totals.admittedSets, 48);
  assert(changed); assert.equal((await coverage()).totals.admittedSets, 47);
  await laterDecision(meta.audio[0].mediaId + '@v1', 'withdraw'); assert.equal((await coverage()).totals.admittedSets, 46);
  const afterRevocation = await digest(); await coverage(); assert.equal(await digest(), afterRevocation);
  console.log('PASS narrowed rights/review, concurrent revocation snapshot consistency, later educational rejection and audio withdrawal');

  // Synthetic immutable imported identities isolate current membership, version and interaction decisions.
  const originalHead = (await db.migration.query('SELECT release_version FROM exam_release_head WHERE exam_id=$1', [examId])).rows[0].release_version;
  const syntheticTargets = ['v9001', 'v9002'].map(version => ({examId, family: 'LV1', version, targetSets: 1}));
  for (const version of ['v9001', 'v9002']) {
    const contentId = `coverage-import@${version}`;
    await db.migration.query(`INSERT INTO content_version(content_version_id,kind,family,source_path,review_status,rights_status,content_sha256,exam_id)
      VALUES($1,'task','LV1','content/exams/coverage/fixture.json','approved','generated',$2,$3)`, [contentId, 'f'.repeat(64), examId]);
    await db.migration.query(`INSERT INTO objective_set(set_id,version,exam_id,family,section,part,title,payload,item_count,media_required,content_version_id)
      VALUES('coverage-import',$1,$2,'LV1','LV',1,'Synthetic coverage fixture','{}',1,false,$3)`, [version, examId, contentId]);
    const client = await db.migration.connect();
    try {
      await client.query('BEGIN');
      await syntheticContentReview(db, client, {kind: 'content', examId, subjectId: contentId, version: '', sha256: 'f'.repeat(64)});
      await client.query('COMMIT');
    } finally { client.release(); }
  }
  assert.equal((await coverage(syntheticTargets)).totals.admittedSets, 0, 'imported identities absent from current release excluded');
  async function form(id, version, interaction) {
    await db.migration.query(`INSERT INTO exam_form(exam_id,form_id,version,blueprint_version,payload,sha256)
      VALUES($1,$2,'v1','v1','{}',$3)`, [examId, id, 'a'.repeat(64)]);
    await db.migration.query(`INSERT INTO exam_form_member(exam_id,form_id,form_version,position,set_id,set_version,interaction,item_count)
      VALUES($1,$2,'v1',1,'coverage-import',$3,$4,1)`, [examId, id, version, interaction]);
  }
  async function release(version, state, forms, blocked = [], blueprintVersion = 'v1') {
    await db.migration.query(`INSERT INTO exam_release(exam_id,version,blueprint_version,state,manifest,sha256,publisher)
      VALUES($1,$2,$6,$3,$4::jsonb,$5,'synthetic-coverage-check')`,
    [examId, version, state, JSON.stringify({release: {resumeBlockedReleases: blocked}}), 'b'.repeat(64), blueprintVersion]);
    for (const id of forms) await db.migration.query(`INSERT INTO exam_release_form(exam_id,release_version,form_id,form_version) VALUES($1,$2,$3,'v1')`, [examId, version, id]);
    await db.migration.query('UPDATE exam_release_head SET release_version=$2 WHERE exam_id=$1', [examId, version]);
  }
  await form('coverage-v2', 'v9002', 'single_choice');
  await release('v9001', 'available', ['coverage-v2']);
  assert.deepEqual((await coverage(syntheticTargets)).coverage.map(row => row.admittedSets), [0, 1], 'exact set version membership required');
  await form('coverage-v1', 'v9001', 'single_choice'); await form('coverage-v1-again', 'v9001', 'single_choice');
  await release('v9002', 'available', ['coverage-v2', 'coverage-v1', 'coverage-v1-again']);
  assert.equal((await coverage(syntheticTargets)).totals.admittedSets, 2, 'same interaction in multiple forms counts identity once');
  assert.equal((await coverage()).totals.admittedSets, 46, 'historical non-imported fallback remains compatible');
  await form('coverage-v1-mixed', 'v9001', 'matching_headlines');
  await release('v9003', 'available', ['coverage-v2', 'coverage-v1', 'coverage-v1-mixed']);
  assert.deepEqual((await coverage(syntheticTargets)).coverage.map(row => row.admittedSets), [0, 1], 'mixed current interactions exclude imported set');
  await release('v9004', 'available', ['coverage-v2'], ['v9004']);
  assert.equal((await coverage(syntheticTargets)).totals.admittedSets, 0, 'resume-blocked current release excluded');
  await release('v9005', 'hidden', ['coverage-v2']);
  assert.equal((await coverage(syntheticTargets)).totals.admittedSets, 0, 'hidden current release excluded');
  await db.migration.query('UPDATE exam_release_head SET release_version=$2 WHERE exam_id=$1', [examId, originalHead]);
  assert.equal((await coverage(syntheticTargets)).totals.admittedSets, 0, 'historical imported membership does not count');

  const originalBlueprint = (await db.migration.query(`SELECT b.payload FROM exam_release r JOIN exam_blueprint b
    ON b.exam_id=r.exam_id AND b.version=r.blueprint_version WHERE r.exam_id=$1 AND r.version=$2`, [examId, originalHead])).rows[0].payload;
  async function blueprint(version, payload) {
    await db.migration.query('INSERT INTO exam_blueprint(exam_id,version,payload,sha256) VALUES($1,$2,$3::jsonb,$4)',
      [examId, version, JSON.stringify(payload), 'c'.repeat(64)]);
    await release(version, 'available', [], [], version);
  }
  const fewerParts = structuredClone(originalBlueprint);
  for (const section of fewerParts.sections) section.parts = section.parts.filter(part => part.family !== 'LV1');
  await blueprint('v9101', fewerParts);
  const removedPart = (await coverage()).coverage.find(row => row.family === 'LV1');
  assert.equal(removedPart.storedSets, 6); assert.equal(removedPart.admittedSets, 0, 'historical fallback cannot expose a removed blueprint part');

  // A deliberately inconsistent fixture proves blueprint membership alone cannot widen route family syntax.
  const unsupported = structuredClone(originalBlueprint);
  unsupported.sections[0].parts.push({family: 'WRITING', itemCount: 1, interaction: 'single_choice', mediaRequired: false});
  await db.migration.query(`INSERT INTO objective_set(set_id,version,exam_id,family,section,part,title,payload,item_count,media_required,content_version_id)
    SELECT 'coverage-invalid-family','v1',$1,'WRITING','LV',1,'Synthetic route syntax fixture','{}',1,false,s.content_version_id
    FROM objective_set s JOIN reviewed_content_version c USING(content_version_id)
    WHERE s.exam_id=$1 AND s.family='LV1' AND s.version='v1' AND c.review_status='approved'
      AND c.source_path NOT LIKE 'content/exams/%' ORDER BY s.set_id LIMIT 1`, [examId]);
  await blueprint('v9102', unsupported);
  const unsupportedReport = await coverage([{examId, family: 'WRITING', version: 'v1', targetSets: 1}]);
  assert.equal(unsupportedReport.totals.storedSets, 1); assert.equal(unsupportedReport.totals.admittedSets, 0);
  const wrongExam = structuredClone(originalBlueprint); wrongExam.exam.id = 'different-exam';
  await blueprint('v9103', wrongExam);
  await assert.rejects(coverage(), /pool_coverage_unavailable/);
  const unavailableCli = await cli(['--mode=postgres', `--targets=${targetFile}`], {
    OWNAPI_PG_SCHEMA: db.schema, OWNAPI_PG_ROLE_PREFIX: db.schema, OWNAPI_PG_LEARNER_PASSWORD: 'synthetic-unused-trust-password'});
  assert.equal(unavailableCli.status, 1); assert.equal(unavailableCli.stdout, '');
  assert.deepEqual(JSON.parse(unavailableCli.stderr), {event: 'pool_coverage_error', code: 'pool_coverage_unavailable'});
  const invalidBlueprint = structuredClone(originalBlueprint); invalidBlueprint.sections = [];
  await blueprint('v9104', invalidBlueprint);
  await assert.rejects(coverage(), /pool_coverage_unavailable/);
  await db.migration.query('UPDATE exam_release_head SET release_version=$2 WHERE exam_id=$1', [examId, originalHead]);

  await db.migration.query(`INSERT INTO content_version(content_version_id,kind,family,source_path,review_status,rights_status,content_sha256,exam_id)
    VALUES('coverage-unreviewed-audio@v1','media','listening','fixture://coverage','unreviewed','generated',$1,$2)`, ['e'.repeat(64), examId]);
  await db.migration.query(`INSERT INTO exam_media(media_id,version,exam_id,path,sha256,byte_length,duration_ms,mime_type,content_version_id)
    SELECT 'coverage-unreviewed-audio','v1',exam_id,path,sha256,byte_length,duration_ms,mime_type,'coverage-unreviewed-audio@v1'
    FROM exam_media WHERE exam_id=$1 ORDER BY media_id LIMIT 1`, [examId]);
  const audioTargets = [];
  for (const [version, mediaId] of [['v9201', 'coverage-missing-audio'], ['v9202', 'coverage-unreviewed-audio']]) {
    const contentId = `coverage-audio@${version}`;
    await db.migration.query(`INSERT INTO content_version(content_version_id,kind,family,source_path,review_status,rights_status,content_sha256,exam_id)
      VALUES($1,'task','HV1','fixture://coverage','unreviewed','generated',$2,$3)`, [contentId, 'd'.repeat(64), examId]);
    await db.migration.query(`INSERT INTO objective_set(set_id,version,exam_id,family,section,part,title,payload,item_count,media_required,content_version_id)
      VALUES('coverage-audio',$1,$2,'HV1','HV',1,'Synthetic audio admission fixture',$3::jsonb,1,true,$4)`,
    [version, examId, JSON.stringify({recordings: [{id: 'clip', mediaId, mediaVersion: 'v1'}]}), contentId]);
    const client = await db.migration.connect();
    try {
      await client.query('BEGIN');
      await syntheticContentReview(db, client, {kind: 'content', examId, subjectId: contentId, version: '', sha256: 'd'.repeat(64)});
      await client.query('COMMIT');
    } finally { client.release(); }
    audioTargets.push({examId, family: 'HV1', version, targetSets: 1});
  }
  for (const mode of ['public', 'internal-preview']) {
    env.B1PREP_CONTENT_MODE = mode; env.B1PREP_SERVE_REVIEW = 'approved+unreviewed';
    const audioReport = await coverage(audioTargets);
    assert.equal(audioReport.totals.storedSets, 2); assert.equal(audioReport.totals.admittedSets, 0);
    assert.equal(audioReport.totals.deficitSets, 2, 'missing and unreviewed audio cannot satisfy coverage even in preview');
  }
  env.B1PREP_CONTENT_MODE = 'public'; env.B1PREP_SERVE_REVIEW = 'approved';
  await assert.rejects(db.learner.query('SELECT * FROM objective_key'), error => error.code === '42501');
  console.log('PASS imported current/exact-version membership, mixed interactions, duplicate membership, resume blocks, hidden release and historical fallback');
  console.log('PASS removed current blueprint part, unsupported route family, wrong-exam/malformed blueprint and fixed CLI failure');
  console.log('PASS approved listening text with missing or unreviewed audio remains excluded in public and preview modes');
} finally {
  if (db) await db.cleanup();
  if (scratch) await rm(scratch, {recursive: true, force: true});
  for (const [key, value] of Object.entries(preserved)) { if (value === undefined) delete env[key]; else env[key] = value; }
}
console.log('PASS pool coverage PostgreSQL fixture cleaned');
