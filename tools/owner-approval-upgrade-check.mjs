/** Real production-runner upgrades in disposable schemas; never reads learner installations. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {persistentConfig,createAdminPool,persistentRolePool,ensureRolesAndSchema,applyMigrations,readLedger,schemaBehind,MIGRATIONS} from '../server/owned-postgres/provision.mjs';
import {OWNER_APPROVAL_ID,REPLACEMENT_ID,HISTORICAL_INVENTORY_SHA256S,ownerApprovalInventory,lockOwnerApprovalInventory} from '../server/owned-postgres/owner-approval-upgrade.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const self=fileURLToPath(import.meta.url);
assert(['hatoove_ci','hatoove_spike','hatoove_migration158_fixture'].includes(process.env.OWNAPI_PG_DATABASE),'Disposable named database required');
assert(['127.0.0.1','localhost'].includes(process.env.OWNAPI_PG_HOST??'127.0.0.1'),'Local fixture required');
const roles=['migration','auth','learner','worker','deletion','payments','provisioner','operator'];
const credentials=Object.fromEntries(roles.map(role=>[`OWNAPI_PG_${role.toUpperCase()}_PASSWORD`,'synthetic-migration158-password']));

if(process.argv.includes('--child')) {
  const config=persistentConfig({...process.env,...credentials});
  const admin=createAdminPool(config);let pool;
  try {
    await ensureRolesAndSchema(admin,config);pool=persistentRolePool(config,'migration');
    console.log(JSON.stringify(await applyMigrations(pool,config)));
  } finally {await pool?.end();await admin.end();}
} else {
  const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'hatoove-upgrade158-'));
  const historical={},complete={};
  for(const ending of ['LF','CRLF']) {
    historical[ending]=path.join(scratch,ending);fs.mkdirSync(historical[ending]);
    complete[ending]=path.join(scratch,'complete-'+ending);fs.mkdirSync(complete[ending]);
    for(const migration of MIGRATIONS) {
      const lf=fs.readFileSync(migration.file,'utf8').replaceAll('\r\n','\n');
      const bytes=ending==='LF'?lf:lf.replaceAll('\n','\r\n'),name=path.basename(fileURLToPath(migration.file));
      fs.writeFileSync(path.join(complete[ending],name),bytes);
      if(migration.id<OWNER_APPROVAL_ID)fs.writeFileSync(path.join(historical[ending],name),bytes);
    }
  }
  function child(schema,directory) {
    const env={...process.env,...credentials,OWNAPI_PG_SCHEMA:schema,OWNAPI_PG_ROLE_PREFIX:schema,OWNAPI_PG_ALLOW:'1'};
    if(directory)env.OWNAPI_MIGRATIONS_DIR=directory;else delete env.OWNAPI_MIGRATIONS_DIR;
    return spawnSync(process.execPath,[self,'--child'],{cwd:root,env,encoding:'utf8',timeout:180000});
  }
  async function fixture(run,ending='LF') {
    const schema='upgrade158_'+randomBytes(6).toString('hex');
    const config=persistentConfig({...process.env,...credentials,OWNAPI_PG_SCHEMA:schema,OWNAPI_PG_ROLE_PREFIX:schema});
    const admin=createAdminPool(config);let pool,learner;
    try {
      const first=child(schema,historical[ending]);assert.equal(first.status,0,first.stderr);
      pool=persistentRolePool(config,'migration');learner=persistentRolePool(config,'learner');
      assert.equal((await ownerApprovalInventory(pool)).sha256,HISTORICAL_INVENTORY_SHA256S[ending==='LF'?0:1],'Production frozen0001–0048 inventory matches exact pinned checkout variant');
      await run({schema,config,admin,pool,learner});
    } finally {
      await pool?.end();await learner?.end();
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      for(const name of Object.values(config.roles)) {await admin.query(`DROP OWNED BY "${name}"`);await admin.query(`DROP ROLE "${name}"`);}
      await admin.end();
    }
  }
  const receipt=async(pool,schema)=>(await readLedger(pool,schema)).find(row=>row.id===OWNER_APPROVAL_ID);
  // A current upgrade may append reviewed content after0049. Preserve every old row and
  // projected subject instead of requiring the entire catalogue to remain frozen forever.
  async function reviewFacts(pool) {
    const tables=['content_version','rubric_version','task_version','exam_package','objective_set','objective_key','vocab_entry','noun_entry','guide','guide_section','exam_blueprint','exam_form','exam_form_member','exam_media','content_review_baseline','guide_translation','noun_translation','content_review_authority','content_review_decision'];
    const facts={};
    for(const table of tables)facts[table]=(await pool.query(`SELECT to_jsonb(t)::text AS value FROM ${table} t`)).rows.map(row=>row.value);
    facts.subjects=(await pool.query(`WITH subjects AS (
      SELECT 'content'::text AS kind,NULL::text AS exam_id,content_version_id AS subject_id,''::text AS version FROM content_version
      UNION ALL SELECT 'blueprint',exam_id,exam_id,version FROM exam_blueprint
      UNION ALL SELECT 'form',exam_id,form_id,version FROM exam_form
    ) SELECT jsonb_build_array(s.kind,s.exam_id,s.subject_id,s.version,to_jsonb(r),to_jsonb(p))::text AS value
      FROM subjects s LEFT JOIN LATERAL resolve_review_subject(s.kind,s.exam_id,s.subject_id,s.version) r ON true
      LEFT JOIN LATERAL project_content_review(s.kind,s.exam_id,s.subject_id,s.version) p ON true`)).rows.map(row=>row.value);
    return facts;
  }
  async function assertFactsPreserved(pool,before) {
    const after=await reviewFacts(pool);
    for(const [table,rows]of Object.entries(before)) {
      const remaining=new Map();for(const row of after[table])remaining.set(row,(remaining.get(row)||0)+1);
      for(const row of rows) {
        assert((remaining.get(row)||0)>0,`Existing ${table} fact must survive the full upgrade unchanged`);
        remaining.set(row,remaining.get(row)-1);
      }
    }
  }
  async function addRubric(pool,exam='a-fixture-exam') {
    if(exam!=='telc-deutsch-b1')await pool.query("INSERT INTO exam_package(exam_id,exam,level,exam_language,blueprint_version) VALUES($1,'Synthetic exam','B1','de','synthetic-v1')",[exam]);
    await pool.query(`INSERT INTO content_version SELECT (jsonb_populate_record(NULL::content_version,to_jsonb(c)||jsonb_build_object('content_version_id','synthetic158-rubric','exam_id',$1::text,'source_path','synthetic/158'))).* FROM content_version c WHERE c.kind='rubric' LIMIT 1`,[exam]);
    await pool.query(`INSERT INTO rubric_version SELECT (jsonb_populate_record(NULL::rubric_version,to_jsonb(r)||jsonb_build_object('rubric_id','synthetic158','content_version_id','synthetic158-rubric','exam_id',$1::text))).* FROM rubric_version r LIMIT 1`,[exam]);
  }
  try {
    for(const ending of ['LF','CRLF'])await fixture(async({schema,config,pool,learner})=>{
      const initial=child(schema,complete[ending]);assert.equal(initial.status,0,initial.stderr);
      const result=JSON.parse(initial.stdout);assert.deepEqual(result.replaced,[]);
      const original=await receipt(pool,schema),facts=(await ownerApprovalInventory(pool)).sha256;
      assert.equal(original.replacement_id,null);assert.equal(original.superseded_checksum,null);
      assert.equal((await schemaBehind(learner,config)).behind,false);
      assert.equal(child(schema).status,0);assert.deepEqual(await receipt(pool,schema),original);
      assert.equal((await ownerApprovalInventory(pool)).sha256,facts);
      await pool.query('UPDATE hatoove_migrations SET checksum=NULL WHERE id=$1',[OWNER_APPROVAL_ID]);
      const incomplete=await receipt(pool,schema);
      assert.equal((await schemaBehind(learner,config)).behind,true);
      await assert.rejects(applyMigrations(pool,config),/owner_approval_replacement_invalid/);
      assert.deepEqual(await receipt(pool,schema),incomplete,'Missing0049 checksum is not backfilled into an invented original execution');
      await pool.query('UPDATE hatoove_migrations SET checksum=$1 WHERE id=$2',[original.checksum,OWNER_APPROVAL_ID]);
    },ending);
    console.log('PASS exact LF and CRLF historical inventories execute original; already-applied facts/checksum survive restart');

    await fixture(async({schema,config,pool,learner,admin})=>{
      await addRubric(pool);
      const subject=(await pool.query("SELECT * FROM resolve_review_subject('content','a-fixture-exam','synthetic158-rubric','')")).rows[0];assert(subject);
      const authority=(await pool.query('SELECT * FROM append_review_authority($1::jsonb)',[JSON.stringify({eventId:randomUUID(),reviewerId:'fixture-reviewer',reviewerName:'Synthetic reviewer',examId:'a-fixture-exam',category:'educational',language:'',action:'grant',expectedAuthorityId:null,evidenceRef:'fixture://synthetic',evidenceSha256:'a'.repeat(64),rationale:'Synthetic negative-decision fixture only.'})])).rows[0];
      await pool.query('SELECT * FROM append_content_review($1::jsonb)',[JSON.stringify({eventId:randomUUID(),subject:{kind:'content',examId:'a-fixture-exam',subjectId:'synthetic158-rubric',version:'',sha256:subject.subject_sha256},category:'educational',language:'',authorityId:authority.authority_id,expectedDecisionId:null,decision:'reject',evidenceRef:'fixture://synthetic',evidenceSha256:'a'.repeat(64),rationale:'Synthetic negative-decision fixture only.'})]);
      const before=await ownerApprovalInventory(pool),beforeFacts=await reviewFacts(pool);
      await pool.query(`CREATE FUNCTION fail_receipt158() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id='0049-review-owner-approval' THEN RAISE EXCEPTION 'synthetic_receipt_failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_receipt158 BEFORE INSERT ON hatoove_migrations FOR EACH ROW EXECUTE FUNCTION fail_receipt158()`);
      await assert.rejects(applyMigrations(pool,config),/synthetic_receipt_failure/);
      assert.equal(await receipt(pool,schema),undefined);assert.deepEqual(await ownerApprovalInventory(pool),before);
      assert.equal((await schemaBehind(learner,config)).behind,true);
      await pool.query('DROP TRIGGER fail_receipt158 ON hatoove_migrations; DROP FUNCTION fail_receipt158()');
      const retry=child(schema);assert.equal(retry.status,0,retry.stderr);
      const saved=await receipt(pool,schema);assert.equal(saved.replacement_id,REPLACEMENT_ID);assert.notEqual(saved.checksum,saved.superseded_checksum);assert.equal(saved.inventory_sha256,before.sha256);
      await assertFactsPreserved(pool,beforeFacts);assert.equal((await schemaBehind(learner,config)).behind,false);
      assert.equal(child(schema).status,0);assert.deepEqual(await receipt(pool,schema),saved);
      await pool.query('UPDATE hatoove_migrations SET replacement_id=NULL,superseded_checksum=NULL,inventory_sha256=NULL WHERE id=$1',[OWNER_APPROVAL_ID]);
      assert.equal((await schemaBehind(learner,config)).behind,true,'Lost replacement metadata cannot masquerade as original execution');
      await assert.rejects(applyMigrations(pool,config),/checksum mismatch/);
      await pool.query('UPDATE hatoove_migrations SET replacement_id=$1,superseded_checksum=$2,inventory_sha256=$3 WHERE id=$4',[saved.replacement_id,saved.superseded_checksum,saved.inventory_sha256,OWNER_APPROVAL_ID]);
      for(const [field,value] of [['replacement_id','unknown'],['replacement_id',null],['superseded_checksum','0'.repeat(64)],['checksum','0'.repeat(64)],['inventory_sha256','invalid'],...HISTORICAL_INVENTORY_SHA256S.map(sha=>['inventory_sha256',sha])]) {
        await pool.query(`UPDATE hatoove_migrations SET ${field}=$1 WHERE id=$2`,[value,OWNER_APPROVAL_ID]);
        assert.equal((await schemaBehind(learner,config)).behind,true);
        await assert.rejects(applyMigrations(pool,config),/owner_approval_replacement_invalid/);
        await pool.query(`UPDATE hatoove_migrations SET ${field}=$1 WHERE id=$2`,[saved[field],OWNER_APPROVAL_ID]);
      }
      // The actual locks block imports until the receipt transaction ends.
      const lock=await pool.connect();await lock.query('BEGIN');await lockOwnerApprovalInventory(lock);
      try {await admin.query("SET lock_timeout='100ms'");await assert.rejects(admin.query("INSERT INTO exam_package(exam_id,exam,level,exam_language,blueprint_version) VALUES('blocked-fixture','Synthetic','B1','de','v1')"),e=>e.code==='55P03');}
      finally {await lock.query('ROLLBACK');lock.release();}
    });
    console.log('PASS mixed exams and negative decisions preserved; failed receipt rolls back, restart retries, tampering blocks readiness, writers blocked');

    for(const variant of ['same-exam','shared-content-version','translation','unresolved'])await fixture(async({schema,config,pool})=>{
      if(variant==='same-exam')await addRubric(pool,'telc-deutsch-b1');
      else if(variant==='shared-content-version')await pool.query(`INSERT INTO task_version SELECT (jsonb_populate_record(NULL::task_version,to_jsonb(t)||'{"task_id":"synthetic158-added-task","situation":"Synthetic new material sharing the old content version"}'::jsonb)).* FROM task_version t LIMIT 1`);
      else if(variant==='translation')await pool.query("INSERT INTO noun_translation(entry_id,locale,meaning,example,rule,source_content_version) SELECT entry_id,'uk','Synthetic meaning','Synthetic example','Synthetic rule',content_version_id FROM noun_entry LIMIT 1");
      else await pool.query(`INSERT INTO content_version SELECT (jsonb_populate_record(NULL::content_version,to_jsonb(c)||'{"content_version_id":"synthetic-unresolved"}'::jsonb)).* FROM content_version c LIMIT 1`);
      const before=await ownerApprovalInventory(pool),beforeFacts=await reviewFacts(pool);
      assert.deepEqual((await applyMigrations(pool,config)).replaced,[OWNER_APPROVAL_ID]);
      await assertFactsPreserved(pool,beforeFacts);assert.equal((await receipt(pool,schema)).inventory_sha256,before.sha256);
    });
    console.log('PASS same-exam additions, changed translation inventory and unresolved subjects receive no approval');

    const moduleDir=path.join(scratch,'owned-postgres'),replacementDir=path.join(scratch,'migration-replacements');fs.mkdirSync(moduleDir);fs.mkdirSync(replacementDir);
    fs.copyFileSync(path.join(root,'server/owned-postgres/owner-approval-upgrade.mjs'),path.join(moduleDir,'owner-approval-upgrade.mjs'));
    fs.writeFileSync(path.join(replacementDir,'0049-preserve-review-state-v1.sql'),'SELECT 1;');
    const copied=await import(pathToFileURL(path.join(moduleDir,'owner-approval-upgrade.mjs')).href);
    await assert.rejects(copied.replacementArtifact(),/owner_approval_replacement_invalid/);
    assert.throws(()=>copied.assertOriginalArtifact(Buffer.from('SELECT 1;')),/owner_approval_replacement_invalid/);
    console.log('PASS tampered replacement and original artifacts refused');
  } finally {fs.rmSync(scratch,{recursive:true,force:true});}
}
