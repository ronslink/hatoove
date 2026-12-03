/** Exact accepted HV2/HV3/SB1 pool upgrade and real public practice checks on a disposable database. */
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
import {POOL_COMPLETE_APPROVAL,applyPoolCompleteApprovedReviews} from '../server/owned-postgres/pool-complete-approval.mjs';
import {applyPool02ApprovedReviews} from '../server/owned-postgres/pool-02-approval.mjs';
import {applyPool03ApprovedReviews} from '../server/owned-postgres/pool-03-approval.mjs';
import {applyPool04ApprovedReviews} from '../server/owned-postgres/pool-04-approval.mjs';
import {applyPool05ApprovedReviews} from '../server/owned-postgres/pool-05-approval.mjs';
import {applyPool06ApprovedReviews} from '../server/owned-postgres/pool-06-approval.mjs';
import {applyPool07ApprovedReviews} from '../server/owned-postgres/pool-07-approval.mjs';
import {applyPool08ApprovedReviews} from '../server/owned-postgres/pool-08-approval.mjs';
import {applyPool09ApprovedReviews} from '../server/owned-postgres/pool-09-approval.mjs';
import {readMediaBytes} from '../server/media-contract.mjs';
import {packageHash} from '../server/package-contract.mjs';
import {splitSet} from './build-objective-migration.mjs';
import {buildPoolCompleteRelease,TARGET,sourceBatches,mediaDocuments,authoredSet} from './pool-complete-release-build.mjs';

const env=process.env;
const local=['62618','62619'].includes(env.OWNAPI_PG_PORT)&&env.OWNAPI_PG_DATABASE==='hatoove_spike';
const ci=env.CI==='true'&&env.GITHUB_ACTIONS==='true'&&env.OWNAPI_PG_PORT==='5432'&&env.OWNAPI_PG_DATABASE==='hatoove_ci';
assert(env.OWNAPI_PG_ALLOW==='1'&&env.OWNAPI_PG_HOST==='127.0.0.1'&&(local||ci),'isolated pool release fixture required');
assert.equal(readFileSync(TARGET,'utf8').replaceAll('\r\n','\n'),buildPoolCompleteRelease());
const batches=sourceBatches(),sets=batches.flatMap(b=>b.sets);
const media=mediaDocuments().flatMap(d=>d.media);
const meta=POOL_COMPLETE_APPROVAL,setIds=meta.subjects.map(s=>s.setId),ids=[...meta.subjects.map(s=>s.setId+'@'+s.version),...meta.audio.map(s=>s.mediaId+'@'+s.version)];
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
  db=await createFixture({stopBefore:'0064-'});
  await importDefaultPackage(db.migration,{initializeListening:true});
  for(const apply of [applyPool02ApprovedReviews,applyPool03ApprovedReviews,applyPool04ApprovedReviews,applyPool05ApprovedReviews,applyPool06ApprovedReviews,applyPool07ApprovedReviews,applyPool08ApprovedReviews,applyPool09ApprovedReviews])await apply(db.migration);
  const before=await snapshot(db),priorAuthorities=await authorities(db);
  const priorDecisions=(await db.migration.query('SELECT * FROM content_review_decision ORDER BY decision_id')).rows;
  await assert.rejects(applyPoolCompleteApprovedReviews(db.migration),/pool_complete_approved_subject_mismatch/);
  assert.deepEqual(await authorities(db),priorAuthorities);assert.equal((await decisions(db)).length,0);
  await db.applyRemaining();
  const after=await snapshot(db);
  for(const [table,rows]of Object.entries(before)) {
    const key=row=>table==='objective_key'||table==='objective_set'?row.set_id+'@'+row.version:row.content_version_id;
    const byIdentity=new Map(after[table].map(row=>[key(row),row]));
    for(const row of rows)assert.deepEqual(byIdentity.get(key(row)),row,'Historical '+table+' row retained exactly');
    const expected=({content_version:13,content_rights:13,objective_set:7,objective_key:7,exam_media:6})[table];
    assert.equal(after[table].filter(row=>ids.includes(key(row))).length,expected);
  }
  assert.deepEqual(await candidates(db),[],'Unreviewed text and audio cannot be selected');
  assert.equal((await applyPoolCompleteApprovedReviews(db.migration)).approved,13);
  const approved=await decisions(db);assert.equal(approved.length,13);
  assert(approved.every(r=>r.packet_sha256===meta.packetSha256&&r.evidence_ref.includes('2026-12-03')));
  assert.equal(approved.filter(r=>r.category==='educational').length,7);
  assert.deepEqual(approved.filter(r=>r.category==='audio').map(r=>r.language),Array(6).fill('de'));
  assert.deepEqual(await candidates(db),setIds,'All exact accepted subjects become selectable');
  for(const set of sets) {
    const {rows:[key]}=await db.migration.query('SELECT answers,explanations,transcript FROM objective_key WHERE set_id=$1 AND version=$2',[set.set_id,'v1']);
    const split=splitSet(set.family,authoredSet(set));
    assert.deepEqual(key,{answers:split.answers,explanations:split.explanations,transcript:split.transcript});
  }
  for(const [i,subject]of meta.audio.entries()) {
    const {rows:[m]}=await db.migration.query('SELECT * FROM exam_media WHERE media_id=$1 AND version=$2',[subject.mediaId,'v1']);
    assert.equal(m.content_version_id,subject.mediaId+'@v1');assert.equal(m.sha256,subject.wavSha256);
    assert.equal(packageHash(media[i]),subject.descriptorSubjectSha256);
    assert.equal(createHash('sha256').update(await readMediaBytes(m)).digest('hex'),subject.wavSha256);
  }
  const world=await createPostgresWorld({fixture:db}),port=world.store.port;
  const signup=await world.sessions.signUp({name:'Accepted pool fixture',email:`pool-${randomUUID()}@example.invalid`,password:'synthetic-pool-review-password'});
  const owner=(await world.sessions.getSession({cookie:String(signup.setCookie).split(';')[0]})).userId;
  const created=await port.createPreparation(owner,meta.examId),preparationId=(created.preparation??created).id;
  const acceptedAttempts=[],acceptedVisited=new Set();
  for(const family of ['HV2','HV3','SB1']) {
    const visited=new Set();
    for(let turn=0;turn<6;turn++) {
      const served=await port.practiceSetForPart(owner,{preparationId,family});assert(served,'Public practice serves '+family);
      assert(!visited.has(served.set.set_id),'No repeats before all six '+family+' sets');visited.add(served.set.set_id);
      assert.notEqual(served.set.practice_kind,'grammar-drill');noSecrets(served.set);
      const source=sets.find(s=>s.set_id===served.set.set_id),attemptId=served.attempt.attempt_id;
      let firstCompleted=null;
      if(source) {
        acceptedVisited.add(source.set_id);
        const items=source.items??source.gaps;
        assert.equal(served.set.items.length,items.length);assert.equal(served.set.item_count,items.length);
        assert.deepEqual(served.set.items.map(i=>i.item_id),items.map(i=>String(i.n)));
        if(family==='SB1') {
          assert.equal(served.set.material.letter,source.letter);
          for(const [i,item]of served.set.items.entries()) {
            assert.deepEqual(item.options.map(o=>o.value),['a','b','c']);
            assert.deepEqual(item.options.map(o=>o.text),['a','b','c'].map(k=>source.gaps[i].options[k]));
          }
        } else {
          assert.deepEqual(served.set.items.map(i=>i.prompt),source.items.map(i=>i.statement));
          assert.deepEqual(served.set.material.recordings,source.recordings);
          const state=await port.readPracticePlayback(owner,attemptId),recording=source.recordings[0];
          assert.equal(state.items.length,1);assert.equal(state.items[0].media_id,recording.mediaId);assert.equal(state.items[0].max_plays,2);
          const begin={eventId:randomUUID(),mediaId:recording.mediaId,mediaVersion:recording.mediaVersion,expectedRevision:0,action:'begin'};
          const firstPlay=await port.mutatePracticePlayback(owner,attemptId,begin);
          const delivered=await port.readPracticeMedia(owner,attemptId,recording.mediaId,recording.mediaVersion);
          assert.equal(createHash('sha256').update(delivered.bytes).digest('hex'),meta.audio.find(m=>m.mediaId===recording.mediaId).wavSha256);
          await assert.rejects(port.readPracticeMedia(randomUUID(),attemptId,recording.mediaId,recording.mediaVersion),e=>e.code==='not_found');
          firstCompleted=await port.mutatePracticePlayback(owner,attemptId,{eventId:randomUUID(),mediaId:recording.mediaId,mediaVersion:recording.mediaVersion,expectedRevision:firstPlay.revision,playbackId:firstPlay.playback_id,action:'complete',positionMs:firstPlay.duration_ms});
          await assert.rejects(port.mutatePracticePlayback(owner,attemptId,{...begin,eventId:randomUUID(),expectedRevision:firstCompleted.revision}),e=>e.code==='practice_check_required','Second play requires checking');
          acceptedAttempts.push({attemptId,recording,begin});
        }
      }
      const {rows:[key]}=await db.migration.query('SELECT answers FROM objective_key WHERE set_id=$1 AND version=$2',[served.set.set_id,served.set.version]);
      const request={preparationId,attemptId,answers:served.set.items.map(item=>({item_id:item.item_id,answer:key.answers[item.item_id]}))};
      if(source)await assert.rejects(port.checkPracticeAttempt(randomUUID(),request),e=>e.code==='not_found','Another owner cannot mark this attempt');
      const checked=await port.checkPracticeAttempt(owner,request);
      assert.equal(checked.correct_count,served.set.items.length,'All exact keys mark deterministically');
      if(source&&family!=='SB1') {
        const recording=source.recordings[0];
        const secondPlay=await port.mutatePracticePlayback(owner,attemptId,{eventId:randomUUID(),mediaId:recording.mediaId,mediaVersion:recording.mediaVersion,expectedRevision:firstCompleted.revision,action:'begin'});
        assert.equal(secondPlay.plays_used,2,'Checked listening practice permits its second play');
        const delivered=await port.readPracticeMedia(owner,attemptId,recording.mediaId,recording.mediaVersion);
        assert.equal(createHash('sha256').update(delivered.bytes).digest('hex'),meta.audio.find(m=>m.mediaId===recording.mediaId).wavSha256);
        const ended=await port.mutatePracticePlayback(owner,attemptId,{eventId:randomUUID(),mediaId:recording.mediaId,mediaVersion:recording.mediaVersion,expectedRevision:secondPlay.revision,playbackId:secondPlay.playback_id,action:'complete',positionMs:secondPlay.duration_ms});
        await assert.rejects(port.mutatePracticePlayback(owner,attemptId,{eventId:randomUUID(),mediaId:recording.mediaId,mediaVersion:recording.mediaVersion,expectedRevision:ended.revision,action:'begin'}),e=>e.code==='playback_exhausted','A third play is refused');
      }
    }
    assert.equal(visited.size,6);
    assert.equal([...visited].filter(id=>setIds.includes(id)).length,family==='SB1'?1:3);
  }
  assert.deepEqual([...acceptedVisited].sort(),setIds);
  await assert.rejects(db.learner.query('SELECT * FROM objective_key'),e=>e.code==='42501');
  assert.deepEqual((await db.migration.query("SELECT count(*)::int AS sets,sum(item_count)::int AS items FROM objective_set WHERE exam_id=$1 AND version='v1'",[meta.examId])).rows[0],{sets:58,items:432});
  const usable=(await db.learner.query(`SELECT s.family,count(*)::int AS sets,sum(s.item_count)::int AS items FROM objective_set s JOIN reviewed_content_version c USING(content_version_id) LEFT JOIN content_rights cr USING(content_version_id) WHERE s.exam_id='telc-deutsch-b1' AND s.version='v1' AND ${servablePartSetSql('$1','$2')} AND COALESCE(s.payload->>'practice_kind','') <> 'grammar-drill' GROUP BY s.family ORDER BY s.family`,[['approved'],['generated','licensed','commissioned']])).rows;
  assert.equal(usable.length,8);assert(usable.every(r=>r.sets===6));assert.equal(usable.reduce((n,r)=>n+r.items,0),360);
  assert.deepEqual(await snapshot(db),after,'Review and practice never rewrite authored rows');
  const allDecisions=(await db.migration.query('SELECT * FROM content_review_decision ORDER BY decision_id')).rows;
  for(const prior of priorDecisions)assert.deepEqual(allDecisions.find(r=>r.decision_id===prior.decision_id),prior);
  await applyPoolCompleteApprovedReviews(db.migration);assert.deepEqual(await decisions(db),approved);assert.deepEqual(await db.applyRemaining(),[]);
  console.log('PASS historical preservation, thirteen exact approvals, all seven learner flows, six-set rotations, 58/432 stored and 48/360 admitted corpus');

  const pendingId=randomUUID();
  await db.admin.query(`INSERT INTO practice_attempt(attempt_id,owner_id,exam_id,preparation_id,set_id,version,family,section,item_count) VALUES($1,$2,$3,$4,$5,'v1','HV2','HV',10)`,[pendingId,owner,meta.examId,preparationId,setIds[1]]);
  const pendingAnswers=sets[1].items.map(i=>({item_id:String(i.n),answer:i.answer}));
  const ownedSnapshot=async()=>(await db.admin.query('SELECT * FROM item_evidence WHERE owner_id=$1 ORDER BY evidence_id',[owner])).rows;
  const evidenceBefore=await ownedSnapshot(),second=acceptedAttempts.find(a=>a.recording.mediaId===meta.audio[1].mediaId);
  const priorRights=env.B1PREP_SERVE_RIGHTS;env.B1PREP_SERVE_RIGHTS='licensed';
  try {
    await assert.rejects(port.readPracticeMedia(owner,second.attemptId,second.recording.mediaId,'v1'),e=>e.code==='not_found');
    await assert.rejects(port.checkPracticeAttempt(owner,{preparationId,attemptId:pendingId,answers:pendingAnswers}),e=>e.code==='not_found');
  }finally{if(priorRights===undefined)delete env.B1PREP_SERVE_RIGHTS;else env.B1PREP_SERVE_RIGHTS=priorRights;}
  assert.deepEqual(await candidates(db),setIds);
  // Close the first listening text, the SB1 text, and each other listening set through its audio.
  for(const index of [0,6])await appendDecision(db,approved.find(r=>r.subject_id===ids[index]),'reject');
  for(const subject of meta.audio.slice(1))await appendDecision(db,approved.find(r=>r.subject_id===subject.mediaId+'@v1'),'withdraw');
  const rejected=await decisions(db);
  assert.equal((await applyPoolCompleteApprovedReviews(db.migration)).approved,0);assert.deepEqual(await decisions(db),rejected);
  assert.deepEqual(await candidates(db),[],'Rejected text or withdrawn audio independently closes serving');
  for(const {attemptId,recording,begin}of acceptedAttempts) {
    await assert.rejects(port.readPracticePlayback(owner,attemptId),e=>['not_found','media_unavailable'].includes(e.code));
    await assert.rejects(port.readPracticeMedia(owner,attemptId,recording.mediaId,recording.mediaVersion),e=>['not_found','media_unavailable'].includes(e.code));
    await assert.rejects(port.mutatePracticePlayback(owner,attemptId,{...begin,eventId:randomUUID(),expectedRevision:1}),e=>['not_found','media_unavailable'].includes(e.code));
    await assert.rejects(port.mutatePracticePlayback(owner,attemptId,begin),e=>['not_found','media_unavailable'].includes(e.code),'Prior begin receipt cannot bypass current admission');
  }
  await assert.rejects(port.checkPracticeAttempt(owner,{preparationId,attemptId:pendingId,answers:pendingAnswers}),e=>e.code==='media_unavailable');
  assert.deepEqual(await ownedSnapshot(),evidenceBefore);assert.equal((await db.admin.query('SELECT state FROM practice_attempt WHERE attempt_id=$1',[pendingId])).rows[0].state,'open');
  for(const family of ['HV2','HV3','SB1'])assert.equal(await port.practiceSetForPart(owner,{preparationId,family,evidenceId:null}).then(s=>setIds.includes(s?.set.set_id)),false);
  for(const [category,language]of [['educational',''],['audio','de']]) {
    const client=await db.migration.connect();
    try {
      await client.query('BEGIN');
      const {rows:[head]}=await client.query('SELECT * FROM content_review_authority WHERE reviewer_id=$1 AND exam_id=$2 AND category=$3 AND language=$4 ORDER BY revision DESC LIMIT 1',[meta.reviewerId,meta.examId,category,language]);
      await recordReviewerAuthority(client,{eventId:randomUUID(),reviewerId:meta.reviewerId,reviewerName:meta.reviewerName,examId:meta.examId,category,language,action:'revoke',expectedAuthorityId:head.authority_id,evidenceRef:'fixture://later-revocation',evidenceSha256:'2'.repeat(64),rationale:'Synthetic authority revocation must survive release replay.'});
      await client.query('COMMIT');
    }finally{client.release();}
    const now=await authorities(db);
    assert.equal((await applyPoolCompleteApprovedReviews(db.migration)).authorityRevoked,true);assert.deepEqual(await authorities(db),now);assert.deepEqual(await decisions(db),rejected);
  }
  console.log('PASS later educational rejection, audio withdrawal, rights refusal, saved evidence and both revoked authority scopes survive retry');
  await db.cleanup();db=null;

  db=await createFixture();
  const authorityBefore=await authorities(db);
  for(const [subject,field]of [[meta.subjects.at(-1),'sha256'],[meta.audio.at(-1),'descriptorSubjectSha256']]) {
    const actual=subject[field];subject[field]='0'.repeat(64);
    try{await assert.rejects(applyPoolCompleteApprovedReviews(db.migration),/pool_complete_approved_subject_mismatch/);}finally{subject[field]=actual;}
    assert.equal((await decisions(db)).length,0);assert.deepEqual(await authorities(db),authorityBefore);
  }
  scratch=await mkdtemp(path.join(tmpdir(),'hatoove-pool-complete-media-'));
  for(const [i,m]of media.entries()) {
    const dest=path.join(scratch,m.path.slice('content/exams/'.length));await mkdir(path.dirname(dest),{recursive:true});
    if(i<media.length-1)await copyFile(new URL('../'+m.path,import.meta.url),dest);
    else {const corrupt=readFileSync(new URL('../'+m.path,import.meta.url));corrupt[corrupt.length-1]^=1;await writeFile(dest,corrupt);}
  }
  env.B1PREP_MEDIA_ROOT=scratch;
  try{await assert.rejects(applyPoolCompleteApprovedReviews(db.migration),e=>e.code==='media_integrity');}finally{delete env.B1PREP_MEDIA_ROOT;}
  assert.equal((await decisions(db)).length,0,'Corrupt sixth WAV rolls back all earlier approvals');
  assert.deepEqual(await authorities(db),authorityBefore,'Corrupt sixth WAV rolls back newly granted authorities');
  const acceptedAudio=meta.audio;meta.audio=[];
  try{assert.equal((await applyPoolCompleteApprovedReviews(db.migration)).approved,7);}finally{meta.audio=acceptedAudio;}
  assert.deepEqual(await candidates(db),[setIds.at(-1)],'SB1 is admitted but all listening text waits for accepted audio');
  assert.equal((await applyPoolCompleteApprovedReviews(db.migration)).approved,6);
  assert.deepEqual(await candidates(db),setIds);
  const freshAudio=(await decisions(db)).find(r=>r.subject_id===meta.audio[0].mediaId+'@v1');
  await appendDecision(db,freshAudio,'reject');
  assert.deepEqual(await candidates(db),setIds.slice(1),'Explicit audio rejection also blocks its approved text');
  console.log('PASS fresh install, final SB1/audio subject mismatch and sixth WAV corruption refuse all partial writes');
} finally {
  if(db)await db.cleanup();if(scratch)await rm(scratch,{recursive:true,force:true});
  if(originalMode===undefined)delete env.B1PREP_CONTENT_MODE;else env.B1PREP_CONTENT_MODE=originalMode;
  if(originalMediaRoot===undefined)delete env.B1PREP_MEDIA_ROOT;else env.B1PREP_MEDIA_ROOT=originalMediaRoot;
}
