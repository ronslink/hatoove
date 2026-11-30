/** Held LV3 source checks. Editorial bounds are not official exam requirements. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {splitSet} from './build-objective-migration.mjs';
import {normalisePracticeSet} from '../server/practice-sets.mjs';

const read=file=>JSON.parse(readFileSync(new URL('../'+file,import.meta.url),'utf8'));
const words=value=>String(value).trim().split(/\s+/u).filter(Boolean).length;
const plain=value=>String(value).normalize('NFKC').toLocaleLowerCase('de').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const nonempty=value=>typeof value==='string'&&value.trim().length>0;
const fields=(value,expected,label)=>assert.deepEqual(Object.keys(value).sort(),[...expected].sort(),label);
const letters=[...'abcdefghijkl'];
const numbers=Array.from({length:10},(_,i)=>i+11);

function noSecrets(value) {
  if(!value||typeof value!=='object')return;
  for(const [key,item]of Object.entries(value)) {
    assert(!/^(answer|correct|solution|why|script|transcript|explanations?|key)$/i.test(key),'Learner payload contains '+key);
    noSecrets(item);
  }
}

export function validateBatch(batch,seed) {
  fields(batch,['batch','exam_id','version','authored_by','provenance','review_status','apply_hold','sets'],'Batch fields');
  assert.equal(batch.batch,'POOL-01-B3');assert.equal(batch.exam_id,'telc-deutsch-b1');assert.equal(batch.version,'v1');
  assert.equal(batch.review_status,'unreviewed');
  for(const key of ['authored_by','provenance','apply_hold'])assert(nonempty(batch[key]),key+' must be explicit');
  assert.equal(batch.sets.length,3);
  assert.deepEqual(batch.sets.map(set=>set.set_id),['04','05','06'].map(n=>'telc-deutsch-b1.lv3.'+n));
  const existing=new Set((seed.LV3||[]).flatMap(set=>[...set.ads,...set.situations].map(x=>plain(x.text))));
  const texts=new Set(),titles=new Set(),summary=[];
  const uniqueText=(text,label)=>{
    assert(nonempty(text),label+' is nonempty');const value=plain(text);
    assert(!existing.has(value)&&!texts.has(value),label+' is distinct from this batch and the existing LV3 source');texts.add(value);
  };
  for(const set of batch.sets) {
    fields(set,['set_id','family','release','title','ads','situations'],'Set fields');
    assert.equal(set.family,'LV3');assert.equal(set.release,'held');
    assert(nonempty(set.title)&&!titles.has(plain(set.title)),'Distinct nonempty title');titles.add(plain(set.title));
    assert.deepEqual(set.ads.map(ad=>ad.id),letters,'Twelve advertisements a–l');
    for(const ad of set.ads) {
      fields(ad,['id','text'],'Ad fields');uniqueText(ad.text,'Advertisement');
      assert(words(ad.text)>=25&&words(ad.text)<=95,'Ad editorial target: 25–95 words');
    }
    assert.deepEqual(set.situations.map(item=>item.n),numbers,'Ten situations 11–20');
    const used=new Set();let noMatch=0;
    for(const item of set.situations) {
      fields(item,['n','text','answer','why'],'Situation fields');uniqueText(item.text,'Situation');
      assert(words(item.text)>=15&&words(item.text)<=55,'Situation editorial target: 15–55 words');
      assert([...letters,'x'].includes(item.answer),'Answer is an offered advertisement or x');
      if(item.answer==='x')noMatch++;else {assert(!used.has(item.answer),'Each advertisement can be used only once');used.add(item.answer);}
      assert(nonempty(item.why)&&words(item.why)>=25,'Substantive explanation required');
    }
    assert(noMatch>=1&&noMatch<=3,'This tranche includes 1–3 no-match situations per set; editorial choice');
    const authored={title:set.title,ads:set.ads,situations:set.situations};
    const split=splitSet('LV3',authored);assert.equal(split.transcript,null);noSecrets(split.payload);
    assert.deepEqual(Object.keys(split.answers),numbers.map(String));
    for(const item of set.situations){assert.equal(split.answers[item.n],item.answer);assert.equal(split.explanations[item.n],item.why);}
    const dto=normalisePracticeSet({set_id:set.set_id,version:'v1',family:'LV3',section:'LV',part:'3',title:set.title,payload:split.payload,item_count:10,media_required:false});
    noSecrets(dto);assert.deepEqual(dto.material.ads,set.ads);assert.deepEqual(dto.items.map(item=>item.item_id),numbers.map(String));
    for(const [index,item]of dto.items.entries()) {
      assert.equal(item.prompt,set.situations[index].text);
      assert.deepEqual(item.options.map(option=>option.value),[...letters,'x'],'Actual learner DTO offers all ads and the no-match sentinel');
      assert(item.options.some(option=>option.value===split.answers[item.item_id]),'Actual DTO reaches every answer');
    }
    summary.push({setId:set.set_id,advertisements:set.ads.length,items:dto.items.length,noMatch});
  }
  return {sets:summary,items:30,status:'held; human content review pending'};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const batch=read('content/pool-01/batch-3.json'),seed=read('data/seed.json');
  const summary=validateBatch(batch,seed);
  const mutations=[
    ['release hold',b=>{b.sets[0].release='released';}],
    ['review status',b=>{b.review_status='approved';}],
    ['missing hold',b=>{b.apply_hold='';}],
    ['duplicate set identity',b=>{b.sets[1].set_id=b.sets[0].set_id;}],
    ['missing advertisement',b=>{b.sets[0].ads.pop();}],
    ['duplicate advertisement ID',b=>{b.sets[0].ads[1].id='a';}],
    ['missing situation',b=>{b.sets[0].situations.pop();}],
    ['wrong item number',b=>{b.sets[0].situations[0].n=1;}],
    ['unknown answer',b=>{b.sets[0].situations[0].answer='z';}],
    ['reused advertisement',b=>{const items=b.sets[0].situations.filter(x=>x.answer!=='x');items[1].answer=items[0].answer;}],
    ['all answers missing',b=>{b.sets[0].situations.forEach(x=>{x.answer='x';});}],
    ['empty explanation',b=>{b.sets[0].situations[0].why='';}],
    ['duplicate text',b=>{b.sets[1].ads[0].text=b.sets[0].ads[0].text;}],
    ['unexpected key field',b=>{b.sets[0].ads[0].answer='a';}],
  ];
  for(const [name,change]of mutations) {const copy=structuredClone(batch);change(copy);assert.throws(()=>validateBatch(copy,seed),undefined,name+' must fail');}
  console.log(JSON.stringify(summary));
  console.log(`PASS held LV3 shape, real learner/key separation and ${mutations.length} negative mutations; semantic acceptance remains human.`);
}
