/** Pilot credits on randomized real PostgreSQL schemas; no provider, email or payment calls. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createFixture } from '../server/owned-postgres/bootstrap.mjs';
import { createPostgresWorld } from '../server/owned-postgres/fixture.mjs';
import { createPostgresSessions } from '../server/owned-postgres/sessions.mjs';
import { fulfilPendingPilotExamCredits } from '../server/owned-postgres/pilot-exam-credits.mjs';
import { ENABLED_EXAM_IDS } from '../server/preparation-contract.mjs';
import * as packages from '../server/owned-postgres/package-importer.mjs';
import { applyExamPublicationApprovedReviews } from '../server/owned-postgres/exam-publication-approval.mjs';
import { runTableClassCheck } from './table-class-check.mjs';
const env=process.env;
const local=env.OWNAPI_PG_PORT==='62565'&&env.OWNAPI_PG_DATABASE==='hatoove_migration204_fixture';
const ci=env.CI==='true'&&env.GITHUB_ACTIONS==='true'&&env.OWNAPI_PG_PORT==='5432'&&env.OWNAPI_PG_DATABASE==='hatoove_ci';
assert(env.OWNAPI_PG_ALLOW==='1'&&env.OWNAPI_PG_HOST==='127.0.0.1'&&(local||ci),'isolated pilot-credit fixture required');
const expected=['dtz-a2-b1','goethe-zertifikat-b1','goethe-zertifikat-b2','ielts-academic','telc-deutsch-b1','telc-deutsch-b2'];
assert.deepEqual([...ENABLED_EXAM_IDS].sort(),expected);
const signUp=async sessions=>{
 const reply=await sessions.signUp({name:'Pilot credit fixture',email:randomUUID()+'@example.invalid',password:'synthetic-pilot-credit-password'});
 return (await sessions.getSession({cookie:reply.setCookie.split(';')[0]})).userId;
};
const sessions=(db,allowance=10,registrationHook=null)=>createPostgresSessions({pool:db.auth,adminPool:db.admin,allowance,registrationHook});
const balance=async(db,owner)=>(await db.admin.query('SELECT * FROM entitlements WHERE owner_id=$1 ORDER BY exam_id',[owner])).rows;
const receipts=async(db,owner)=>(await db.admin.query('SELECT * FROM pilot_exam_credit_grant WHERE owner_id=$1 ORDER BY exam_id',[owner])).rows;
async function loadAll(db){
 await packages.importDefaultPackage(db.migration);
 for(const fn of ['importBundledDtzPackage','importBundledGoetheB1Package','importBundledTelcB2Package','importBundledGoetheB2Package','importBundledIeltsPackage'])await packages[fn](db.migration);
 for(const [id,fn]of [['goethe-zertifikat-b2','promoteBundledGoetheB2Available'],['ielts-academic','promoteBundledIeltsAvailable']]){
  await applyExamPublicationApprovedReviews(db.migration,id);await packages[fn](db.migration);
 }
}
async function scoped(pool,owner,fn){
 const client=await pool.connect();try{await client.query('BEGIN');await client.query("SELECT set_config('hatoove.owner_id',$1,true)",[owner]);return await fn(client);}
 finally{await client.query('ROLLBACK');client.release();}
}
let db;
try{
 db=await createFixture({stopBefore:'0055-'});await loadAll(db);
 const legacy=await signUp(sessions(db)),excluded=await signUp(sessions(db,null));
 const purchasedLegacy=await signUp(sessions(db,null));
 await db.admin.query("INSERT INTO entitlements(owner_id,exam_id,allowance,expires_at) VALUES($1,'telc-deutsch-b1',25,'2030-01-01')",[purchasedLegacy]);
 await db.admin.query("UPDATE entitlements SET allowance=77,used=3,reserved=2,expires_at='2020-01-01' WHERE owner_id=$1",[legacy]);
 await db.admin.query("INSERT INTO entitlements(owner_id,exam_id,allowance,used,reserved,expires_at) VALUES($1,'ielts-academic',25,4,1,'2030-01-01')",[legacy]);
 const prior=await balance(db,legacy);
 await db.applyRemaining();
 assert.equal((await receipts(db,legacy)).length,6);
 assert.equal((await receipts(db,excluded)).length,0);
 await fulfilPendingPilotExamCredits(db.migration);
 const legacyRows=await balance(db,legacy);
 assert.equal(legacyRows.length,6);
 for(const row of prior)assert.deepEqual(legacyRows.find(x=>x.exam_id===row.exam_id),row);
 assert(legacyRows.filter(r=>!prior.some(p=>p.exam_id===r.exam_id)).every(r=>r.allowance===10&&r.used===0&&r.reserved===0&&r.expires_at===null));
 assert.equal((await balance(db,excluded)).length,0);
 const purchasedRows=await balance(db,purchasedLegacy);
 assert.equal(purchasedRows.length,6);
 assert.equal(purchasedRows.find(r=>r.exam_id==='telc-deutsch-b1').allowance,25);
 assert(purchasedRows.filter(r=>r.exam_id!=='telc-deutsch-b1').every(r=>r.allowance===10&&r.expires_at===null));
 const beforeRetry={balances:await balance(db,legacy),receipts:await receipts(db,legacy)};
 await Promise.all([fulfilPendingPilotExamCredits(db.migration),fulfilPendingPilotExamCredits(db.migration)]);
 assert.deepEqual({balances:await balance(db,legacy),receipts:await receipts(db,legacy)},beforeRetry);
 assert((await receipts(db,legacy)).every(r=>r.allowance===10&&r.eligibility_basis==='legacy_telc_entitlement'&&r.fulfilled_at));
 console.log('PASS legacy eligibility, fixed ten, paid/used/reserved/expired preservation and retry');

 const world=await createPostgresWorld({fixture:db});
 const owner=await signUp(world.sessions),other=await signUp(world.sessions);
 assert.deepEqual((await balance(db,owner)).map(x=>x.exam_id),expected);
 assert((await balance(db,owner)).every(r=>r.allowance===10&&r.used===0&&r.reserved===0&&r.expires_at===null));
 const port=world.store.port;
 for(const id of ['goethe-zertifikat-b2','ielts-academic']){
  const pkg=JSON.parse(readFileSync(new URL('../content/exams/'+id+'/manifest.json',import.meta.url)));
  const task=pkg.writingTasks[0];
  const prep=(await port.createPreparation(owner,id)).preparation;
  const attempt=await port.create(owner,null,{taskId:task.taskId,taskVersion:task.version,rubricId:task.rubricId,rubricVersion:task.rubricVersion},prep.id);
  const draft=await port.save(owner,attempt.id,1,'This is an original saved synthetic response for the permitted writing lifecycle check.');
  const event=randomUUID();
  const submitted=await port.submit(owner,attempt.id,draft.revision,event,'en');
  assert.ok(submitted.submissionId);
  assert.equal((await port.submit(owner,attempt.id,draft.revision,event,'en')).replay,true);
  const row=(await balance(db,owner)).find(r=>r.exam_id===id);
  assert.equal(row.reserved,1);assert.equal(row.used,0);assert.equal(row.allowance,10);
  const jobs=(await db.admin.query('SELECT * FROM jobs WHERE owner_id=$1 AND exam_id=$2',[owner,id])).rows;
  assert.equal(jobs.length,1);assert.equal(jobs[0].status,'queued');
  await port.updatePreparation(owner,prep.id,prep.revision,{state:'archived'});
  await port.createPreparation(owner,id);
  await fulfilPendingPilotExamCredits(db.migration);
  assert.deepEqual((await balance(db,owner)).find(r=>r.exam_id===id),row);
 }
 console.log('PASS actual signup -> both new exams -> save -> submit queues/reserves once; recreation does not refill');
 const task=JSON.parse(readFileSync(new URL('../content/exams/ielts-academic/manifest.json',import.meta.url))).writingTasks[0];
 const expiredPrep=(await port.createPreparation(other,'ielts-academic')).preparation;
 const expiredAttempt=await port.create(other,null,{taskId:task.taskId,taskVersion:task.version,rubricId:task.rubricId,rubricVersion:task.rubricVersion},expiredPrep.id);
 const expiredDraft=await port.save(other,expiredAttempt.id,1,'A synthetic response that must remain unassessed because its allowance has expired.');
 await db.admin.query("UPDATE entitlements SET expires_at='2020-01-01' WHERE owner_id=$1 AND exam_id='ielts-academic'",[other]);
 const expiredBefore=await balance(db,other);
 await assert.rejects(port.submit(other,expiredAttempt.id,expiredDraft.revision,randomUUID(),'en'),e=>e.code==='allowance_exhausted');
 await fulfilPendingPilotExamCredits(db.migration);
 assert.deepEqual(await balance(db,other),expiredBefore);
 assert.equal((await db.admin.query('SELECT count(*)::int AS n FROM jobs WHERE owner_id=$1',[other])).rows[0].n,0);
 await db.admin.query("INSERT INTO entitlements(owner_id,exam_id,allowance) VALUES($1,'telc-deutsch-b1',25)",[excluded]);
 await fulfilPendingPilotExamCredits(db.migration);
 assert.equal((await receipts(db,excluded)).length,0,'a post-upgrade purchase must not infer legacy eligibility');
 assert.equal((await balance(db,excluded)).length,1);
 const stable={balances:await balance(db,owner),receipts:await receipts(db,owner)};
 await scoped(db.auth,owner,async c=>{
  await c.query("SELECT set_config('hatoove.registration_allowance','999',true)");
  await c.query('UPDATE "user" SET name=$1 WHERE id=$2',['Updated fixture name',owner]);
 });
 assert.deepEqual({balances:await balance(db,owner),receipts:await receipts(db,owner)},stable);
 console.log('PASS expired entitlement refuses queuing; later purchase and auth account updates grant nothing');
 for(const amount of [null,0,3]){
  const id=await signUp(sessions(db,amount));const rows=await balance(db,id),grants=await receipts(db,id);
  assert.equal(rows.length,amount===null?0:6);assert.equal(grants.length,rows.length);
  assert(rows.every(r=>r.allowance===amount));
 }
 const count=async table=>(await db.admin.query('SELECT count(*)::int AS n FROM '+table)).rows[0].n;
 const tables=['"user"','session','account','entitlements','pilot_exam_credit_grant','learner_preparation'];
 const counts=await Promise.all(tables.map(count));
 await assert.rejects(signUp(sessions(db,10,()=>{throw Error('injected_registration_failure');})));
 for(const amount of [-1,10001,1.5])await assert.rejects(signUp(sessions(db,amount)));
 assert.deepEqual(await Promise.all(tables.map(count)),counts);
 console.log('PASS null/zero/configured allowances, invalid amounts and atomic registration rollback');

 for(const [name,pool]of Object.entries(db).filter(([k,v])=>['auth','learner','worker','deletion','payments','operator'].includes(k)&&v?.query)){
  await assert.rejects(pool.query('SELECT fulfil_pilot_exam_credit_grants($1)',[owner]),e=>e.code==='42501',name+' execute');
  await assert.rejects(pool.query("INSERT INTO pilot_exam_credit_grant(owner_id,exam_id,allowance,eligibility_basis) VALUES($1,'ielts-academic',99,'registration_allowance')",[owner]),e=>e.code==='42501',name+' insert');
  await assert.rejects(pool.query('UPDATE pilot_exam_credit_grant SET fulfilled_at=NULL,disposition=NULL WHERE owner_id=$1',[owner]),e=>e.code==='42501',name+' update');
 }
 await assert.rejects(db.learner.query('DELETE FROM pilot_exam_credit_grant'),e=>e.code==='42501');
 const own=await scoped(db.learner,owner,c=>c.query('SELECT * FROM pilot_exam_credit_grant'));
 assert.equal(own.rowCount,6);assert(own.rows.every(r=>r.owner_id===owner));
 assert.equal((await scoped(db.deletion,owner,c=>c.query('DELETE FROM pilot_exam_credit_grant WHERE owner_id=$1',[other]))).rowCount,0);
 await assert.rejects(db.admin.query("INSERT INTO pilot_exam_credit_grant(owner_id,exam_id,allowance,eligibility_basis) VALUES($1,'unsupported-exam',10,'registration_allowance')",[owner]),e=>e.code==='23514');
 const exported=await port.exportData(owner);
 assert.equal(exported.pilot_exam_credit_grants.length,6);
 assert(exported.pilot_exam_credit_grants.every(r=>!Object.hasOwn(r,'owner_id')));
 const classified=await runTableClassCheck({db:db.admin,schema:db.schema,roles:db.roles});
 assert.equal(classified.ok,true,JSON.stringify(classified.failures));
 await scoped(db.admin,owner,async c=>{
  await c.query('GRANT UPDATE ON pilot_exam_credit_grant TO "'+db.roles.auth+'"');
  const mutated=await runTableClassCheck({db:c,schema:db.schema,roles:db.roles});
  assert.equal(mutated.ok,false);assert(mutated.failures.some(r=>r.table==='pilot_exam_credit_grant'));
 });
 // Even privileged removal of a balance cannot turn fulfilled receipts into a refill.
 await db.admin.query("DELETE FROM entitlements WHERE owner_id=$1 AND exam_id='dtz-a2-b1'",[other]);
 await fulfilPendingPilotExamCredits(db.migration);
 assert.equal((await balance(db,other)).length,5);
 const removed=await world.deletion.deleteAccount(other);
 assert.equal(removed.verifiedAbsent,true);assert.equal((await receipts(db,other)).length,0);
 assert.equal((await receipts(db,owner)).length,6);
 console.log('PASS restricted grants, owner isolation, export, classifier mutation, deletion and durable no-refill');
}finally{await db?.cleanup();}
const fresh=await createFixture();
try{
 const owner=await signUp(sessions(fresh));
 assert.equal((await receipts(fresh,owner)).length,6);
 assert.equal((await balance(fresh,owner)).length,1);
 assert.equal((await receipts(fresh,owner)).filter(r=>r.fulfilled_at).length,1);
 await loadAll(fresh);
 await scoped(fresh.migration,owner,async client=>{
  await client.query('SELECT fulfil_pilot_exam_credit_grants($1)',[owner]);
  assert.equal((await client.query('SELECT * FROM pilot_exam_credit_grant WHERE owner_id=$1 AND fulfilled_at IS NOT NULL',[owner])).rowCount,6);
 });
 assert.equal((await balance(fresh,owner)).length,1,'rollback must preserve pending intents and balances');
 await Promise.all([fulfilPendingPilotExamCredits(fresh.migration),fulfilPendingPilotExamCredits(fresh.migration)]);
 assert.equal((await balance(fresh,owner)).length,6);
 assert.equal((await receipts(fresh,owner)).filter(r=>r.fulfilled_at).length,6);
 console.log('PASS packages imported after migration/signup, transactional rollback, concurrent completion and restart');
}finally{await fresh.cleanup();}
