#!/usr/bin/env node
/** Source-only checks for held POOL-01 batch2. No imports, approvals or migrations. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {splitSet} from './build-objective-migration.mjs';
import {normalisePracticeSet} from '../server/practice-sets.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=file=>JSON.parse(readFileSync(path.join(root,file),'utf8'));
const words=value=>String(value).trim().split(/\s+/u).filter(Boolean);
const plain=value=>String(value).normalize('NFKC').toLocaleLowerCase('de').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const ids=['04','05','06'].map(n=>'telc-deutsch-b1.lv2.'+n);
const nonempty=value=>typeof value==='string'&&value.trim().length>0;
const exactKeys=(value,expected,label)=>assert.deepEqual(Object.keys(value).sort(),[...expected].sort(),label);
const fields=['set_id','family','release','title','text','questions'];
const questionFields=['n','question','options','answer','why'];

function noSecrets(value) {
  if(!value||typeof value!=='object')return;
  for(const [key,item] of Object.entries(value)) {
    assert.ok(!/^(answer|correct|solution|why|script|transcript|explanations?|key)$/i.test(key),'learner payload contains '+key);
    noSecrets(item);
  }
}

export function validateBatch(batch,seed) {
  assert.equal(batch.batch,'POOL-01-B2');
  assert.equal(batch.exam_id,'telc-deutsch-b1');
  assert.equal(batch.review_status,'unreviewed');
  assert.ok(nonempty(batch.apply_hold),'human review hold is explicit');
  assert.ok(nonempty(batch.authored_by)&&nonempty(batch.provenance),'author and provenance are recorded');
  assert.equal(batch.sets.length,3);
  assert.deepEqual(batch.sets.map(set=>set.set_id),ids,'three new identities only');
  const existing=new Set(Object.values(seed).flat().map(set=>plain(set.text||'')).filter(Boolean));
  const texts=new Set(),prompts=new Set(),keys={a:0,b:0,c:0},summaries=[];
  for(const set of batch.sets) {
    exactKeys(set,fields,'authored LV2 fields');
    assert.equal(set.family,'LV2');assert.equal(set.release,'held');
    assert.ok(nonempty(set.title)&&nonempty(set.text));
    const wordCount=words(set.text).length;
    assert.ok(wordCount>=280&&wordCount<=380,'batch editorial passage target is 280–380 words, not an official telc rule');
    const text=plain(set.text);
    assert.ok(!existing.has(text)&&!texts.has(text),'passages must be distinct from existing source and this batch');texts.add(text);
    assert.deepEqual(set.questions.map(q=>q.n),[6,7,8,9,10]);
    for(const q of set.questions) {
      exactKeys(q,questionFields,'question fields');exactKeys(q.options,['a','b','c'],'three choices');
      assert.ok(nonempty(q.question)&&!prompts.has(plain(q.question)),'distinct nonempty prompts');prompts.add(plain(q.question));
      assert.ok(Object.values(q.options).every(nonempty));
      assert.equal(new Set(Object.values(q.options).map(plain)).size,3,'distinct choices');
      assert.ok(['a','b','c'].includes(q.answer),'key must be offered');keys[q.answer]++;
      assert.ok(nonempty(q.why)&&words(q.why).length>=25,'substantive explanation required');
    }
    assert.equal(new Set(set.questions.map(q=>q.answer)).size,3,'all choice positions occur in each new set');
    const authored={title:set.title,text:set.text,questions:set.questions};
    const split=splitSet('LV2',authored);
    assert.equal(split.transcript,null);
    assert.deepEqual(Object.keys(split.answers),['6','7','8','9','10']);
    for(const q of set.questions) {assert.equal(split.answers[q.n],q.answer);assert.equal(split.explanations[q.n],q.why);}
    noSecrets(split.payload);
    const dto=normalisePracticeSet({set_id:set.set_id,version:'v1',family:'LV2',section:'LV',part:'2',title:set.title,payload:split.payload,item_count:5,media_required:false});
    noSecrets(dto);assert.equal(dto.material.text,set.text);
    assert.deepEqual(dto.items.map(item=>item.item_id),['6','7','8','9','10']);
    for(const item of dto.items)assert.ok(item.options.some(option=>option.value===split.answers[item.item_id]),'real served DTO offers its key value');
    summaries.push({setId:set.set_id,words:wordCount,items:dto.items.length});
  }
  for(const count of Object.values(keys))assert.ok(count>=4&&count<=6,'batch key positions are spread across a/b/c');
  return {sets:summaries,items:15,keyCounts:keys,status:'held; human content review pending'};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const batch=read('content/pool-01/batch-2.json'),seed=read('data/seed.json');
  const summary=validateBatch(batch,seed);
  const mutations=[
    ['release hold',b=>{b.sets[0].release='released';}],
    ['review status',b=>{b.review_status='approved';}],
    ['missing hold',b=>{b.apply_hold=null;}],
    ['duplicate identity',b=>{b.sets[1].set_id=b.sets[0].set_id;}],
    ['missing item',b=>{b.sets[0].questions.pop();}],
    ['wrong item identity',b=>{b.sets[0].questions[0].n=1;}],
    ['invalid key',b=>{b.sets[0].questions[0].answer='d';}],
    ['empty explanation',b=>{b.sets[0].questions[0].why='';}],
    ['duplicate option',b=>{b.sets[0].questions[0].options.b=b.sets[0].questions[0].options.a;}],
    ['duplicate passage',b=>{b.sets[1].text=b.sets[0].text;}],
    ['unexpected nested metadata',b=>{b.sets[0].questions[0].options.answer='private';}],
  ];
  for(const [name,change] of mutations) {const candidate=structuredClone(batch);change(candidate);assert.throws(()=>validateBatch(candidate,seed),undefined,name+' mutation must fail');}
  console.log(JSON.stringify(summary));
  console.log(`PASS held-source structure, real learner/key separation and ${mutations.length} negative mutations; semantic review remains human.`);
}
