/** Persistent production-runner upgrades against an explicitly disposable PostgreSQL database. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {persistentConfig,createAdminPool,persistentRolePool,ensureRolesAndSchema,applyMigrations,readLedger,schemaBehind,MIGRATIONS} from '../server/owned-postgres/provision.mjs';
import {REQUIRED_WRITING_ID as id,REQUIRED_WRITING_REPLACEMENT_ID as replacementId} from '../server/owned-postgres/required-writing-upgrade.mjs';

assert(['hatoove_ci','hatoove_spike','hatoove_migration204_fixture'].includes(process.env.OWNAPI_PG_DATABASE),'Disposable named database required');
assert(['127.0.0.1','localhost'].includes(process.env.OWNAPI_PG_HOST??'127.0.0.1'),'Local fixture required');
const roles=['migration','auth','learner','worker','deletion','payments','provisioner','operator'];
const credentials=Object.fromEntries(roles.map(role=>[`OWNAPI_PG_${role.toUpperCase()}_PASSWORD`,'synthetic-migration204-password']));
const self=fileURLToPath(import.meta.url),root=fileURLToPath(new URL('../',import.meta.url));
const hash=value=>createHash('sha256').update(value).digest('hex');

if(process.argv.includes('--child')) {
  const config=persistentConfig({...process.env,...credentials}),admin=createAdminPool(config);let pool;
  try {
    if(!process.argv.includes('--migration-only'))await ensureRolesAndSchema(admin,config);
    pool=persistentRolePool(config,'migration',{max:1});
    console.log(JSON.stringify(await applyMigrations(pool,config)));
  } finally {await pool?.end();await admin.end();}
} else {
  const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'hatoove-upgrade204-')),historical={},complete={};
  for(const ending of ['LF','CRLF']) {
    historical[ending]=path.join(scratch,'history-'+ending);complete[ending]=path.join(scratch,'complete-'+ending);
    fs.mkdirSync(historical[ending]);fs.mkdirSync(complete[ending]);
    for(const migration of MIGRATIONS) {
      const lf=fs.readFileSync(migration.file,'utf8').replaceAll('\r\n','\n');
      const bytes=ending==='LF'?lf:lf.replaceAll('\n','\r\n'),name=path.basename(fileURLToPath(migration.file));
      fs.writeFileSync(path.join(complete[ending],name),bytes);
      if(migration.id<id)fs.writeFileSync(path.join(historical[ending],name),bytes);
    }
  }
  function child(schema,directory,{migrationOnly=false}={}) {
    return new Promise((resolve,reject)=>{
      const env={...process.env,...credentials,OWNAPI_PG_SCHEMA:schema,OWNAPI_PG_ROLE_PREFIX:schema,OWNAPI_MIGRATIONS_DIR:directory};
      const p=spawn(process.execPath,[self,'--child',...(migrationOnly?['--migration-only']:[])],{cwd:root,env,windowsHide:true});let stdout='',stderr='';
      let failure;
      const timer=setTimeout(()=>{failure=new Error('migration child timed out');p.kill();},180000);
      p.stdout.on('data',data=>{stdout+=data;});p.stderr.on('data',data=>{stderr+=data;});
      p.on('error',error=>{failure=error;});
      p.on('close',status=>{clearTimeout(timer);if(failure)reject(failure);else resolve({status,stdout,stderr});});
    });
  }
  const succeed=async promise=>{const result=await promise;assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);};
  async function fixture(ending,run) {
    const schema='upgrade204_'+randomBytes(6).toString('hex');
    const config=persistentConfig({...process.env,...credentials,OWNAPI_PG_SCHEMA:schema,OWNAPI_PG_ROLE_PREFIX:schema});
    const admin=createAdminPool(config);let pool,learner;
    try {
      await succeed(child(schema,historical[ending]));
      pool=persistentRolePool(config,'migration',{max:1});learner=persistentRolePool(config,'learner');
      await run({schema,config,admin,pool,learner});
    } finally {
      await pool?.end();await learner?.end();await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      for(const name of Object.values(config.roles)){await admin.query(`DROP OWNED BY "${name}"`);await admin.query(`DROP ROLE "${name}"`);}
      await admin.end();
    }
  }
  const receipt=async(pool,schema)=>(await readLedger(pool,schema)).find(row=>row.id===id);
  const definitions=async pool=>(await pool.query(`SELECT p.proname,pg_get_functiondef(p.oid) AS definition,
    to_jsonb(p)-ARRAY['prosrc','proargdefaults'] AS metadata FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname=current_schema() AND p.proname=ANY($1) ORDER BY p.proname`,
  [['finalise_mock_run','form_review_allowed','protect_mock_run','protect_mock_writing']])).rows;
  const noPartial=async(pool,schema)=>{
    assert.equal(await receipt(pool,schema),undefined);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema=$1 AND table_name='mock_writing' AND column_name='binding_id'",[schema])).rows[0].n,0);
    assert.equal((await pool.query("SELECT to_regprocedure('require_all_writing_bindings()') AS fn")).rows[0].fn,null);
  };
  try {
    for(const oldEnding of ['LF','CRLF'])for(const newEnding of ['LF','CRLF'])await fixture(oldEnding,async({schema,config,pool,learner})=>{
      await pool.query(`GRANT EXECUTE ON FUNCTION protect_mock_writing() TO "${config.roles.worker}"`);
      const before=await definitions(pool),oldLedger=await readLedger(pool,schema);
      const result=await succeed(child(schema,complete[newEnding]));
      const row=await receipt(pool,schema),after=await definitions(pool);
      assert.deepEqual(after.map(r=>r.metadata),before.map(r=>r.metadata),'OID, owner, ACL and all unchanged function attributes survive');
      const changed=oldEnding!==newEnding;assert.equal(row.replacement_id,changed?replacementId:null);
      assert.equal(result.replaced.includes(id),changed);
      const original=fs.readFileSync(path.join(complete[newEnding],id+'.sql'));
      assert.equal(row.superseded_checksum,changed?hash(original):null);
      const executed=changed?fs.readFileSync(new URL('../server/migration-replacements/0054-required-writing-eol-v1.sql',import.meta.url)):original;
      assert.equal(row.checksum,hash(executed),'Receipt hashes actual executed artifact bytes');
      const historicalIds=new Set(oldLedger.map(r=>r.id));
      assert.deepEqual((await readLedger(pool,schema)).filter(r=>historicalIds.has(r.id)),oldLedger,'Every historical receipt remains unchanged even when later migrations are added');
      assert.equal((await schemaBehind(learner,config)).behind,false);
      assert(after.find(r=>r.proname==='protect_mock_writing').definition.includes("NEW.binding_kind='required'"));
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgrelid='mock_run'::regclass AND tgname='require_all_writing_bindings'")).rows[0].n,1);
      await succeed(child(schema,complete[oldEnding]));assert.deepEqual(await receipt(pool,schema),row,'Opposite checkout restart preserves receipt');
      if(changed) {
        // Copy only the validator and public artifacts to disposable scratch; never edit
        // the source checkout to simulate a broken release package.
        const copy=path.join(scratch,'artifacts-'+oldEnding),moduleDir=path.join(copy,'owned-postgres'),artifactDir=path.join(copy,'migration-replacements');
        fs.mkdirSync(moduleDir,{recursive:true});fs.mkdirSync(artifactDir);
        const modulePath=path.join(moduleDir,'required-writing-upgrade.mjs');
        fs.copyFileSync(new URL('../server/owned-postgres/required-writing-upgrade.mjs',import.meta.url),modulePath);
        const validator=await import(pathToFileURL(modulePath));
        for(const name of ['0054-predecessors-v1.json','0054-required-writing-eol-v1.sql'])fs.copyFileSync(new URL('../server/migration-replacements/'+name,import.meta.url),path.join(artifactDir,name));
        await validator.validateRequiredWritingReceipt(row,original);
        for(const name of ['0054-predecessors-v1.json','0054-required-writing-eol-v1.sql']) {
          const target=path.join(artifactDir,name),saved=fs.readFileSync(target);
          fs.writeFileSync(target,Buffer.concat([saved,Buffer.from('changed')]));
          await assert.rejects(validator.validateRequiredWritingReceipt(row,original));
          fs.unlinkSync(target);await assert.rejects(validator.validateRequiredWritingReceipt(row,original));
          fs.writeFileSync(target,saved);
        }
        await assert.rejects(validator.validateRequiredWritingReceipt(row,Buffer.concat([original,Buffer.from('-- changed')])));
        for(const [field,value] of [['replacement_id',null],['replacement_id','unknown'],['superseded_checksum','0'.repeat(64)],['checksum',null],['checksum','0'.repeat(64)],['inventory_sha256','0'.repeat(64)],['superseded_checksum',hash(fs.readFileSync(path.join(complete[oldEnding],id+'.sql')))]]) {
          await pool.query(`UPDATE hatoove_migrations SET ${field}=$1 WHERE id=$2`,[value,id]);
          assert.equal((await schemaBehind(learner,config)).behind,true);
          assert.notEqual((await child(schema,complete[newEnding])).status,0,'Tampered/contradictory receipt rejected');
          await pool.query(`UPDATE hatoove_migrations SET ${field}=$1 WHERE id=$2`,[row[field],id]);
        }
        await pool.query('UPDATE hatoove_migrations SET replacement_id=NULL,superseded_checksum=NULL,inventory_sha256=NULL WHERE id=$1',[id]);
        assert.equal((await schemaBehind(learner,config)).behind,true);
        assert.notEqual((await child(schema,complete[newEnding])).status,0,'Lost metadata cannot impersonate frozen SQL');
      }
      console.log(`PASS pending0054 ${oldEnding} -> ${newEnding}: exact receipt, preservation, restart and readiness`);
    });

    await fixture('CRLF',async({schema,config,pool,learner})=>{
      const before=await definitions(pool);
      for(const fn of before) {
        await pool.query(fn.definition.replace('BEGIN','BEGIN\n -- synthetic substantive alteration'));
        const failed=await child(schema,complete.LF);assert.notEqual(failed.status,0);assert.match(failed.stderr,/required_writing_upgrade_invalid/);
        await noPartial(pool,schema);await pool.query(fn.definition);
      }
      await pool.query('ALTER FUNCTION protect_mock_writing() SECURITY DEFINER');
      assert.notEqual((await child(schema,complete.LF)).status,0);await noPartial(pool,schema);
      await pool.query(before.find(r=>r.proname==='protect_mock_writing').definition);
      await pool.query(`CREATE FUNCTION fail_receipt204() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id='${id}' THEN RAISE EXCEPTION 'synthetic_receipt_failure'; END IF; RETURN NEW; END $$;
        CREATE TRIGGER fail_receipt204 BEFORE INSERT ON hatoove_migrations FOR EACH ROW EXECUTE FUNCTION fail_receipt204()`);
      const failed=await child(schema,complete.LF);assert.match(failed.stderr,/synthetic_receipt_failure/);
      await noPartial(pool,schema);assert.deepEqual(await definitions(pool),before);
      assert.equal((await schemaBehind(learner,config)).behind,true);
      await pool.query('DROP TRIGGER fail_receipt204 ON hatoove_migrations; DROP FUNCTION fail_receipt204()');
      await succeed(child(schema,complete.LF));assert.equal((await schemaBehind(learner,config)).behind,false);
      console.log('PASS changed bodies/security rejected; receipt failure rolls back DDL and function bodies; retry succeeds');
    });

    await fixture('CRLF',async({schema,pool})=>{
      const lock=await pool.connect();await lock.query('SELECT pg_advisory_lock(hashtextextended($1,204))',[schema]);
      // fixture() already provisioned roles/schema. Race the migration phase,
      // not administrator grants/revokes that precede its advisory lock.
      let completed=false;const first=child(schema,complete.LF,{migrationOnly:true}).then(result=>{completed=true;return result;});
      const second=child(schema,complete.LF,{migrationOnly:true});
      const settledPromise=Promise.allSettled([succeed(first),succeed(second)]);
      let observationError;
      try {
        // Observe actual blocked backends, not a sleep-based race assertion.
        let blocked=false;
        const startupDeadline=Date.now()+30000;
        while(Date.now()<startupDeadline&&!blocked) {
          const {rows}=await lock.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name=$1 AND wait_event='advisory'",[schema+':migration']);
          blocked=rows[0].n===2;if(!blocked)await new Promise(resolve=>setTimeout(resolve,50));
        }
        assert(blocked,'Both competing runners wait before predecessor/ledger reads');assert.equal(completed,false);
      } catch(error) {observationError=error;}
      finally {await lock.query('SELECT pg_advisory_unlock(hashtextextended($1,204))',[schema]);lock.release();}
      // Drain both processes before fixture teardown, including assertion failures.
      const settled=await settledPromise;
      for(const result of settled)if(result.status==='rejected')throw result.reason;
      if(observationError)throw observationError;
      const results=settled.map(result=>result.value);
      assert.equal(results.reduce((n,r)=>n+r.applied.filter(item=>item===id).length,0),1);
      assert.equal(results.reduce((n,r)=>n+r.skipped.filter(item=>item===id).length,0),1);
      console.log('PASS concurrent runners serialize, reread ledger and apply0054 exactly once with max=1');
    });
  } finally {fs.rmSync(scratch,{recursive:true,force:true});}
}
