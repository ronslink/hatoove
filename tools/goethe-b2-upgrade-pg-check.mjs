/** Real isolated PostgreSQL proof: expanded Goethe content never rewrites existing attempts' sources. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFixture} from '../server/owned-postgres/bootstrap.mjs';
import {importPackage,importBundledGoetheB2Package} from '../server/owned-postgres/package-importer.mjs';
import {packageHash} from '../server/package-contract.mjs';

assert.equal(process.env.OWNAPI_PG_ALLOW,'1');
assert(['127.0.0.1','localhost'].includes(process.env.OWNAPI_PG_HOST));
assert(['hatoove_ci','hatoove_spike','hatoove_migration204_fixture'].includes(process.env.OWNAPI_PG_DATABASE));
const read=name=>JSON.parse(readFileSync(new URL('../content/exams/goethe-zertifikat-b2/'+name,import.meta.url)));
const original=read('releases/complete-v4.json'),current=read('listening-package.json');
assert.equal(original.release.version,'v4');assert.equal(current.release.version,'v6');
const ids=[...original.sets.map(x=>x.setId+'@'+x.version),...original.media.map(x=>x.mediaId+'@'+x.version),...original.writingTasks.map(x=>x.taskId+'@'+x.version),...original.rubrics.map(x=>x.rubricId+'@'+x.version)];
const fixture=await createFixture();
try {
 const pool=fixture.migration;
 await importPackage(pool,original,{publisher:'synthetic-upgrade-proof',activation:'if-missing'});
 const snapshot=async()=>({
   contents:(await pool.query('SELECT * FROM content_version WHERE content_version_id=ANY($1) ORDER BY content_version_id',[ids])).rows,
   forms:(await pool.query("SELECT f.* FROM exam_form f JOIN jsonb_to_recordset($1::jsonb) AS old(id text,version text) ON f.form_id=old.id AND f.version=old.version WHERE f.exam_id='goethe-zertifikat-b2' ORDER BY form_id",[JSON.stringify(original.forms.map(f=>({id:f.id,version:f.version})))])).rows,
   release:(await pool.query("SELECT * FROM exam_release WHERE exam_id='goethe-zertifikat-b2' AND version='v4'")).rows,
   media:(await pool.query('SELECT * FROM exam_media WHERE content_version_id=ANY($1) ORDER BY media_id',[ids])).rows,
 });
 const before=await snapshot();assert.equal(before.release[0].sha256,packageHash(original));
 await importPackage(pool,current,{publisher:'synthetic-preloaded-correction',activation:'none'});
 await importBundledGoetheB2Package(pool);
 assert.deepEqual(await snapshot(),before,'Original content, forms, media and receipts remain unchanged');
 const head=async()=>(await pool.query("SELECT release_version FROM exam_release_head WHERE exam_id='goethe-zertifikat-b2'")).rows[0].release_version;
 assert.equal(await head(),'v6');
 assert.equal((await pool.query("SELECT count(*)::int AS n FROM content_version WHERE exam_id='goethe-zertifikat-b2'")).rows[0].n,38);
 await importBundledGoetheB2Package(pool);assert.equal(await head(),'v6');assert.deepEqual(await snapshot(),before);
 const future={...structuredClone(current),release:{...current.release,version:'v99'},sets:[],media:[],writingTasks:[],rubrics:[]};
 await importPackage(pool,future,{publisher:'synthetic-upgrade-proof',activation:'new-release'});
 await importBundledGoetheB2Package(pool);assert.equal(await head(),'v99');
 console.log('PASS Goethe v4 -> v6: exact historical identities preserved, preloaded correction activated, retries/future heads safe');
} finally {await fixture.cleanup();}

const fresh=await createFixture();
try {
 await importBundledGoetheB2Package(fresh.migration);
 assert.equal((await fresh.migration.query("SELECT release_version FROM exam_release_head WHERE exam_id='goethe-zertifikat-b2'")).rows[0].release_version,'v6');
 assert.deepEqual((await fresh.migration.query("SELECT version FROM exam_release WHERE exam_id='goethe-zertifikat-b2' ORDER BY version")).rows.map(r=>r.version),['v4','v6']);
 console.log('PASS fresh Goethe installation retains original v4 and selects corrected v6');
} finally {await fresh.cleanup();}
