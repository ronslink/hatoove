#!/usr/bin/env node
/**
 * EXAM-S0 server contract hardening — REAL PostgreSQL discrimination (disposable database only).
 *
 * Synthetic content is inserted into a random disposable schema (`createFixture`): an objective set with v1 and
 * v2 that share item ids but have DIFFERENT keys, and writing tasks with simulated named review while one
 * rubric remains undecided. The guarded fixture ledger is not a human approval. Every learner is synthetic,
 * every grader is a stub, and no provider is called.
 *
 * Legs (each fails against base 88fa268):
 *   1. exact versions: v1/v2 read their own payload; omission 422; unknown pair 404; same item id, different key;
 *   2. recommendation `seen` is per (set, version), while the section aggregate stays factual;
 *   3. mistakes are latest per (set, version, item): a correct v2 answer does not clear a wrong v1 one; the
 *      order is deterministic and another owner sees none of it;
 *   4. public cannot be widened by the legacy flag, and an unknown mode serves nothing;
 *   5. an approved task with an unreviewed rubric is refused for new use in public mode; saved text/history
 *      stays readable while active prompt/rubric content is withheld;
 *   6. the worker fails an unsupported rubric before the grader is invoked (stub grader spy).
 *
 * Usage: node tools/exam-s0-server-pg-check.mjs [--list] [--only=<text>]   (OWNAPI_PG_*; never a live database)
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

import { createFixture } from '../server/owned-postgres/bootstrap.mjs';
import { createPostgresWorld } from '../server/owned-postgres/fixture.mjs';
import { createWorker, stubGrade } from '../server/owned-postgres/worker.mjs';
import { TELC_B1_WRITING_RUBRIC } from '../server/owned-postgres/content-seed.mjs';
import { syntheticContentReview } from './exam-s6-fixture.mjs';

const MODE_KEYS = ['B1PREP_CONTENT_MODE', 'B1PREP_SERVE_REVIEW', 'B1PREP_SERVE_RIGHTS'];
const PREVIOUS = Object.fromEntries(MODE_KEYS.map((key) => [key, process.env[key]]));
/** Set exactly these policy variables for the following requests; absent keys are unset. */
function mode(vars) {
  for (const key of MODE_KEYS) {
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
}
const PREVIEW = { B1PREP_CONTENT_MODE: 'internal-preview' };
const PUBLIC = {};

const SET = 'exam-s0.lv1.synthetic';
const SET_UNREVIEWED = 'exam-s0.lv1.unreviewed';
const KEYS = { v1: { 1: 'a', 2: 'b' }, v2: { 1: 'c', 2: 'b' } };
const TASK_GATED = 'exam-s0.writing.unreviewed-rubric';
const TASK_OPEN = 'exam-s0.writing.approved-rubric';
const TASK_UNREVIEWED = 'exam-s0.writing.unreviewed-task';
const RUBRIC_UNREVIEWED = 'exam-s0.rubric.unreviewed';
const RUBRIC_APPROVED = 'exam-s0.rubric.approved';
const BIND_GATED = { taskId: TASK_GATED, taskVersion: 'v1', rubricId: RUBRIC_UNREVIEWED, rubricVersion: 'v1' };
const BIND_OPEN = { taskId: TASK_OPEN, taskVersion: 'v1', rubricId: RUBRIC_APPROVED, rubricVersion: 'v1' };
const BIND_UNREVIEWED = { ...BIND_OPEN, taskId: TASK_UNREVIEWED };

let db, world, observer;
const sql = (text, params) => db.admin.query(text, params);
const syntheticRows = [];

async function contentRow(id, kind, family, review, payload) {
  const sha256 = createHash('sha256').update(JSON.stringify({ id, kind, family, payload })).digest('hex');
  await sql(`INSERT INTO content_version(content_version_id, kind, family, source_path, review_status, rights_status, content_sha256, exam_id)
             VALUES($1, $2, $3, 'synthetic:exam-s0-server-pg-check; no actual educational approval', $4, 'unknown', $5, 'telc-deutsch-b1')`,
  [id, kind, family, review, sha256]);
  await sql(`INSERT INTO content_rights(content_version_id, basis, decided_by, note)
             VALUES($1, 'generated', 'exam-s0-check', 'synthetic EXAM-S0 discrimination row in a disposable schema')`, [id]);
  syntheticRows.push({ id, review, sha256 });
}

async function seedSynthetic() {
  for (const [setId, version, review] of [[SET, 'v1', 'approved'], [SET, 'v2', 'approved'], [SET_UNREVIEWED, 'v1', 'unreviewed']]) {
    const id = `${setId}@${version}`;
    await contentRow(id, 'task', 'lv', review, { version, title: `synthetic ${version}`, items: [], answers: KEYS[version] });
    await sql(`INSERT INTO objective_set(set_id, version, exam_id, family, section, part, title, payload, item_count, media_required, content_version_id)
               VALUES($1, $2, 'telc-deutsch-b1', 'LV1', 'LV', 1, $3, $4::jsonb, 2, false, $5)`,
    [setId, version, `EXAM-S0 synthetic ${version}`, JSON.stringify({ title: `synthetic ${version}`, items: [] }), id]);
    await sql(`INSERT INTO objective_key(set_id, version, answers, explanations) VALUES($1, $2, $3::jsonb, '{}'::jsonb)`,
      [setId, version, JSON.stringify(KEYS[version])]);
  }
  for (const [rubricId, review] of [[RUBRIC_UNREVIEWED, 'unreviewed'], [RUBRIC_APPROVED, 'approved']]) {
    await contentRow(`${rubricId}@v1`, 'rubric', 'writing', review, { criteria: TELC_B1_WRITING_RUBRIC.criteria, maxTotal: 45 });
    await sql(`INSERT INTO rubric_version(rubric_id, version, family, criteria, max_total, content_version_id, exam_id)
               VALUES($1, 'v1', 'writing', $2::jsonb, 45, $3, 'telc-deutsch-b1')`,
    [rubricId, JSON.stringify(TELC_B1_WRITING_RUBRIC.criteria), `${rubricId}@v1`]);
  }
  for (const [taskId, rubricId, review] of [[TASK_GATED, RUBRIC_UNREVIEWED, 'approved'], [TASK_OPEN, RUBRIC_APPROVED, 'approved'], [TASK_UNREVIEWED, RUBRIC_APPROVED, 'unreviewed']]) {
    await contentRow(`${taskId}@v1`, 'task', 'writing', review, {
      register: 'du', topic: 'EXAM-S0 synthetisch', situation: 'Synthetische Situation.', adressat: 'Synthetisch (du)',
      leitpunkte: ['Punkt eins.', 'Punkt zwei.'], rubricId, rubricVersion: 'v1',
    });
    await sql(`INSERT INTO task_version(task_id, version, family, register, topic, situation, adressat, leitpunkte,
                                        rubric_id, rubric_version, content_version_id, exam_id)
               VALUES($1, 'v1', 'writing', 'du', 'EXAM-S0 synthetisch', 'Synthetische Situation.', 'Synthetisch (du)',
                      '["Punkt eins.","Punkt zwei."]'::jsonb, $2, 'v1', $3, 'telc-deutsch-b1')`,
    [taskId, rubricId, `${taskId}@v1`]);
  }
  // Current content is projected from named decisions, never from raw flags or a forged historical baseline.
  const ids = syntheticRows.map(row => row.id), approvedIds = syntheticRows.filter(row => row.review === 'approved').map(row => row.id).sort();
  assert.equal(approvedIds.length, 5);
  const rawBefore = (await sql('SELECT * FROM content_version WHERE content_version_id=ANY($1::text[]) ORDER BY content_version_id', [ids])).rows;
  const client = await db.migration.connect();
  try {
    await client.query('BEGIN');
    for (const row of syntheticRows) {
      const before = (await client.query('SELECT * FROM effective_content_review($1)', [row.id])).rows[0];
      assert.deepEqual([before.review_status, before.review_basis, before.blocked], ['unreviewed', 'none', false], 'raw approved flags confer no current review');
      if (row.review === 'approved') await syntheticContentReview(db, client, {
        kind: 'content', examId: 'telc-deutsch-b1', subjectId: row.id, version: '', sha256: row.sha256,
      });
      const after = (await client.query('SELECT * FROM effective_content_review($1)', [row.id])).rows[0];
      assert.deepEqual([after.review_status, after.review_basis, after.blocked],
        [row.review, row.review === 'approved' ? 'named_decision' : 'none', false]);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  assert.deepEqual((await sql('SELECT subject_id FROM content_review_decision WHERE subject_id=ANY($1::text[]) ORDER BY subject_id', [ids])).rows.map(row => row.subject_id), approvedIds);
  assert.equal((await sql('SELECT count(*)::int AS n FROM content_review_baseline WHERE subject_id=ANY($1::text[])', [ids])).rows[0].n, 0);
  assert.deepEqual((await sql('SELECT * FROM content_version WHERE content_version_id=ANY($1::text[]) ORDER BY content_version_id', [ids])).rows, rawBefore, 'simulated review never rewrites immutable source rows');
}

async function call(method, path, { cookie = null, body } = {}) {
  const headers = { accept: 'application/json', ...(cookie ? { cookie } : {}) };
  if (method !== 'GET') headers['content-type'] = 'application/json';
  const response = await world.api.handle({ method, path, headers, originChecked: true,
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
  let json = null;
  try { json = JSON.parse(response.body); } catch { /* not JSON */ }
  return { status: response.status, json, cookie: String(response.headers['set-cookie'] || '').split(';')[0] };
}

async function learner(tag) {
  await sql("DELETE FROM auth_throttle WHERE bucket = 'signup:global'");
  const res = await call('POST', '/api/auth/sign-up/email',
    { body: { name: `EXAM-S0 ${tag}`, email: `exam-s0-${tag}-${randomUUID().slice(0, 8)}@example.invalid`, password: 'pw-exam-s0-synthetic' } });
  assert.equal(res.status, 200, `sign-up ${tag}: ${JSON.stringify(res.json)}`);
  const account = await call('GET', '/api/v1/account', { cookie: res.cookie });
  // EXAM-S1: the registered telc preparation; every scoped read and write below names it explicitly.
  const preps = (await call('GET', '/api/v1/preparations', { cookie: res.cookie })).json.preparations.filter((p) => p.state === 'active');
  assert.equal(preps.length, 1, `sign-up ${tag}: one active preparation`);
  assert.equal(preps[0].exam_id, 'telc-deutsch-b1');
  return { cookie: res.cookie, id: account.json.id, prep: preps[0].id };
}

/** `path` with the learner's preparation appended as the query context. */
const scoped = (who, path) => `${path}${path.includes('?') ? '&' : '?'}preparationId=${who.prep}`;
const answer = (who, version, itemId, value) => call('POST', `/api/v1/objective-sets/${SET}/answers`,
  { cookie: who.cookie, body: { preparationId: who.prep, version, itemId, answer: value } });
const evidenceCount = async (owner) => (await sql('SELECT count(*)::int AS n FROM item_evidence WHERE owner_id = $1', [owner])).rows[0].n;
const mine = (items) => items.filter((item) => item.set_id === SET).map((item) => `${item.version}:${item.item_id}`);

const legs = [];
const check = (name, fn) => legs.push({ name, fn });

check('1. exact objective versions: own payloads, omission 422, unknown pair 404, same item id marked by its own key', async () => {
  mode(PREVIEW);
  const a = await learner('versions');
  for (const version of ['v1', 'v2']) {
    const res = await call('GET', scoped(a, `/api/v1/objective-sets/${SET}?version=${version}`), { cookie: a.cookie });
    assert.equal(res.status, 200, `${version}: ${JSON.stringify(res.json)}`);
    assert.equal(res.json.version, version);
    assert.equal(res.json.payload.title, `synthetic ${version}`);
    assert.ok(!JSON.stringify(res.json).includes('"answers"'), 'no key leaves the server');
  }
  const noVersion = await call('GET', scoped(a, `/api/v1/objective-sets/${SET}`), { cookie: a.cookie });
  assert.deepEqual([noVersion.status, noVersion.json.error], [422, 'invalid_version'], 'omitted version');
  assert.equal((await call('GET', scoped(a, `/api/v1/objective-sets/${SET}?version=v3`), { cookie: a.cookie })).status, 404, 'unknown pair');

  const omitted = await call('POST', `/api/v1/objective-sets/${SET}/answers`, { cookie: a.cookie, body: { preparationId: a.prep, itemId: '1', answer: 'a' } });
  assert.deepEqual([omitted.status, omitted.json.error], [422, 'invalid_version'], `an answer without a version must be refused, got ${omitted.status}`);
  assert.equal(await evidenceCount(a.id), 0, 'a refused answer records no evidence');
  // The same item id and the same answer, marked against each version's own key.
  assert.equal((await answer(a, 'v1', '1', 'c')).json.correct, false, 'v1 key for item 1 is "a"');
  assert.equal((await answer(a, 'v2', '1', 'c')).json.correct, true, 'v2 key for item 1 is "c"');
  assert.equal((await answer(a, 'v1', '1', 'a')).json.correct, true, 'explicit v1 still marks against v1');
  assert.equal((await answer(a, 'v3', '1', 'a')).status, 404, 'an unknown pair is not marked');
  const rows = (await sql('SELECT version FROM item_evidence WHERE owner_id = $1 ORDER BY answered_at', [a.id])).rows;
  assert.deepEqual(rows.map((r) => r.version), ['v1', 'v2', 'v1'], 'evidence records the exact version');
  return 'v1/v2 payloads exact; omission 422 with no evidence; "c" wrong under v1 and right under v2';
});

check('2. recommendation "seen" is per (set, version); the section aggregate stays factual', async () => {
  mode(PUBLIC); // only the synthetic APPROVED sets are servable, so the choice is deterministic
  const a = await learner('seen');
  // 0049 approves other sections too. Prime those with this synthetic learner's factual answers so
  // recommendation stays in LV; no approved content or serving policy is changed to isolate the test.
  const others = (await sql(`SELECT DISTINCT ON (s.section) s.set_id, s.version, k.answers
    FROM objective_set s JOIN objective_key k USING(set_id, version)
    JOIN reviewed_content_version c ON c.content_version_id=s.content_version_id
    WHERE s.exam_id='telc-deutsch-b1' AND s.section<>'LV' AND s.media_required=false
      AND c.review_status='approved' ORDER BY s.section,s.part,s.set_id,s.version`)).rows;
  for (const row of others) {
    const [itemId, value] = Object.entries(row.answers)[0];
    const primed = await call('POST', `/api/v1/objective-sets/${row.set_id}/answers`,
      {cookie:a.cookie,body:{preparationId:a.prep,version:row.version,itemId,answer:value}});
    assert.equal(primed.status,201,JSON.stringify(primed.json));
  }
  const first = await call('GET', scoped(a, '/api/v1/practice/next'), { cookie: a.cookie });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(first.json.set.set_id, SET, `public mode offers only approved content, got ${JSON.stringify(first.json.set)}`);
  assert.deepEqual([first.json.set.version, first.json.set.seen_items, first.json.reason], ['v1', 0, 'section_not_started']);
  assert.equal(first.json.preparation_id, a.prep);
  assert.equal((await answer(a, 'v1', '1', 'a')).status, 201);
  const second = await call('GET', scoped(a, '/api/v1/practice/next'), { cookie: a.cookie });
  assert.equal(second.json.set.version, 'v2', 'v1 evidence must not make the unseen v2 look seen');
  assert.equal(second.json.set.seen_items, 0, `v2 has no evidence of its own, got ${second.json.set.seen_items}`);
  assert.equal(second.json.evidence.attempts, 1, 'the section aggregate counts the factual activity');
  assert.equal((await answer(a, 'v2', '1', 'x')).status, 201);
  const third = await call('GET', scoped(a, '/api/v1/practice/next'), { cookie: a.cookie });
  assert.deepEqual([third.json.evidence.attempts, third.json.evidence.correct], [2, 1], 'aggregate across versions, factual');
  return 'next: v1 seen=0 -> after a v1 answer v2 seen=0; section attempts 1 then 2';
});

check('3. mistakes are latest per (set, version, item), ordered deterministically and owner-scoped', async () => {
  mode(PREVIEW);
  const b = await learner('mistakes');
  const c = await learner('stranger');
  const mistakes = async (who) => {
    const res = await call('GET', scoped(who, '/api/v1/practice/mistakes'), { cookie: who.cookie });
    assert.equal(res.status, 200, `mistakes: ${JSON.stringify(res.json)}`);
    assert.equal(res.json.preparation_id, who.prep);
    return res.json;
  };
  for (const [version, item, value] of [['v1', '1', 'c'], ['v2', '1', 'c']]) {
    // wrong under v1, then right under v2 — the v2 answer must NOT clear the v1 mistake
    assert.equal((await answer(b, version, item, value)).status, 201);
  }
  let list = await mistakes(b);
  assert.deepEqual(mine(list.items), ['v1:1'], `a correct v2 answer must not clear the wrong v1 one, got ${JSON.stringify(mine(list.items))}`);
  assert.equal((await answer(b, 'v2', '2', 'x')).status, 201); // wrong under v2
  assert.equal((await answer(b, 'v1', '2', 'x')).status, 201); // wrong under v1, newest
  list = await mistakes(b);
  assert.deepEqual(mine(list.items), ['v1:2', 'v2:2', 'v1:1'], 'newest first, one row per exact version and item');
  const again = await mistakes(b);
  assert.deepEqual(again.items, list.items, 'the same evidence yields the same list');
  assert.equal((await answer(b, 'v1', '1', 'a')).status, 201); // now right under v1
  list = await mistakes(b);
  assert.deepEqual(mine(list.items), ['v1:2', 'v2:2'], 'the latest v1 answer clears only the v1 mistake');
  /*
   * REDESIGN-01 A changed this assertion, on purpose.
   *
   * The old leg required that NO correct answer came back at all. That was the behaviour before migration
   * 0041: the mistakes list handed the learner their own wrong answer and nothing else, because the key is
   * not readable by the learner role. Now `reveal_objective_answer` returns ONE item's expected answer, and
   * only for an item this learner has already answered — so the row does carry `correct_answer`, and a leg
   * asserting its absence would fail while the product was working exactly as designed.
   *
   * What must still hold, and is asserted here instead:
   *   1. the whole KEY never leaves the server — no `answers`, and no object mapping item ids to answers;
   *   2. each row's `correct_answer` is that row's OWN expected answer from the fixture key, not a
   *      neighbour's — the exactness that the slice-A review proved a mutant could break;
   *   3. and every row here is an item this learner answered, which is the only condition under which a
   *      reveal is allowed at all.
   */
  assert.ok(list.items.every((item) => !('answers' in item)), 'the whole key is never returned');
  for (const item of list.items.filter((row) => row.set_id === SET)) {
    assert.equal(item.task, null, 'missing authored context does not fabricate a retry task');
    assert.equal(item.material, null, 'missing authored context leaves evidence readable');
    const expected = KEYS[item.version]?.[item.item_id];
    assert.ok(expected !== undefined, `the fixture key has ${item.version}:${item.item_id}`);
    assert.deepEqual(item.correct_answer, expected,
      `${item.version}:${item.item_id} reveals ITS OWN key (${expected}), not a neighbour's`);
  }
  const revealed = JSON.stringify(list.items.map((item) => item.correct_answer ?? null));
  assert.ok(!/"answers"/.test(JSON.stringify(list)), 'no key object is smuggled through any field');
  assert.equal(list.items.filter((item) => item.set_id === SET && item.your_answer === null).length, 0,
    'every listed row is an item this learner answered — the condition the reveal depends on');
  const stranger = await mistakes(c);
  assert.deepEqual(mine(stranger.items), [], 'another owner sees none of these mistakes');
  assert.deepEqual((await call('GET', scoped(c, '/api/v1/practice/progress'), { cookie: c.cookie })).json.totals.attempts, 0,
    'and none of the activity');
  // Naming the other learner's preparation is not a way in: a foreign context is a 404, never a list.
  assert.equal((await call('GET', scoped(b, '/api/v1/practice/mistakes'), { cookie: c.cookie })).status, 404,
    "another owner's preparation is indistinguishable from an absent one");
  return 'v1 mistake survives a correct v2; order v1:2, v2:2, v1:1 stable; v1 correct clears only v1; stranger empty';
});

check('4. public cannot be widened by the legacy flag; an unknown mode serves nothing', async () => {
  mode({ B1PREP_CONTENT_MODE: 'public', B1PREP_SERVE_REVIEW: 'approved+unreviewed' });
  const d = await learner('public');
  // The catalogue routes are preparation-scoped (EXAM-S1); the library routes are not.
  const catalogue = (path) => (['/api/v1/tasks', '/api/v1/objective-sets'].includes(path) ? scoped(d, path) : path);
  for (const path of ['/api/v1/tasks', '/api/v1/objective-sets', '/api/v1/vocab', '/api/v1/nouns', '/api/v1/guides']) {
    const res = await call('GET', catalogue(path), { cookie: d.cookie });
    assert.equal(res.status, 200, `${path}: ${JSON.stringify(res.json)}`);
    assert.deepEqual(res.json.filter((row) => row.review_status !== 'approved').map((row) => row.review_status), [],
      `${path}: public serves approved content only`);
  }
  const sets = (await call('GET', scoped(d, '/api/v1/objective-sets'), { cookie: d.cookie })).json.map((s) => `${s.set_id}@${s.version}`);
  // The catalogue orders family, part and set identity; versions of the same set have no promised order.
  // Compare exact membership (including duplicate detection) rather than PostgreSQL's order for tied rows.
  const approvedSyntheticSets = sets.filter(id => id.startsWith(`${SET}@`)).sort();
  assert.deepEqual(approvedSyntheticSets, [`${SET}@v1`, `${SET}@v2`], `the approved synthetic sets remain the positive control: ${JSON.stringify(approvedSyntheticSets)}`);
  assert.ok(!sets.includes(`${SET_UNREVIEWED}@v1`), 'an appended unreviewed version is withheld');
  const tasks = (await call('GET', scoped(d, '/api/v1/tasks'), { cookie: d.cookie })).json.map((t) => t.task_id);
  assert.deepEqual(tasks.filter(id => id.startsWith('exam-s0.')), [TASK_OPEN], 'a task whose rubric is unreviewed is not offered');
  const seeded = SET_UNREVIEWED;
  assert.equal((await call('GET', scoped(d, `/api/v1/objective-sets/${seeded}?version=v1`), { cookie: d.cookie })).status, 404);
  assert.equal((await call('POST', `/api/v1/objective-sets/${seeded}/answers`,
    { cookie: d.cookie, body: { preparationId: d.prep, version: 'v1', itemId: '1', answer: 'a' } })).status, 404);
  const created = await call('POST', '/api/v1/attempts', { cookie: d.cookie, body: { preparationId: d.prep, ...BIND_UNREVIEWED } });
  assert.deepEqual([created.status, created.json.error], [422, 'task_not_servable'], 'the appended unreviewed task is refused despite its approved rubric');

  mode({ B1PREP_CONTENT_MODE: 'publik' });
  assert.deepEqual((await call('GET', scoped(d, '/api/v1/objective-sets'), { cookie: d.cookie })).json, [], 'unknown mode: no sets');
  assert.equal((await call('GET', scoped(d, `/api/v1/objective-sets/${SET}?version=v1`), { cookie: d.cookie })).status, 404);
  assert.equal((await call('GET', scoped(d, '/api/v1/practice/next'), { cookie: d.cookie })).json.reason, 'nothing_available');
  assert.equal((await call('POST', '/api/v1/attempts', { cookie: d.cookie, body: { preparationId: d.prep, ...BIND_OPEN } })).status, 422);

  mode(PREVIEW);
  assert.equal((await call('GET', scoped(d, `/api/v1/objective-sets/${seeded}?version=v1`), { cookie: d.cookie })).status, 200,
    'preview control: the unreviewed seed is servable when explicitly opted into');
  return 'public+legacy flag: approved rows only, appended unreviewed set/answer 404 and task 422; unknown mode empty; preview control 200';
});

check('5. approved task with an unreviewed rubric: public mutations refused, history text retained and active content withheld', async () => {
  mode(PREVIEW);
  const e = await learner('history');
  const text = 'SYNTHETIC EXAM-S0: Liebe Anna, ich komme am Samstag. Viele Grüße.';
  const make = async () => {
    const attempt = await call('POST', '/api/v1/attempts', { cookie: e.cookie, body: { preparationId: e.prep, ...BIND_GATED } });
    assert.equal(attempt.status, 201, `preview may use it: ${JSON.stringify(attempt.json)}`);
    await call('PUT', `/api/v1/attempts/${attempt.json.id}`, { cookie: e.cookie, body: { expectedRevision: 1, text } });
    return attempt.json.id;
  };
  const submittedId = await make();
  const receipt = await call('POST', `/api/v1/attempts/${submittedId}/submissions`,
    { cookie: e.cookie, body: { expectedRevision: 2, eventId: randomUUID() } });
  assert.equal(receipt.status, 202);
  const failedAttempt = await make();
  const failedReceipt = await call('POST', `/api/v1/attempts/${failedAttempt}/submissions`,
    { cookie: e.cookie, body: { expectedRevision: 2, eventId: randomUUID() } });
  assert.equal(await world.store.worker.claim(failedReceipt.json.submissionId), true);
  assert.equal(await world.store.worker.fail(failedReceipt.json.submissionId, 'provider_unavailable'), true);
  const draftId = await make();
  const preview = await call('GET', `/api/v1/attempts/${draftId}`, { cookie: e.cookie });
  assert.deepEqual([preview.status, preview.json.text, preview.json.rubric.rubric_id, preview.json.rubric.provisional],
    [200, text, RUBRIC_UNREVIEWED, true], 'explicit preview retains the exact unreviewed rubric and provisional label');
  const previewResult = await call('GET', `/api/v1/submissions/${receipt.json.submissionId}`, { cookie: e.cookie });
  assert.equal(previewResult.json.assessment, null, 'this fixture is unfinished history, not a fabricated completed assessment');

  mode(PUBLIC);
  const before = await world.store.inspect.fingerprint();
  const refusedUses = [
    ['create', await call('POST', '/api/v1/attempts', { cookie: e.cookie, body: { preparationId: e.prep, ...BIND_GATED } })],
    // A revision names no preparation: it inherits its parent's exact context (EXAM-S1).
    ['revision', await call('POST', '/api/v1/attempts', { cookie: e.cookie, body: { parentSubmissionId: receipt.json.submissionId } })],
    ['submit', await call('POST', `/api/v1/attempts/${draftId}/submissions`, { cookie: e.cookie, body: { expectedRevision: 2, eventId: randomUUID() } })],
    ['retry', await call('POST', `/api/v1/submissions/${failedReceipt.json.submissionId}/retry`, { cookie: e.cookie })],
  ];
  const expectedRefusal = { create: [422, 'task_not_servable'], revision: [409, 'review_blocked'], submit: [409, 'review_blocked'], retry: [409, 'review_blocked'] };
  for (const [what, res] of refusedUses) {
    assert.deepEqual([res.status, res.json.error], expectedRefusal[what], `${what} must be refused in public: ${res.status} ${JSON.stringify(res.json)}`);
  }
  assert.equal(await world.store.inspect.fingerprint(), before, 'refused new uses write nothing');
  const read = await call('GET', `/api/v1/attempts/${draftId}`, { cookie: e.cookie });
  assert.deepEqual([read.status, read.json.text, read.json.blocked_reason, read.json.task, read.json.rubric],
    [200, text, 'review_blocked', null, null], 'saved draft text remains; active prompt and rubric are withheld');
  const result = await call('GET', `/api/v1/submissions/${receipt.json.submissionId}`, { cookie: e.cookie });
  assert.deepEqual([result.status, result.json.submission.text, result.json.blocked_reason, result.json.task, result.json.rubric, result.json.assessment],
    [200, text, 'review_blocked', null, null, null], 'pending history preserves owned text without exposing restricted content');
  const failed = await call('GET', `/api/v1/submissions/${failedReceipt.json.submissionId}`, { cookie: e.cookie });
  assert.deepEqual([failed.json.job.status, failed.json.job.failure_code], ['failed', 'provider_unavailable'], 'the unassessed failure is kept');
  const history = (await call('GET', scoped(e, '/api/v1/attempts'), { cookie: e.cookie })).json.attempts.map((a) => a.id).sort();
  assert.deepEqual(history, [submittedId, failedAttempt, draftId].sort());
  assert.ok((await call('GET', '/api/v1/export', { cookie: e.cookie })).json.submissions.some((s) => s.text === text && s.preparation_id === e.prep));
  const open = await call('POST', '/api/v1/attempts', { cookie: e.cookie, body: { preparationId: e.prep, ...BIND_OPEN } });
  assert.equal(open.status, 201, `control: an approved task with an approved rubric is usable in public, got ${JSON.stringify(open.json)}`);
  return 'public: create 422, revision/submit/retry 409 review_blocked, nothing written; owned text/failure/history/export kept and active content withheld; approved pair 201';
});

check('6. the worker fails an unsupported rubric before invoking the grader', async () => {
  mode(PREVIEW);
  const f = await learner('worker');
  const attempt = await call('POST', '/api/v1/attempts', { cookie: f.cookie, body: { preparationId: f.prep, ...BIND_OPEN } });
  assert.equal(attempt.status, 201, JSON.stringify(attempt.json));
  await call('PUT', `/api/v1/attempts/${attempt.json.id}`, { cookie: f.cookie, body: { expectedRevision: 1, text: 'Hallo. Synthetisch.' } });
  const receipt = await call('POST', `/api/v1/attempts/${attempt.json.id}/submissions`,
    { cookie: f.cookie, body: { expectedRevision: 2, eventId: randomUUID() } });
  assert.equal(receipt.status, 202);
  const graded = [];
  const worker = createWorker({ pool: db.worker, grade: (input) => { graded.push(input.submissionId); return stubGrade(input); } });
  for (let i = 0; i < 25; i += 1) if (!(await worker.runOnce()).claimed) break;
  const job = (await sql('SELECT status, failure_code FROM jobs WHERE submission_id = $1', [receipt.json.submissionId])).rows[0];
  assert.deepEqual([job.status, job.failure_code], ['failed', 'unsupported_rubric']);
  assert.ok(!graded.includes(receipt.json.submissionId), 'the grader was never called for the unsupported rubric');
  assert.equal((await sql('SELECT count(*)::int AS n FROM assessments WHERE submission_id = $1', [receipt.json.submissionId])).rows[0].n, 0);
  assert.equal((await sql('SELECT count(*)::int AS n FROM provider_attempt WHERE submission_id = $1', [receipt.json.submissionId])).rows[0].n, 0, 'unsupported rubric never creates an invocation intent');
  assert.equal((await sql("SELECT reserved FROM entitlements WHERE owner_id = $1 AND exam_id = 'telc-deutsch-b1'", [f.id])).rows[0].reserved, 0,
    'reservation refunded to the exam balance it was reserved from');
  const result = await call('GET', `/api/v1/submissions/${receipt.json.submissionId}`, { cookie: f.cookie });
  assert.equal(result.json.submission.text, 'Hallo. Synthetisch.', 'the text is preserved');
  return `failed unsupported_rubric; grader saw ${graded.length} other job(s) and not this one; refund; text kept`;
});

async function run() {
  if (process.argv.includes('--list')) { for (const leg of legs) console.log(leg.name); return 0; }
  const env = process.env;
  const local = ['62563', '62565', '62567', '62568'].includes(env.OWNAPI_PG_PORT) && env.OWNAPI_PG_DATABASE === 'hatoove_spike';
  const ci = env.CI === 'true' && env.GITHUB_ACTIONS === 'true' && env.OWNAPI_PG_PORT === '5432' && env.OWNAPI_PG_DATABASE === 'hatoove_ci';
  if (env.OWNAPI_PG_ALLOW !== '1' || env.OWNAPI_PG_HOST !== '127.0.0.1' || (!local && !ci)) throw Error('exam_s0_fixture_refused');
  mode(PREVIEW);
  db = await createFixture();
  const pg = createRequire(new URL('../server/owned-postgres/bootstrap.mjs', import.meta.url))('pg');
  observer = new pg.Pool({ ...db.config, max: 1 });
  world = await createPostgresWorld({ fixture: db });
  console.log('Fixture ' + db.schema + ' (synthetic named review only; no human approval)');
  const only = process.argv.find((a) => a.startsWith('--only='));
  await seedSynthetic();
  let passed = 0;
  const failures = [];
  for (const leg of legs) {
    if (only && !leg.name.toLowerCase().includes(only.split('=')[1].toLowerCase())) continue;
    try {
      const detail = await leg.fn();
      passed += 1;
      console.log(`PASS ${leg.name}${detail ? `  [${detail}]` : ''}`);
    } catch (error) {
      failures.push(leg.name);
      console.log(`FAIL ${leg.name}\n     ${String(error && error.message).split('\n')[0]}`);
    }
  }
  console.log(`\n${passed} passed, ${failures.length} failed (disposable PostgreSQL, restricted roles/RLS, synthetic content, stub grader)`);
  return failures.length ? 1 : 0;
}

let code = 1;
try {
  code = await run();
} finally {
  const errors = [];
  if (world) try { await world.teardown(); } catch (error) { errors.push(error); }
  if (db) try { await db.cleanup(); } catch (error) { errors.push(error); }
  if (observer && db) try {
    assert.equal((await observer.query('SELECT count(*)::int AS n FROM pg_namespace WHERE nspname=$1', [db.schema])).rows[0].n, 0);
    assert.equal((await observer.query('SELECT count(*)::int AS n FROM pg_roles WHERE rolname=ANY($1::text[])', [Object.values(db.roles)])).rows[0].n, 0);
  } catch (error) { errors.push(error); }
  if (observer) try { await observer.end(); } catch (error) { errors.push(error); }
  for (const key of MODE_KEYS) {
    if (PREVIOUS[key] === undefined) delete process.env[key];
    else process.env[key] = PREVIOUS[key];
  }
  if (errors.length) throw Error('exam_s0_fixture_cleanup_failed');
}
if (db) console.log('Disposable fixture schema and roles verified absent; policy environment restored.');
process.exitCode = code;
