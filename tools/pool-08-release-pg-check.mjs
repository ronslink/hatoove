/** Exact accepted HV3 text/audio upgrade and real public practice checks on a disposable database. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,copyFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createFixture} from '../server/owned-postgres/bootstrap.mjs';
import {createPostgresWorld} from '../server/owned-postgres/fixture.mjs';
import {importDefaultPackage} from '../server/owned-postgres/package-importer.mjs';
import {servablePartSetSql} from '../server/owned-postgres/adapter.mjs';
import {recordContentReview,recordReviewerAuthority} from '../server/owned-postgres/content-review.mjs';
import {POOL08_APPROVAL,applyPool08ApprovedReviews} from '../server/owned-postgres/pool-08-approval.mjs';
import {applyPool02ApprovedReviews} from '../server/owned-postgres/pool-02-approval.mjs';
import {applyPool03ApprovedReviews} from '../server/owned-postgres/pool-03-approval.mjs';
import {applyPool04ApprovedReviews} from '../server/owned-postgres/pool-04-approval.mjs';
import {applyPool05ApprovedReviews} from '../server/owned-postgres/pool-05-approval.mjs';
import {applyPool06ApprovedReviews} from '../server/owned-postgres/pool-06-approval.mjs';
import {applyPool07ApprovedReviews} from '../server/owned-postgres/pool-07-approval.mjs';
import {readMediaBytes} from '../server/media-contract.mjs';
import {packageHash} from '../server/package-contract.mjs';
import {splitSet} from './build-objective-migration.mjs';
import {buildPool08Release,TARGET} from './pool-08-release-build.mjs';

const env=process.env;
const local=['62588','62589'].includes(env.OWNAPI_PG_PORT)&&env.OWNAPI_PG_DATABASE==='hatoove_spike';
const ci=env.CI==='true'&&env.GITHUB_ACTIONS==='true'&&env.OWNAPI_PG_PORT==='5432'&&env.OWNAPI_PG_DATABASE==='hatoove_ci';
assert(env.OWNAPI_PG_ALLOW==='1'&&env.OWNAPI_PG_HOST==='127.0.0.1'&&(local||ci),'isolated pool release fixture required');
assert.equal(readFileSync(TARGET,'utf8').replaceAll('\r\n','\n'),buildPool08Release());
const batch=JSON.parse(readFileSync(new URL('../content/pool-01/batch-8.json',import.meta.url),'utf8'));
const media=JSON.parse(readFileSync(new URL('../content/exams/telc-deutsch-b1/pool-08-listening-media.json',import.meta.url),'utf8')).media;
const meta=POOL08_APPROVAL,setIds=meta.subjects.map(s=>s.setId),ids=[...meta.subjects.map(s=>s.setId+'@'+s.version),...meta.audio.map(s=>s.mediaId+'@'+s.version)];
const originalMode=env.B1PREP_CONTENT_MODE,originalMediaRoot=env.B1PREP_MEDIA_ROOT;
env.B1PREP_CONTENT_MODE='public';delete env.B1PREP_MEDIA_ROOT;
const noSecrets=value=>{if(!value||typeof value!=='object')return;for(const [key,item]of Object.entries(value)){assert(!/^(answer|correct|solution|why|script|transcript|explanations?|grammar|key)$/i.test(key),'learner secret '+key);noSecrets(item);}};
const decisions=async db=>(await db.migration.query('SELECT * FROM content_review_decision WHERE subject_id=ANY($1::text[]) ORDER BY decision_id',[ids])).rows;
const authorities=async db=>(await db.migration.query('SELECT * FROM content_review_authority ORDER BY authority_id')).rows;
const snapshot=async db=>{
  const result={};
  for(const [table,key]of [['content_version','content_version_id'],['content_rights','content_version_id'],['objective_set','set_id,version'],['objective_key','set_id,version'],['exam_media','media_id,version']])result[table]=(await db.migration.query(`SELECT * FROM ${table} ORDER BY ${key}`)).rows;
  return result;
};
const candidates=async db=>(await db.learner.query(`SELECT s.set_id FROM objective_set s JOIN reviewed_content_version c USING(content_version_id) LEFT JOIN content_rights cr USING(content_version_id) WHERE s.set_id=ANY($1::text[]) AND ${servablePartSetSql('$2','$3')} ORDER BY s.set_id`,[setIds,['approved'],['generated','licensed','commissioned']])).rows.map(r=>r.set_id);
async function appendDecision(db,item,decision,previous) {
  const client=await db.migration.connect();
  try{
    await client.query('BEGIN');
    await recordContentReview(client,{eventId:randomUUID(),subject:{kind:'content',examId:meta.examId,subjectId:item.subject_id,version:'',sha256:item.subject_sha256},category:item.category,language:item.language,authorityId:item.authority_id,expectedDecisionId:previous??item.decision_id,decision,packetSha256:meta.packetSha256,evidenceRef:'fixture://later-'+decision,evidenceSha256:'1'.repeat(64),rationale:'Synthetic subsequent decision must survive release replay.'});
    await client.query('COMMIT');
  }finally{client.release();}
}
let db,scratch;
try {
  db=await createFixture({stopBefore:'0062-'});
  await importDefaultPackage(db.migration,{initializeListening:true});
  for(const apply of [applyPool02ApprovedReviews,applyPool03ApprovedReviews,applyPool04ApprovedReviews,applyPool05ApprovedReviews,applyPool06ApprovedReviews,applyPool07ApprovedReviews])await apply(db.migration);
  const before=await snapshot(db),priorAuthorities=await authorities(db);
  const priorDecisions=(await db.migration.query('SELECT * FROM content_review_decision ORDER BY decision_id')).rows;
  await assert.rejects(applyPool08ApprovedReviews(db.migration),/pool08_approved_subject_mismatch/);
  assert.deepEqual(await authorities(db),priorAuthorities);assert.equal((await decisions(db)).length,0);
  await db.applyRemaining();
  const after=await snapshot(db);
  for(const [table,rows]of Object.entries(before)) {
    const key=row=>table==='objective_key'||table==='objective_set'?row.set_id+'@'+row.version:row.content_version_id;
    const byIdentity=new Map(after[table].map(row=>[key(row),row]));
    for(const row of rows)assert.deepEqual(byIdentity.get(key(row)),row,'Historical '+table+' row retained exactly');
    assert.equal(after[table].filter(row=>ids.includes(key(row))).length,['content_version','content_rights'].includes(table)?4:2);
  }
  assert.deepEqual(await candidates(db),[],'Unreviewed text and audio cannot be selected');
  assert.equal((await applyPool08ApprovedReviews(db.migration)).approved,4);
  const approved=await decisions(db);assert.equal(approved.length,4);
  assert(approved.every(r=>r.packet_sha256===meta.packetSha256&&r.evidence_ref.includes('2026-12-03')));
  assert.deepEqual(approved.filter(r=>r.category==='audio').map(r=>r.language),['de','de']);
  assert.deepEqual(await candidates(db),setIds,'Only exact accepted text/audio is now selectable');
  for(const [i,set]of batch.sets.entries()) {
    const {rows:[key]}=await db.migration.query('SELECT answers,explanations,transcript FROM objective_key WHERE set_id=$1 AND version=$2',[set.set_id,'v1']);
    const split=splitSet('HV3',{title:set.title,recordings:set.recordings,script:set.script,items:set.items});
    assert.deepEqual(key,{answers:split.answers,explanations:split.explanations,transcript:split.transcript});
    const {rows:[m]}=await db.migration.query('SELECT * FROM exam_media WHERE media_id=$1 AND version=$2',[meta.audio[i].mediaId,'v1']);
    assert.equal(m.content_version_id,ids[i+2]);assert.equal(m.sha256,meta.audio[i].wavSha256);
    assert.equal(packageHash(media[i]),meta.audio[i].descriptorSubjectSha256);
    assert.equal(createHash('sha256').update(await readMediaBytes(m)).digest('hex'),meta.audio[i].wavSha256);
  }
  const world=await createPostgresWorld({fixture:db}),port=world.store.port;
  const signup=await world.sessions.signUp({name:'Accepted HV3 fixture',email:`hv3-${randomUUID()}@example.invalid`,password:'synthetic-hv3-review-password'});
  const owner=(await world.sessions.getSession({cookie:String(signup.setCookie).split(';')[0]})).userId;
  const created=await port.createPreparation(owner,meta.examId),preparationId=(created.preparation??created).id;
  const visited=new Set(),acceptedAttempts=[];
  for(let turn=0;turn<6&&setIds.some(id=>!visited.has(id));turn++) {
    const served=await port.practiceSetForPart(owner,{preparationId,family:'HV3'});assert(served,'Public HV3 practice serves a playable set');
    assert(!visited.has(served.set.set_id),'No repeats before unseen accepted HV3 sets');visited.add(served.set.set_id);
    noSecrets(served.set);
    const source=batch.sets.find(s=>s.set_id===served.set.set_id);
    let firstCompleted=null;
    if(source){
      assert.equal(served.set.items.length,5);assert.equal(served.set.item_count,5);
      assert.deepEqual(served.set.items.map(i=>i.prompt),source.items.map(i=>i.statement));
      assert.deepEqual(served.set.items.map(i=>i.item_id),source.items.map(i=>String(i.n)));
      assert.deepEqual(served.set.material.recordings,source.recordings);
      const state=await port.readPracticePlayback(owner,served.attempt.attempt_id);
      assert.equal(state.items.length,1);assert.equal(state.items[0].media_id,source.recordings[0].mediaId);assert.equal(state.items[0].max_plays,2);
      const recording=source.recordings[0],attemptId=served.attempt.attempt_id;
      const begin={eventId:randomUUID(),mediaId:recording.mediaId,mediaVersion:recording.mediaVersion,expectedRevision:0,action:'begin'};
      const firstPlay=await port.mutatePracticePlayback(owner,attemptId,begin);
      const delivered=await port.readPracticeMedia(owner,attemptId,recording.mediaId,recording.mediaVersion);
      assert.equal(createHash('sha256').update(delivered.bytes).digest('hex'),meta.audio.find(m=>m.mediaId===recording.mediaId).wavSha256);
      await assert.rejects(port.readPracticeMedia(randomUUID(),attemptId,recording.mediaId,recording.mediaVersion),e=>e.code==='not_found');
      firstCompleted=await port.mutatePracticePlayback(owner,attemptId,{eventId:randomUUID(),mediaId:recording.mediaId,mediaVersion:recording.mediaVersion,
        expectedRevision:firstPlay.revision,playbackId:firstPlay.playback_id,action:'complete',positionMs:firstPlay.duration_ms});
      await assert.rejects(port.mutatePracticePlayback(owner,attemptId,{...begin,eventId:randomUUID(),expectedRevision:firstCompleted.revision}),
        e=>e.code==='practice_check_required','Practice replay still waits for checking even though HV3 has a two-play allowance');
      acceptedAttempts.push({attemptId,recording,begin});
    }
    const {rows:[key]}=await db.migration.query('SELECT answers FROM objective_key WHERE set_id=$1 AND version=$2',[served.set.set_id,served.set.version]);
    const checked=await port.checkPracticeAttempt(owner,{preparationId,attemptId:served.attempt.attempt_id,answers:served.set.items.map(item=>({item_id:item.item_id,answer:key.answers[item.item_id]}))});
    assert.equal(checked.correct_count,served.set.items.length,'Every exact boolean key is marked deterministically');
    if(source){
      const recording=source.recordings[0],attemptId=served.attempt.attempt_id;
      const secondPlay=await port.mutatePracticePlayback(owner,attemptId,{eventId:randomUUID(),mediaId:recording.mediaId,mediaVersion:recording.mediaVersion,
        expectedRevision:firstCompleted.revision,action:'begin'});
      assert.equal(secondPlay.plays_used,2,'Checked HV3 permits its second play');
      const secondBytes=await port.readPracticeMedia(owner,attemptId,recording.mediaId,recording.mediaVersion);
      assert.equal(createHash('sha256').update(secondBytes.bytes).digest('hex'),meta.audio.find(m=>m.mediaId===recording.mediaId).wavSha256);
      const ended=await port.mutatePracticePlayback(owner,attemptId,{eventId:randomUUID(),mediaId:recording.mediaId,mediaVersion:recording.mediaVersion,
        expectedRevision:secondPlay.revision,playbackId:secondPlay.playback_id,action:'complete',positionMs:secondPlay.duration_ms});
      await assert.rejects(port.mutatePracticePlayback(owner,attemptId,{eventId:randomUUID(),mediaId:recording.mediaId,mediaVersion:recording.mediaVersion,
        expectedRevision:ended.revision,action:'begin'}),e=>e.code==='playback_exhausted','A third HV3 play is refused');
    }
  }
  assert(setIds.every(id=>visited.has(id)),'Both accepted sets pass through the real learner practice path');
  await assert.rejects(db.learner.query('SELECT * FROM objective_key'),e=>e.code==='42501');
  assert.equal((await db.migration.query("SELECT count(*)::int AS n FROM objective_set WHERE exam_id=$1 AND family='HV3' AND version='v1'",[meta.examId])).rows[0].n,9);
  assert.deepEqual((await db.migration.query("SELECT count(*)::int AS sets,sum(item_count)::int AS items FROM objective_set WHERE exam_id=$1 AND version='v1'",[meta.examId])).rows[0],{sets:58,items:432});
  assert.deepEqual(await snapshot(db),after,'Review and practice never rewrite authored rows');
  const allDecisions=(await db.migration.query('SELECT * FROM content_review_decision ORDER BY decision_id')).rows;
  for(const prior of priorDecisions)assert.deepEqual(allDecisions.find(r=>r.decision_id===prior.decision_id),prior);
  await applyPool08ApprovedReviews(db.migration);assert.deepEqual(await decisions(db),approved);
  assert.deepEqual(await db.applyRemaining(),[]);
  console.log('PASS historical preservation, exact text/audio import, public practice/playback, private keys and idempotent retry');

  const pendingId=randomUUID();
  await db.admin.query(`INSERT INTO practice_attempt(attempt_id,owner_id,exam_id,preparation_id,set_id,version,family,section,item_count)
    VALUES($1,$2,$3,$4,$5,'v1','HV3','HV',5)`,[pendingId,owner,meta.examId,preparationId,setIds[1]]);
  const pendingAnswers=batch.sets[1].items.map(i=>({item_id:String(i.n),answer:i.answer}));
  const ownedSnapshot=async()=>(await db.admin.query('SELECT * FROM item_evidence WHERE owner_id=$1 ORDER BY evidence_id',[owner])).rows;
  const evidenceBefore=await ownedSnapshot();
  const second=acceptedAttempts.find(a=>a.recording.mediaId===meta.audio[1].mediaId);
  const priorRights=env.B1PREP_SERVE_RIGHTS;env.B1PREP_SERVE_RIGHTS='licensed';
  try{
    await assert.rejects(port.readPracticeMedia(owner,second.attemptId,second.recording.mediaId,'v1'),e=>e.code==='not_found');
    await assert.rejects(port.checkPracticeAttempt(owner,{preparationId,attemptId:pendingId,answers:pendingAnswers}),e=>e.code==='not_found');
  }finally{if(priorRights===undefined)delete env.B1PREP_SERVE_RIGHTS;else env.B1PREP_SERVE_RIGHTS=priorRights;}
  assert.deepEqual(await candidates(db),setIds);
  await appendDecision(db,approved.find(r=>r.subject_id===ids[0]),'reject');
  await appendDecision(db,approved.find(r=>r.subject_id===ids[3]),'withdraw');
  const rejected=await decisions(db);
  assert.equal((await applyPool08ApprovedReviews(db.migration)).approved,0);assert.deepEqual(await decisions(db),rejected);
  assert.deepEqual(await candidates(db),[],'Rejected text or withdrawn audio independently closes serving');
  for(const {attemptId,recording,begin}of acceptedAttempts){
    await assert.rejects(port.readPracticePlayback(owner,attemptId),e=>['not_found','media_unavailable'].includes(e.code));
    await assert.rejects(port.readPracticeMedia(owner,attemptId,recording.mediaId,recording.mediaVersion),e=>['not_found','media_unavailable'].includes(e.code));
    await assert.rejects(port.mutatePracticePlayback(owner,attemptId,{...begin,eventId:randomUUID(),expectedRevision:1}),e=>['not_found','media_unavailable'].includes(e.code));
    await assert.rejects(port.mutatePracticePlayback(owner,attemptId,begin),e=>['not_found','media_unavailable'].includes(e.code),'Prior begin receipt cannot bypass current admission');
  }
  await assert.rejects(port.checkPracticeAttempt(owner,{preparationId,attemptId:pendingId,answers:pendingAnswers}),e=>e.code==='media_unavailable');
  assert.deepEqual(await ownedSnapshot(),evidenceBefore,'Denied stale marking adds no evidence and retains existing results');
  assert.equal((await db.admin.query('SELECT state FROM practice_attempt WHERE attempt_id=$1',[pendingId])).rows[0].state,'open','Denied stale attempt remains saved');
  assert.equal(await port.practiceSetForPart(owner,{preparationId,family:'HV3',evidenceId:null}).then(s=>setIds.includes(s?.set.set_id)),false);
  for(const [category,language]of [['educational',''],['audio','de']]) {
    const client=await db.migration.connect();
    try{
      await client.query('BEGIN');
      const {rows:[head]}=await client.query('SELECT * FROM content_review_authority WHERE reviewer_id=$1 AND exam_id=$2 AND category=$3 AND language=$4 ORDER BY revision DESC LIMIT 1',[meta.reviewerId,meta.examId,category,language]);
      await recordReviewerAuthority(client,{eventId:randomUUID(),reviewerId:meta.reviewerId,reviewerName:meta.reviewerName,examId:meta.examId,category,language,action:'revoke',expectedAuthorityId:head.authority_id,evidenceRef:'fixture://later-revocation',evidenceSha256:'2'.repeat(64),rationale:'Synthetic authority revocation must survive release replay.'});
      await client.query('COMMIT');
    }finally{client.release();}
    const now=await authorities(db);
    assert.equal((await applyPool08ApprovedReviews(db.migration)).authorityRevoked,true);
    assert.deepEqual(await authorities(db),now,'Each revoked category is preserved independently');
    assert.deepEqual(await decisions(db),rejected);
  }
  const revoked=await authorities(db);
  assert.equal((await applyPool08ApprovedReviews(db.migration)).authorityRevoked,true);
  assert.deepEqual(await decisions(db),rejected);assert.deepEqual(await authorities(db),revoked);
  console.log('PASS later text rejection, audio withdrawal and both revoked authority scopes survive retry');
  await db.cleanup();db=null;

  db=await createFixture();
  const authorityBefore=await authorities(db);
  const actual=meta.audio[1].descriptorSubjectSha256;meta.audio[1].descriptorSubjectSha256='0'.repeat(64);
  try{await assert.rejects(applyPool08ApprovedReviews(db.migration),/pool08_approved_subject_mismatch/);}finally{meta.audio[1].descriptorSubjectSha256=actual;}
  assert.equal((await decisions(db)).length,0);assert.deepEqual(await authorities(db),authorityBefore);
  scratch=await mkdtemp(path.join(tmpdir(),'hatoove-pool08-media-'));
  for(const [i,m]of media.entries()){
    const dest=path.join(scratch,m.path.slice('content/exams/'.length));await mkdir(path.dirname(dest),{recursive:true});
    if(i===0)await copyFile(new URL('../'+m.path,import.meta.url),dest);
    else {const corrupt=readFileSync(new URL('../'+m.path,import.meta.url));corrupt[corrupt.length-1]^=1;await writeFile(dest,corrupt);}
  }
  env.B1PREP_MEDIA_ROOT=scratch;
  try{await assert.rejects(applyPool08ApprovedReviews(db.migration),e=>e.code==='media_integrity');}finally{delete env.B1PREP_MEDIA_ROOT;}
  assert.equal((await decisions(db)).length,0,'Corrupt final WAV rolls back earlier text/audio approvals');
  assert.deepEqual(await authorities(db),authorityBefore,'Corrupt final WAV rolls back any new authorities');
  const acceptedAudio=meta.audio;meta.audio=[];
  try{assert.equal((await applyPool08ApprovedReviews(db.migration)).approved,2);}finally{meta.audio=acceptedAudio;}
  assert.deepEqual(await candidates(db),[],'Approved text with unreviewed audio is denied in public');
  assert.equal((await applyPool08ApprovedReviews(db.migration)).approved,2,'Fresh install completes exact accepted audio after text approval');
  assert.deepEqual(await candidates(db),setIds);
  const freshAudio=(await decisions(db)).find(r=>r.subject_id===ids[2]);
  await appendDecision(db,freshAudio,'reject');
  assert.deepEqual(await candidates(db),[setIds[1]],'Explicit audio rejection also blocks its approved text');
  console.log('PASS fresh install, final audio subject mismatch and final WAV corruption refuse all partial writes');
} finally {
  if(db)await db.cleanup();if(scratch)await rm(scratch,{recursive:true,force:true});
  if(originalMode===undefined)delete env.B1PREP_CONTENT_MODE;else env.B1PREP_CONTENT_MODE=originalMode;
  if(originalMediaRoot===undefined)delete env.B1PREP_MEDIA_ROOT;else env.B1PREP_MEDIA_ROOT=originalMediaRoot;
}
