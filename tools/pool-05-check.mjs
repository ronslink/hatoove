/** Held SB2 preflight. Editorial bounds do not establish exam validity. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {splitSet} from './build-objective-migration.mjs';
import {normalisePracticeSet} from '../server/practice-sets.mjs';

const read=file=>JSON.parse(readFileSync(new URL('../'+file,import.meta.url),'utf8'));
const words=text=>String(text).trim().split(/\s+/u).filter(Boolean).length;
const plain=text=>String(text).normalize('NFKC').toLocaleLowerCase('de').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const nonempty=value=>typeof value==='string'&&value.trim().length>0;
const fields=(value,expected,label)=>assert.deepEqual(Object.keys(value).sort(),[...expected].sort(),label);
const numbers=Array.from({length:10},(_,i)=>i+31),labels=[...'abcdefghijklmno'];
function noSecrets(value) {
  if(!value||typeof value!=='object')return;
  for(const [key,item]of Object.entries(value)){
    assert(!/^(answer|correct|solution|why|grammar|script|transcript|explanations?|key)$/i.test(key),'Learner payload contains '+key);
    noSecrets(item);
  }
}
export function validateBatch(batch,seed) {
  fields(batch,['batch','exam_id','version','authored_by','provenance','review_status','apply_hold','sets'],'Batch fields');
  assert.equal(batch.batch,'POOL-01-B5');assert.equal(batch.exam_id,'telc-deutsch-b1');assert.equal(batch.version,'v1');
  assert.equal(batch.review_status,'unreviewed');
  for(const key of ['authored_by','provenance','apply_hold'])assert(nonempty(batch[key]),key+' must be explicit');
  assert.equal(batch.sets.length,3);
  assert.deepEqual(batch.sets.map(set=>set.set_id),['04','05','06'].map(n=>'telc-deutsch-b1.sb2.'+n));
  const letters=new Set((seed.SB2||[]).map(set=>plain(set.letter))),titles=new Set(),summary=[];
  for(const set of batch.sets) {
    fields(set,['set_id','family','release','title','letter','bank','gaps'],'Set fields');
    assert.equal(set.family,'SB2');assert.equal(set.release,'held');
    assert(nonempty(set.title)&&!titles.has(plain(set.title)),'Distinct nonempty title');titles.add(plain(set.title));
    assert(nonempty(set.letter)&&!letters.has(plain(set.letter)),'Letter distinct from seed and batch');letters.add(plain(set.letter));
    assert(words(set.letter)>=150&&words(set.letter)<=210,'Editorial letter length:150–210 words');
    assert.deepEqual([...set.letter.matchAll(/\{([^{}]*)\}/g)].map(match=>match[1]),numbers.map(String),'Exactly one ordered placeholder per gap');
    assert.deepEqual(set.bank.map(entry=>entry.id),labels,'Fifteen bank words a–o');
    const bankWords=new Set();
    for(const entry of set.bank) {
      fields(entry,['id','word'],'Bank fields');
      assert(nonempty(entry.word)&&/^[\p{L}]+(?:[-’'][\p{L}]+)*$/u.test(entry.word),'Single bank word');
      assert.equal(entry.word,entry.word.toLocaleUpperCase('de'),'Uppercase bank presentation');
      assert(!bankWords.has(plain(entry.word)),'Distinct bank words');bankWords.add(plain(entry.word));
    }
    assert.deepEqual(set.gaps.map(gap=>gap.n),numbers,'Ten gaps31–40');
    const used=new Set(),grammar=new Set();
    for(const gap of set.gaps) {
      fields(gap,['n','answer','grammar','why'],'Gap fields');
      assert(labels.includes(gap.answer),'Answer belongs to bank; no no-match sentinel');
      assert(!used.has(gap.answer),'Each bank word used at most once');used.add(gap.answer);
      assert(typeof gap.grammar==='string'&&/^[a-z]+(?:_[a-z]+)*$/.test(gap.grammar),'English technical category');grammar.add(gap.grammar);
      assert(nonempty(gap.why)&&words(gap.why)>=25&&words(gap.why)<=55,'Editorial explanation length:25–55 words');
    }
    assert.equal(labels.filter(id=>!used.has(id)).length,5,'Five unused distractors');
    for(const range of [labels.slice(0,5),labels.slice(5,10),labels.slice(10)])assert(range.filter(id=>used.has(id)).length>=2,'Editorial key coverage across bank ranges');
    const keys=set.gaps.map(gap=>gap.answer);assert.notDeepEqual(keys,[...keys].sort(),'Bank labels do not reveal gap order');
    assert(grammar.size>=7,'Editorial variety:at least7 categories');
    const split=splitSet('SB2',{title:set.title,letter:set.letter,bank:set.bank,gaps:set.gaps});
    noSecrets(split.payload);assert.equal(split.transcript,null);assert.deepEqual(Object.keys(split.answers),numbers.map(String));
    for(const gap of set.gaps){assert.equal(split.answers[gap.n],gap.answer);assert.equal(split.explanations[gap.n],gap.why);}
    const dto=normalisePracticeSet({set_id:set.set_id,version:'v1',family:'SB2',section:'SB',part:'2',title:set.title,payload:split.payload,item_count:10,media_required:false});
    noSecrets(dto);assert.equal(dto.material.letter,set.letter);assert.deepEqual(dto.material.bank,set.bank);
    assert.deepEqual(dto.items.map(item=>item.item_id),numbers.map(String));
    for(const item of dto.items) {
      assert.deepEqual(item.options.map(option=>option.value),labels);
      assert.deepEqual(item.options.map(option=>option.text),set.bank.map(entry=>entry.word));
      assert(item.options.some(option=>option.value===split.answers[item.item_id]));
    }
    summary.push({setId:set.set_id,items:dto.items.length,letterWords:words(set.letter),bankWords:set.bank.length,unused:labels.filter(id=>!used.has(id)),categories:grammar.size});
  }
  return {sets:summary,items:30,status:'held; human content review pending'};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const batch=read('content/pool-01/batch-5.json'),seed=read('data/seed.json');
  const summary=validateBatch(batch,seed);
  const mutations=[
    ['release hold',b=>{b.sets[0].release='released';}],
    ['review status',b=>{b.review_status='approved';}],
    ['missing hold',b=>{b.apply_hold='';}],
    ['duplicate identity',b=>{b.sets[1].set_id=b.sets[0].set_id;}],
    ['missing gap',b=>{b.sets[0].gaps.pop();}],
    ['wrong number',b=>{b.sets[0].gaps[0].n=30;}],
    ['missing placeholder',b=>{b.sets[0].letter=b.sets[0].letter.replace('{31}','Wort');}],
    ['repeated placeholder',b=>{b.sets[0].letter=b.sets[0].letter.replace('{32}','{31}');}],
    ['unknown placeholder',b=>{b.sets[0].letter=b.sets[0].letter.replace('{31}','{99}');}],
    ['missing bank word',b=>{b.sets[0].bank.pop();}],
    ['duplicate bank label',b=>{b.sets[0].bank[1].id='a';}],
    ['duplicate bank word',b=>{b.sets[0].bank[1].word=b.sets[0].bank[0].word;}],
    ['multiple bank words',b=>{b.sets[0].bank[0].word='SEHR GUT';}],
    ['unknown answer',b=>{b.sets[0].gaps[0].answer='x';}],
    ['reused answer',b=>{b.sets[0].gaps[1].answer=b.sets[0].gaps[0].answer;}],
    ['missing explanation',b=>{b.sets[0].gaps[0].why='';}],
    ['missing category variety',b=>{b.sets[0].gaps.forEach(g=>{g.grammar='case';});}],
    ['duplicate letter',b=>{b.sets[1].letter=b.sets[0].letter;}],
    ['learner key field',b=>{b.sets[0].bank[0].answer='a';}],
  ];
  for(const [name,change]of mutations){const copy=structuredClone(batch);change(copy);assert.throws(()=>validateBatch(copy,seed),undefined,name+' must fail');}
  console.log(JSON.stringify(summary));
  console.log('PASS held SB2 shape, real learner/key separation and '+mutations.length+' negative mutations; semantic acceptance remains human.');
}
