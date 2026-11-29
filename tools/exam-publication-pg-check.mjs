/** Exact human approvals and reference-only publication on disposable PostgreSQL. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createFixture} from '../server/owned-postgres/bootstrap.mjs';
import {importPackage,importBundledGoetheB2Package,importBundledIeltsPackage,promoteBundledGoetheB2Available,promoteBundledIeltsAvailable,buildApprovedExamAvailablePackage} from '../server/owned-postgres/package-importer.mjs';
import {EXAM_PUBLICATION_APPROVAL,applyExamPublicationApprovedReviews} from '../server/owned-postgres/exam-publication-approval.mjs';
import {recordContentReview,recordReviewerAuthority,readReviewPacket} from '../server/owned-postgres/content-review.mjs';
import {packageHash} from '../server/package-contract.mjs';

assert.equal(process.env.OWNAPI_PG_ALLOW,'1');
assert(['127.0.0.1','localhost'].includes(process.env.OWNAPI_PG_HOST));
assert(['hatoove_ci','hatoove_spike','hatoove_migration204_fixture'].includes(process.env.OWNAPI_PG_DATABASE));
const configs=[
 {id:'goethe-zertifikat-b2',file:'listening-package.json',load:importBundledGoetheB2Package,promote:promoteBundledGoetheB2Available,count:24},
 {id:'ielts-academic',file:'manifest.json',load:importBundledIeltsPackage,promote:promoteBundledIeltsAvailable,count:20},
];
const read=c=>JSON.parse(readFileSync(new URL(`../content/exams/${c.id}/${c.file}`,import.meta.url)));
const fixture=await createFixture();
try {
 const pool=fixture.migration;
 for(const c of configs) {
  const approval=EXAM_PUBLICATION_APPROVAL.exams.find(x=>x.examId===c.id),source=read(c);
  assert.equal(packageHash(source),approval.manifestSha256);
  assert.equal(approval.subjects.length,c.count);
  await c.load(pool);
  const snapshot=async()=>(await pool.query('SELECT * FROM content_version WHERE exam_id=$1 ORDER BY content_version_id',[c.id])).rows;
  const before=await snapshot();
  await assert.rejects(c.promote(pool),'Unreviewed available publication must fail');
  const client=await pool.connect();
  try {for(const item of approval.subjects) {
   const subject={kind:item.kind,examId:c.id,subjectId:item.subjectId,version:item.version,sha256:item.sha256};
   const current=await readReviewPacket(client,subject);
   assert.deepEqual(current.packet.subject,subject,'Exact content/format identity is pinned');
   assert.deepEqual(current.packet.requiredReview,{category:item.category,language:item.language});
   // The original packet hash is an audit receipt, including its original DB import
   // timestamps. A fresh fixture has different timestamps but the same subject hash.
   assert.match(item.packetSha256,/^[0-9a-f]{64}$/);
  }}finally{client.release();}
  assert.equal((await applyExamPublicationApprovedReviews(pool,c.id)).approved,c.count);
  const decisions=async()=>(await pool.query('SELECT * FROM content_review_decision WHERE exam_id=$1 ORDER BY decision_id',[c.id])).rows;
  const approved=await decisions();assert.equal(approved.length,c.count);
  assert(approved.every(x=>x.packet_sha256&&x.evidence_ref.includes('2026-11-29')));
  await applyExamPublicationApprovedReviews(pool,c.id);assert.deepEqual(await decisions(),approved);
  // A reference-only release can be preloaded without changing the selected head.
  await importPackage(pool,buildApprovedExamAvailablePackage(source,approval.availableRelease),{activation:'none'});
  await c.promote(pool);
  const head=async()=>(await pool.query('SELECT release_version FROM exam_release_head WHERE exam_id=$1',[c.id])).rows[0].release_version;
  assert.equal(await head(),approval.availableRelease);
  for(const form of source.forms)assert.equal((await pool.query('SELECT form_review_allowed($1,$2,$3,true) AS ok',[c.id,form.id,form.version])).rows[0].ok,true);
  await c.load(pool);await c.promote(pool);assert.equal(await head(),approval.availableRelease);
  assert.deepEqual(await snapshot(),before,'Approval/publication must not rewrite content identities');
  assert.deepEqual(await decisions(),approved,'Retry adds no duplicate approvals');
  const futureSet={...structuredClone(source.sets[0]),version:'v99'};
  const future={...structuredClone(source),release:{version:'v99',state:'internal',resumeBlockedReleases:[]},sets:[futureSet],media:[],writingTasks:[],rubrics:[]};
  await importPackage(pool,future);await c.promote(pool);assert.equal(await head(),'v99');
  await applyExamPublicationApprovedReviews(pool,c.id);
  assert.equal((await pool.query('SELECT review_status FROM effective_content_review($1)',[futureSet.setId+'@v99'])).rows[0].review_status,'unreviewed','Approval does not extend to future versions');
  console.log(`PASS ${c.id}: ${c.count} exact packets, denied-before-review, preloaded promotion, history, retry and future-head protection`);
 }
 // An explicit later rejection must survive startup; it blocks a new promotion.
 const c=configs[0],a=EXAM_PUBLICATION_APPROVAL.exams[0],item=a.subjects.find(x=>x.category==='educational');
 let client=await pool.connect();
 try {
  await client.query('BEGIN');
  const {rows:[prior]}=await client.query('SELECT * FROM content_review_decision WHERE exam_id=$1 AND subject_id=$2 ORDER BY revision DESC LIMIT 1',[c.id,item.subjectId]);
  await recordContentReview(client,{eventId:randomUUID(),subject:{kind:item.kind,examId:c.id,subjectId:item.subjectId,version:item.version,sha256:item.sha256},category:item.category,language:item.language,authorityId:prior.authority_id,expectedDecisionId:prior.decision_id,decision:'reject',packetSha256:item.packetSha256,evidenceRef:'fixture://later-rejection',evidenceSha256:'1'.repeat(64),rationale:'Synthetic later reviewer rejection for preservation proof.'});
  await client.query('COMMIT');
 }finally{client.release();}
 assert.equal((await applyExamPublicationApprovedReviews(pool,c.id)).approved,0);
 assert.equal((await pool.query('SELECT decision FROM content_review_decision WHERE exam_id=$1 AND subject_id=$2 ORDER BY revision DESC LIMIT 1',[c.id,item.subjectId])).rows[0].decision,'reject');
 await pool.query('UPDATE exam_release_head SET release_version=$1 WHERE exam_id=$2',[a.reviewedRelease,c.id]);
 await assert.rejects(c.promote(pool));
 // Revocation cannot be silently replaced by a bundled grant on restart.
 client=await pool.connect();
 try {
  await client.query('BEGIN');
  const {rows:[prior]}=await client.query("SELECT * FROM content_review_authority WHERE exam_id='ielts-academic' AND reviewer_id='ron-product-owner' AND category='audio' ORDER BY revision DESC LIMIT 1");
  await recordReviewerAuthority(client,{eventId:randomUUID(),reviewerId:prior.reviewer_id,reviewerName:prior.reviewer_name,examId:'ielts-academic',category:'audio',language:'en',action:'revoke',expectedAuthorityId:prior.authority_id,evidenceRef:'fixture://later-revocation',evidenceSha256:'2'.repeat(64),rationale:'Synthetic reviewer authority revocation for preservation proof.'});
  await client.query('COMMIT');
 }finally{client.release();}
 assert.equal((await applyExamPublicationApprovedReviews(pool,'ielts-academic')).authorityRevoked,true);
 console.log('PASS later rejection and authority revocation remain authoritative on restart');
} finally {await fixture.cleanup();}

const incomplete=await createFixture();
try {
 const original=JSON.parse(readFileSync(new URL('../content/exams/ielts-academic/releases/v1.json',import.meta.url)));
 await importPackage(incomplete.migration,original);
 await assert.rejects(applyExamPublicationApprovedReviews(incomplete.migration,'ielts-academic'),/approved_subject_mismatch/);
 assert.equal((await incomplete.migration.query("SELECT count(*)::int AS n FROM content_review_authority WHERE exam_id='ielts-academic'")).rows[0].n,0);
 await importBundledIeltsPackage(incomplete.migration);
 await assert.rejects(applyExamPublicationApprovedReviews(incomplete.migration,'ielts-academic',{mediaRoot:new URL('../.qa/nonexistent-audio/',import.meta.url).pathname}));
 assert.equal((await incomplete.migration.query("SELECT count(*)::int AS n FROM content_review_decision WHERE exam_id='ielts-academic'")).rows[0].n,0);
 assert.equal((await incomplete.migration.query("SELECT count(*)::int AS n FROM content_review_authority WHERE exam_id='ielts-academic'")).rows[0].n,0);
 console.log('PASS missing exact versions and unreadable audio refuse approval atomically');
}finally{await incomplete.cleanup();}
