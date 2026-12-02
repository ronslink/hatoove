/** Exact POOL-01 batch 5 upgrade and public practice checks against an isolated PostgreSQL fixture. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createFixture} from '../server/owned-postgres/bootstrap.mjs';
import {importDefaultPackage} from '../server/owned-postgres/package-importer.mjs';
import {createPostgresDatastore} from '../server/owned-postgres/adapter.mjs';
import {recordContentReview,recordReviewerAuthority} from '../server/owned-postgres/content-review.mjs';
import {POOL05_APPROVAL,applyPool05ApprovedReviews} from '../server/owned-postgres/pool-05-approval.mjs';
import {applyPool02ApprovedReviews} from '../server/owned-postgres/pool-02-approval.mjs';
import {applyPool03ApprovedReviews} from '../server/owned-postgres/pool-03-approval.mjs';
import {applyPool04ApprovedReviews} from '../server/owned-postgres/pool-04-approval.mjs';
import {normalisePracticeSet} from '../server/practice-sets.mjs';
import {splitSet} from './build-objective-migration.mjs';
import {buildPool05Release,TARGET} from './pool-05-release-build.mjs';

const env=process.env;
const local=['62567','62568'].includes(env.OWNAPI_PG_PORT)&&env.OWNAPI_PG_DATABASE==='hatoove_spike';
const ci=env.CI==='true'&&env.GITHUB_ACTIONS==='true'&&env.OWNAPI_PG_PORT==='5432'&&env.OWNAPI_PG_DATABASE==='hatoove_ci';
assert(env.OWNAPI_PG_ALLOW==='1'&&env.OWNAPI_PG_HOST==='127.0.0.1'&&(local||ci),'isolated pool release fixture required');
assert.equal(readFileSync(TARGET,'utf8').replaceAll('\r\n','\n'),buildPool05Release());
const batch=JSON.parse(readFileSync(new URL('../content/pool-01/batch-5.json',import.meta.url),'utf8'));
const meta=POOL05_APPROVAL,ids=meta.subjects.map(x=>x.setId+'@'+x.version);
const originalMode=env.B1PREP_CONTENT_MODE;env.B1PREP_CONTENT_MODE='public';
const noSecrets=value=>{if(!value||typeof value!=='object')return;for(const [key,item]of Object.entries(value)){assert(!/^(answer|correct|solution|why|script|transcript|explanations?|grammar|key)$/i.test(key),'learner secret '+key);noSecrets(item);}};
const decisions=async db=>(await db.migration.query('SELECT * FROM content_review_decision WHERE subject_id=ANY($1::text[]) ORDER BY decision_id',[ids])).rows;
const snapshot=async db=>{
  const result={};
  for(const [table,key]of [['content_version','content_version_id'],['content_rights','content_version_id'],['objective_set','set_id,version'],['objective_key','set_id,version']])
    result[table]=(await db.migration.query(`SELECT * FROM ${table} ORDER BY ${key}`)).rows;
  return result;
};
let db;
try {
  db=await createFixture({stopBefore:'0059-'});
  await importDefaultPackage(db.migration);
  await applyPool02ApprovedReviews(db.migration);
  await applyPool03ApprovedReviews(db.migration);
  await applyPool04ApprovedReviews(db.migration);
  const before=await snapshot(db);
  const priorDecisions=(await db.migration.query('SELECT * FROM content_review_decision ORDER BY decision_id')).rows;
  const priorAuthorities=(await db.migration.query('SELECT * FROM content_review_authority ORDER BY authority_id')).rows;
  await assert.rejects(applyPool05ApprovedReviews(db.migration),/pool05_approved_subject_mismatch/);
  assert.deepEqual((await db.migration.query('SELECT * FROM content_review_authority ORDER BY authority_id')).rows,priorAuthorities);
  assert.equal((await decisions(db)).length,0);
  await db.applyRemaining();
  const after=await snapshot(db);
  for(const [table,rows]of Object.entries(before)) {
    const key=row=>table==='objective_key'?row.set_id+'@'+row.version:row.content_version_id;
    const byIdentity=new Map(after[table].map(row=>[key(row),row]));
    for(const row of rows)assert.deepEqual(byIdentity.get(key(row)),row,'Historical '+table+' row preserved byte-for-byte');
    assert.equal(after[table].filter(row=>ids.includes(key(row))).length,3,'This tranche adds exactly its three identities; later migrations may add other identities');
  }
  const port=createPostgresDatastore({pool:db.learner}),owner=randomUUID();
  for(const subject of meta.subjects)assert.equal(await port.readObjectiveSet(owner,{setId:subject.setId,version:subject.version}),null,'Public policy denies imported-but-unreviewed set');
  assert.equal((await applyPool05ApprovedReviews(db.migration)).approved,3);
  const approved=await decisions(db);assert.equal(approved.length,3);
  assert(approved.every(row=>row.packet_sha256===meta.packetSha256&&row.evidence_ref.includes('2026-11-30')));
  for(const set of batch.sets) {
    const dto=await port.readObjectiveSet(owner,{setId:set.set_id,version:'v1'});
    assert(dto,'Approved set reaches actual public learner adapter');
    assert.equal(dto.review_status,'approved');assert.equal(dto.rights_status,'generated');noSecrets(dto);
    const normal=normalisePracticeSet(dto);assert.equal(normal.items.length,10);assert.equal(normal.material.letter,set.letter);assert.deepEqual(normal.material.bank,set.bank);for(const item of normal.items){assert.deepEqual(item.options.map(option=>option.value),set.bank.map(entry=>entry.id));assert.deepEqual(item.options.map(option=>option.text),set.bank.map(entry=>entry.word));}noSecrets(normal);
    assert.deepEqual(normal.items.map(item=>item.item_id),set.gaps.map(gap=>String(gap.n)),'Every served gap retains its exact authored identity');
    const {rows:[key]}=await db.migration.query('SELECT answers,explanations,transcript FROM objective_key WHERE set_id=$1 AND version=$2',[set.set_id,'v1']);
    const split=splitSet('SB2',{title:set.title,letter:set.letter,bank:set.bank,gaps:set.gaps});
    assert.deepEqual(key,{answers:split.answers,explanations:split.explanations,transcript:null});
    assert.equal(new Set(Object.values(key.answers)).size,10,'Each of ten bank keys is used once');
    assert.equal(set.bank.filter(entry=>!Object.values(key.answers).includes(entry.id)).length,5,'Exactly five bank distractors are unused');
    for(const item of normal.items)assert(item.options.some(option=>option.value===key.answers[item.item_id]),'Every imported key is selectable');
  }
  await assert.rejects(db.learner.query('SELECT * FROM objective_key'),error=>error.code==='42501');
  assert.equal((await db.migration.query("SELECT count(*)::int AS n FROM objective_set WHERE exam_id='telc-deutsch-b1' AND family='SB2'")).rows[0].n,6);
  assert.deepEqual(await snapshot(db),after,'Review decisions never rewrite immutable authored rows');
  const allDecisions=(await db.migration.query('SELECT * FROM content_review_decision ORDER BY decision_id')).rows;
  for(const prior of priorDecisions)assert.deepEqual(allDecisions.find(row=>row.decision_id===prior.decision_id),prior,'Earlier review decisions are retained exactly');
  assert.deepEqual((await db.migration.query('SELECT * FROM content_review_authority ORDER BY authority_id')).rows,priorAuthorities,'Existing granted authority is reused without a new grant');
  await applyPool05ApprovedReviews(db.migration);assert.deepEqual(await decisions(db),approved);
  assert.deepEqual(await db.applyRemaining(),[],'Upgrade fixture does not apply SQL twice');
  console.log('PASS historical rows preserved, exact three-set import, public denial/approval, actual DTO/key separation and retry');

  const subject=meta.subjects[0],prior=approved.find(row=>row.subject_id===ids[0]);
  const client=await db.migration.connect();
  try {
    await client.query('BEGIN');
    await recordContentReview(client,{eventId:randomUUID(),subject:{kind:'content',examId:meta.examId,subjectId:ids[0],version:'',sha256:subject.sha256},category:'educational',language:'',authorityId:prior.authority_id,expectedDecisionId:prior.decision_id,decision:'reject',packetSha256:meta.packetSha256,evidenceRef:'fixture://later-rejection',evidenceSha256:'1'.repeat(64),rationale:'Synthetic later rejection must survive release retry.'});
    await client.query('COMMIT');
  }finally{client.release();}
  const rejected=await decisions(db);
  assert.equal((await applyPool05ApprovedReviews(db.migration)).approved,0);assert.deepEqual(await decisions(db),rejected);
  assert.equal(await port.readObjectiveSet(owner,{setId:subject.setId,version:subject.version}),null,'Later rejection closes public serving');
  const c=await db.migration.connect();
  try {
    await c.query('BEGIN');
    const {rows:[head]}=await c.query("SELECT * FROM content_review_authority WHERE reviewer_id=$1 AND exam_id=$2 AND category='educational' AND language='' ORDER BY revision DESC LIMIT 1",[meta.reviewerId,meta.examId]);
    await recordReviewerAuthority(c,{eventId:randomUUID(),reviewerId:meta.reviewerId,reviewerName:meta.reviewerName,examId:meta.examId,category:'educational',language:'',action:'revoke',expectedAuthorityId:head.authority_id,evidenceRef:'fixture://later-revocation',evidenceSha256:'2'.repeat(64),rationale:'Synthetic authority revocation must survive release retry.'});
    await c.query('COMMIT');
  }finally{c.release();}
  assert.equal((await applyPool05ApprovedReviews(db.migration)).authorityRevoked,true);assert.deepEqual(await decisions(db),rejected);
  console.log('PASS later rejection and authority revocation remain authoritative');
  await db.cleanup();db=null;

  db=await createFixture();
  const actual=meta.subjects[2].sha256;meta.subjects[2].sha256='0'.repeat(64);
  const authorityBefore=(await db.migration.query('SELECT * FROM content_review_authority ORDER BY authority_id')).rows;
  try{await assert.rejects(applyPool05ApprovedReviews(db.migration),/pool05_approved_subject_mismatch/);}finally{meta.subjects[2].sha256=actual;}
  assert.deepEqual((await db.migration.query('SELECT * FROM content_review_authority ORDER BY authority_id')).rows,authorityBefore);
  assert.equal((await decisions(db)).length,0,'No partial approvals when final subject mismatches');
  assert.equal((await applyPool05ApprovedReviews(db.migration)).approved,3,'Fresh install uses the same exact approval');
  console.log('PASS fresh install and atomic refusal of a mismatched final approved subject');
} finally {
  if(db)await db.cleanup();
  if(originalMode===undefined)delete env.B1PREP_CONTENT_MODE;else env.B1PREP_CONTENT_MODE=originalMode;
}
