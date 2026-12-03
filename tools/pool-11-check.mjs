/** Held HV3 source and fixed media preflight; semantic/acoustic acceptance remains human. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {splitSet} from './build-objective-migration.mjs';
import {normalisePracticeSet} from '../server/practice-sets.mjs';
import {validateMediaDescriptor,parsePcmWav} from '../server/media-contract.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const read=file=>JSON.parse(readFileSync(path.join(ROOT,file),'utf8'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const words=text=>text.trim().split(/\s+/u).length;
const nonempty=value=>typeof value==='string'&&value.trim().length>0;
const fields=(value,expected)=>assert.deepEqual(Object.keys(value).sort(),[...expected].sort());
const numbers=[56,57,58,59,60];
const speakers=['Ansage 1','Ansage 2','Ansage 3','Ansage 4','Ansage 5'];
function noSecrets(value){
  if(!value||typeof value!=='object')return;
  for(const [key,item]of Object.entries(value)){
    assert(!/^(answer|correct|solution|why|grammar|script|transcript|explanations?|key)$/i.test(key),'Learner secret: '+key);
    noSecrets(item);
  }
}
export function validateBatch(batch,previous=[]){
  fields(batch,['batch','exam_id','version','authored_by','provenance','review_status','apply_hold','sets']);
  assert.equal(batch.batch,'POOL-01-B11');assert.equal(batch.exam_id,'telc-deutsch-b1');assert.equal(batch.version,'v1');
  assert.equal(batch.review_status,'unreviewed');
  for(const key of ['authored_by','provenance','apply_hold'])assert(nonempty(batch[key]),key);
  assert.deepEqual(batch.sets.map(s=>s.set_id),['07','08','09'].map(n=>'telc-deutsch-b1.hv3.'+n));
  const scripts=new Set(previous.map(s=>s.script)),texts=new Set(),titles=new Set(),summary=[];
  for(const set of batch.sets){
    fields(set,['set_id','family','release','title','recordings','script','items']);
    assert.equal(set.family,'HV3');assert.equal(set.release,'held');
    assert(nonempty(set.title)&&!titles.has(set.title));titles.add(set.title);
    assert(nonempty(set.script)&&!scripts.has(set.script),'Distinct script');scripts.add(set.script);
    const markers=[...set.script.matchAll(/\[([^\]]+)\]\s*:/g)];
    assert.deepEqual(markers.map(m=>m[1]),speakers,'Exactly five mapped speakers');
    assert.equal(set.script.slice(0,markers[0].index).trim(),'','No unreviewed narration');
    const turns=markers.map((m,i)=>set.script.slice(m.index+m[0].length,markers[i+1]?.index??set.script.length).trim());
    for(const turn of turns){
      assert(words(turn)>=60&&words(turn)<=80,'Editorial text length 60–80 words');
      assert(Buffer.byteLength(turn,'utf8')<=4500,'Provider UTF-8 input limit');
      assert(!texts.has(turn),'Distinct short text');texts.add(turn);
    }
    assert.equal(set.recordings.length,1);
    const recording=set.recordings[0],short=set.set_id.replace('telc-deutsch-b1.','');
    fields(recording,['id','mediaId','mediaVersion','label']);
    assert.deepEqual(recording,{id:short+'-recording',mediaId:set.set_id+'.audio',mediaVersion:'v1',label:set.title});
    assert.deepEqual(set.items.map(item=>item.n),numbers);
    const statements=new Set();
    for(const item of set.items){
      fields(item,['n','statement','answer','why']);assert.equal(typeof item.answer,'boolean');
      assert(nonempty(item.statement)&&!statements.has(item.statement));statements.add(item.statement);
      assert(nonempty(item.why)&&words(item.why)>=15,'Substantive explanation');
    }
    assert([2,3].includes(set.items.filter(item=>item.answer).length),'Both truth values well represented');
    const split=splitSet('HV3',{title:set.title,recordings:set.recordings,script:set.script,items:set.items});
    noSecrets(split.payload);assert.equal(split.transcript,set.script);
    assert.deepEqual(Object.keys(split.answers),numbers.map(String));
    const dto=normalisePracticeSet({set_id:set.set_id,version:'v1',family:'HV3',section:'HV',part:'3',title:set.title,payload:split.payload,item_count:5,media_required:true});
    noSecrets(dto);assert.equal(dto.media_required,true);assert.deepEqual(dto.material.recordings,set.recordings);
    assert.deepEqual(dto.items.map(item=>item.item_id),numbers.map(String));
    for(const [i,item]of dto.items.entries()){
      assert.equal(item.prompt,set.items[i].statement);assert.equal(item.answer_kind,'judgement');
      assert.deepEqual(item.options.map(option=>option.value),[true,false]);
      assert.equal(split.answers[item.item_id],set.items[i].answer);assert.equal(split.explanations[item.item_id],set.items[i].why);
    }
    summary.push({setId:set.set_id,items:5,turnWords:turns.map(words),trueAnswers:set.items.filter(i=>i.answer).length});
  }
  return summary;
}
export function validateMedia(batch,document,loadBytes=relative=>readFileSync(path.join(ROOT,relative))){
  fields(document,['schemaVersion','examId','generatedBy','media']);assert.equal(document.schemaVersion,1);
  assert.equal(document.examId,batch.exam_id);assert.equal(document.generatedBy,'tools/listening-tts-build.mjs');
  assert.deepEqual(document.media.map(m=>m.mediaId),batch.sets.map(s=>s.set_id+'.audio'));
  for(const [i,media]of document.media.entries()){
    validateMediaDescriptor(media,batch.exam_id);assert.equal(media.version,'v1');
    assert.equal(media.path,'content/exams/telc-deutsch-b1/audio/'+batch.sets[i].set_id.replace('telc-deutsch-b1.','')+'-v1.wav');
    assert(media.source.includes('Google Cloud Text-to-Speech')&&media.source.includes('content/pool-01/batch-11.json#'+batch.sets[i].set_id));
    const bytes=loadBytes(media.path),parsed=parsePcmWav(bytes);
    assert.equal(hash(bytes),media.sha256);assert.equal(parsed.byteLength,media.byteLength);assert.equal(parsed.durationMs,media.durationMs);
    assert.equal(bytes.readUInt16LE(22),1);assert.equal(bytes.readUInt32LE(24),24000);assert.equal(bytes.readUInt16LE(34),16);
    assert(media.durationMs>=75000&&media.durationMs<=300000,'Editorial recording duration 75–300 seconds');
  }
  return document.media.map(({mediaId,sha256,byteLength,durationMs})=>({mediaId,sha256,byteLength,durationMs}));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const batch=read('content/pool-01/batch-11.json'),previous=[...read('data/seed.json').HV3,...read('content/pool-01/batch-1.json').sets.filter(s=>s.family==='HV3'),...read('content/pool-01/batch-8.json').sets];
  const summary=validateBatch(batch,previous);
  const mutations=[
    ['hold',b=>b.sets[0].release='released'],['approval',b=>b.review_status='approved'],['missing hold',b=>b.apply_hold=''],
    ['identity',b=>b.sets[1].set_id=b.sets[0].set_id],['missing third set',b=>b.sets.pop()],['duplicate prior script',b=>b.sets[2].script=previous.at(-1).script],['numbering',b=>b.sets[0].items[0].n=40],
    ['missing item',b=>b.sets[0].items.pop()],['string truth',b=>b.sets[0].items[0].answer='true'],
    ['explanation',b=>b.sets[0].items[0].why=''],['duplicate script',b=>b.sets[1].script=b.sets[0].script],
    ['speaker mapping',b=>b.sets[0].script=b.sets[0].script.replace('Ansage 1','Unknown')],
    ['extra narration',b=>b.sets[0].script='Listen. '+b.sets[0].script],['missing binding',b=>b.sets[0].recordings=[]],
    ['wrong media',b=>b.sets[0].recordings[0].mediaId='telc-deutsch-b1.hv3.04.audio'],
    ['recording secret',b=>b.sets[0].recordings[0].transcript=b.sets[0].script],
    ['item secret',b=>b.sets[0].items[0].key=true],['all true',b=>b.sets[0].items.forEach(i=>i.answer=true)],
    ['label sequence',b=>b.sets[0].script=b.sets[0].script.replace('[Ansage 2]','[Ansage 3]')],
    ['short text',b=>b.sets[0].script=b.sets[0].script.replace(/(\[Ansage 1\]:)[\s\S]*?(?=\[Ansage 2\]:)/,'$1 Zu kurz.\n\n')],
    ['duplicate statement',b=>b.sets[0].items[1].statement=b.sets[0].items[0].statement],
    ['label mismatch',b=>b.sets[0].recordings[0].label='Other'],
  ];
  for(const [name,change]of mutations){const copy=structuredClone(batch);change(copy);assert.throws(()=>validateBatch(copy,previous),undefined,name);}
  console.log(JSON.stringify(summary));
  if(!process.argv.includes('--source-only')){
    const document=read('content/exams/telc-deutsch-b1/pool-11-listening-media.json');
    console.log(JSON.stringify(validateMedia(batch,document)));
    for(const [name,change]of [
      ['checksum',d=>d.media[0].sha256='0'.repeat(64)],['duration',d=>d.media[0].durationMs++],
      ['length',d=>d.media[0].byteLength++],['approval',d=>d.media[0].reviewStatus='approved'],
      ['identity',d=>d.media[1].mediaId=d.media[0].mediaId],['path',d=>d.media[0].path=d.media[1].path],
    ]){const copy=structuredClone(document);change(copy);assert.throws(()=>validateMedia(batch,copy),undefined,name);}
    assert.throws(()=>validateMedia(batch,document,p=>{const bytes=Buffer.from(readFileSync(path.join(ROOT,p)));bytes[bytes.length-1]^=1;return bytes;}),undefined,'Corrupt audio bytes');
    console.log('PASS fixed WAV identities, integrity, format and 7 negative mutations.');
  }
  console.log('PASS held HV3 shape, actual learner/key/transcript separation and '+mutations.length+' negative mutations. Human text/audio review remains required.');
}
