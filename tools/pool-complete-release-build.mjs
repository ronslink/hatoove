/** Reproduce the accepted seven-set, six-recording import without rewriting held sources. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {splitSet} from './build-objective-migration.mjs';
import {validateBatch as validateHv2,validateMedia as validateHv2Media} from './pool-10-check.mjs';
import {validateBatch as validateHv3,validateMedia as validateHv3Media} from './pool-11-check.mjs';
import {validateBatch as validateSb1} from './pool-12-check.mjs';
import {packageHash} from '../server/package-contract.mjs';

const read=file=>JSON.parse(readFileSync(new URL('../'+file,import.meta.url),'utf8'));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const quote=value=>"'"+String(value).replaceAll("'","''")+"'";
const transcript=value=>value===null?'NULL':'E'+quote(String(value).replaceAll('\\','\\\\').replaceAll('\r','\\r').replaceAll('\n','\\n'));
const json=value=>quote(JSON.stringify(value))+'::jsonb';
export const TARGET=new URL('../server/migrations/0064-pool-complete-release.sql',import.meta.url);
export const sourceBatches=()=>[10,11,12].map(n=>read(`content/pool-01/batch-${n}.json`));
export const mediaDocuments=()=>[10,11].map(n=>read(`content/exams/telc-deutsch-b1/pool-${n}-listening-media.json`));
export const authoredSet=set=>set.family==='SB1'?{title:set.title,letter:set.letter,gaps:set.gaps}:{title:set.title,recordings:set.recordings,script:set.script,items:set.items};

export function buildPoolCompleteRelease(batches=sourceBatches(),documents=mediaDocuments()) {
  const approval=read('server/owned-postgres/pool-complete-approval.json');
  assert.equal(batches.length,3);assert.equal(documents.length,2);
  assert.equal(approval.batches.length,3);assert.equal(approval.subjects.length,7);assert.equal(approval.audio.length,6);
  validateHv2(batches[0]);validateHv3(batches[1]);
  validateSb1(batches[2],read('data/seed.json'));
  validateHv2Media(batches[0],documents[0]);validateHv3Media(batches[1],documents[1]);
  const rows={content:[],rights:[],sets:[],keys:[],media:[]};let subjectIndex=0,audioIndex=0;
  for(const [batchIndex,batch]of batches.entries()) {
    const approvedBatch=approval.batches[batchIndex];
    assert.equal(approvedBatch.sourcePath,`content/pool-01/batch-${10+batchIndex}.json`);
    assert.equal(hash(batch),approvedBatch.canonicalBatchSha256,'Approved source identity must match');
    assert.equal(batch.exam_id,approval.examId);
    for(const [index,set]of batch.sets.entries()) {
      const authored=authoredSet(set),subject=approval.subjects[subjectIndex++];
      assert.equal(set.set_id,subject.setId);assert.equal(set.family,subject.family);assert.equal(subject.version,'v1');assert.equal(hash(authored),subject.sha256);
      const id=set.set_id+'@'+subject.version,source=approvedBatch.sourcePath+'#'+set.family+'['+index+']';
      const split=splitSet(set.family,authored),section=set.family.slice(0,2),part=Number(set.family.slice(2));
      rows.content.push([quote(id),"'task'",quote(section.toLowerCase()),quote(source),"'unreviewed'","'unknown'",quote(subject.sha256),quote(approval.examId)]);
      rows.rights.push([quote(id),"'generated'",quote('Ron (product owner); standing D1 basis applied by POOL-COMPLETE-RELEASE-20261203-A'),quote('Original AI-generated fictional practice content authored for Hatoove on 3 December 2026; exact combined text/audio packet accepted by the owner on 3 December 2026. No published telc passage or item reproduced. Source: '+source+'.')]);
      rows.sets.push([quote(set.set_id),quote(subject.version),quote(approval.examId),quote(set.family),quote(section),String(part),quote(set.title),json(split.payload),String(Object.keys(split.answers).length),String(section==='HV'),quote(id)]);
      rows.keys.push([quote(set.set_id),quote(subject.version),json(split.answers),json(split.explanations),transcript(split.transcript)]);
    }
  }
  for(const [documentIndex,document]of documents.entries())for(const m of document.media) {
    const accepted=approval.audio[audioIndex++],id=m.mediaId+'@'+m.version;
    assert.equal(m.mediaId,accepted.mediaId);assert.equal(m.version,accepted.version);
    assert.equal(packageHash(m),accepted.descriptorSubjectSha256,'Approved audio descriptor must match');
    assert.equal(m.sha256,accepted.wavSha256,'Approved WAV identity must match');
    const source=`content/exams/telc-deutsch-b1/pool-${10+documentIndex}-listening-media.json#`+id;
    rows.content.push([quote(id),"'media'","'listening'",quote(source),"'unreviewed'","'unknown'",quote(accepted.descriptorSubjectSha256),quote(approval.examId)]);
    rows.rights.push([quote(id),"'generated'",quote('Ron (product owner); standing D1 basis applied by POOL-COMPLETE-RELEASE-20261203-A'),quote(m.source+'; exact fixed recording accepted with the combined text/audio packet on 3 December 2026.')]);
    rows.media.push([quote(m.mediaId),quote(m.version),quote(m.examId),quote(m.path),quote(m.sha256),String(m.byteLength),String(m.durationMs),quote(m.mimeType),quote(id)]);
  }
  assert.equal(subjectIndex,7);assert.equal(audioIndex,6);
  const insert=(table,columns,values)=>`INSERT INTO "__SCHEMA__".${table}\n  (${columns})\nVALUES\n${values.map(r=>'  ('+r.join(', ')+')').join(',\n')};\n`;
  return `-- POOL-01 batches 10/11/12: exact accepted HV2, HV3 and SB1; POOL-COMPLETE-RELEASE-20261203-A.\n-- Generated by tools/pool-complete-release-build.mjs --emit.\n-- Canonical source SHA256: ${approval.batches.map(b=>b.canonicalBatchSha256).join(', ')}\n-- Held sources and descriptors remain immutable; acceptance is recorded separately in the review ledger.\n-- Inserts only new identities; a conflicting pre-existing identity fails closed.\n\n`
    +insert('content_version','content_version_id, kind, family, source_path, review_status, rights_status, content_sha256, exam_id',rows.content)+'\n'
    +insert('content_rights','content_version_id, basis, decided_by, note',rows.rights)+'\n'
    +insert('exam_media','media_id, version, exam_id, path, sha256, byte_length, duration_ms, mime_type, content_version_id',rows.media)+'\n'
    +insert('objective_set','set_id, version, exam_id, family, section, part, title, payload, item_count, media_required, content_version_id',rows.sets)+'\n'
    +insert('objective_key','set_id, version, answers, explanations, transcript',rows.keys);
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const generated=buildPoolCompleteRelease();
  if(process.argv.includes('--emit'))process.stdout.write(generated);
  else {
    assert.equal(readFileSync(TARGET,'utf8').replaceAll('\r\n','\n'),generated);
    for(let i=0;i<3;i++) {
      const changed=sourceBatches(),set=changed[i].sets.at(-1);(set.items??set.gaps)[0].why+=' Altered content.';
      assert.throws(()=>buildPoolCompleteRelease(changed),/Approved source identity/);
    }
    for(let i=0;i<2;i++) {
      const changed=mediaDocuments();changed[i].media.at(-1).source+=' Changed provenance.';
      assert.throws(()=>buildPoolCompleteRelease(undefined,changed),/Approved audio descriptor/);
    }
    console.log('PASS three accepted batch identities, thirteen subject hashes, additive migration reproduction and five changed-source/descriptor refusals');
  }
}
