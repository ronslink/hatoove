/** Isolated real PostgreSQL proof that the editorial correction preserves immutable v1 history. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFixture} from '../server/owned-postgres/bootstrap.mjs';
import {importPackage,importBundledIeltsPackage} from '../server/owned-postgres/package-importer.mjs';
import {packageHash} from '../server/package-contract.mjs';

assert.equal(process.env.OWNAPI_PG_ALLOW,'1');
assert(['127.0.0.1','localhost'].includes(process.env.OWNAPI_PG_HOST));
assert(['hatoove_ci','hatoove_spike','hatoove_migration204_fixture'].includes(process.env.OWNAPI_PG_DATABASE));
const read=name=>JSON.parse(readFileSync(new URL('../content/exams/ielts-academic/'+name,import.meta.url)));
const original=read('releases/v1.json'),current=read('manifest.json');
assert.equal(original.release.version,'v1');assert.equal(current.release.version,'v2');
const fixture=await createFixture();
try {
 const pool=fixture.migration;
 await importPackage(pool,original,{publisher:'synthetic-upgrade-proof',activation:'if-missing'});
 const snapshot=async()=>({
   contents:(await pool.query("SELECT * FROM content_version WHERE exam_id='ielts-academic' AND content_version_id LIKE '%@v1' ORDER BY content_version_id")).rows,
   forms:(await pool.query("SELECT * FROM exam_form WHERE exam_id='ielts-academic' AND version='v1' ORDER BY form_id")).rows,
   release:(await pool.query("SELECT * FROM exam_release WHERE exam_id='ielts-academic' AND version='v1'")).rows,
   media:(await pool.query("SELECT * FROM exam_media WHERE exam_id='ielts-academic' AND version='v1' ORDER BY media_id")).rows,
 });
 const before=await snapshot();
 assert.equal(before.release[0].sha256,packageHash(original));
 await importPackage(pool,current,{publisher:'synthetic-preloaded-correction',activation:'none'});
 await importBundledIeltsPackage(pool);
 assert.deepEqual(await snapshot(),before,'Existing versions and receipts must remain byte-for-byte unchanged');
 const head=async()=>(await pool.query("SELECT release_version FROM exam_release_head WHERE exam_id='ielts-academic'")).rows[0].release_version;
 assert.equal(await head(),'v2');
 const versions=(await pool.query("SELECT set_id,version FROM objective_set WHERE exam_id='ielts-academic' AND version='v2' ORDER BY set_id")).rows;
 assert.deepEqual(versions.map(r=>r.set_id),['ielts-academic.hv4.original01','ielts-academic.lv1.original01','ielts-academic.lv2.original01']);
 await importBundledIeltsPackage(pool);assert.equal(await head(),'v2');assert.deepEqual(await snapshot(),before);
 // The bundle must not reactivate an older head after a future release has been selected.
 const future={...structuredClone(current),release:{...current.release,version:'v99'},sets:[],media:[],writingTasks:[],rubrics:[]};
 await importPackage(pool,future,{publisher:'synthetic-upgrade-proof',activation:'new-release'});
 await importBundledIeltsPackage(pool);assert.equal(await head(),'v99');
 await pool.query("UPDATE exam_release_head SET release_version='v1' WHERE exam_id='ielts-academic'");
 const lock=await pool.connect();await lock.query('BEGIN');
 await lock.query("SELECT pg_advisory_xact_lock(hashtextextended('ielts-academic',7351))");
 const pending=importPackage(pool,current,{publisher:'synthetic-concurrent-correction',activation:'if-current',expectedRelease:'v1'});
 try {
   let blocked=false;
   const startupDeadline=Date.now()+30000;
   while(Date.now()<startupDeadline&&!blocked) {
     const {rows}=await fixture.admin.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name=$1 AND wait_event='advisory'",[fixture.schema]);
     blocked=rows[0].n>0;if(!blocked)await new Promise(resolve=>setTimeout(resolve,50));
   }
   assert(blocked,'Correction waits for the actual publisher lock before comparing the head');
   await lock.query("UPDATE exam_release_head SET release_version='v99' WHERE exam_id='ielts-academic'");
   await lock.query('COMMIT');
 } finally {await lock.query('ROLLBACK').catch(()=>{});lock.release();}
 assert.equal((await pending).unchanged,true);assert.equal(await head(),'v99','Interleaved future publication cannot be overwritten');
 console.log('PASS IELTS v1 -> v2: exact old content/forms/media/receipts preserved, corrected versions activated, retries/future heads safe');
} finally {await fixture.cleanup();}

const fresh=await createFixture();
try {
 await importBundledIeltsPackage(fresh.migration);
 assert.equal((await fresh.migration.query("SELECT release_version FROM exam_release_head WHERE exam_id='ielts-academic'")).rows[0].release_version,'v2');
 assert.deepEqual((await fresh.migration.query("SELECT version FROM exam_release WHERE exam_id='ielts-academic' ORDER BY version")).rows.map(r=>r.version),['v1','v2']);
 console.log('PASS fresh IELTS installation imports both immutable releases and selects corrected v2');
} finally {await fresh.cleanup();}
