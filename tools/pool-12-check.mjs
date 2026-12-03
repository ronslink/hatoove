/** Held SB1 preflight. Length, balance and grammar variety are editorial bounds, not exam rules. */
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
const numbers=Array.from({length:10},(_,i)=>i+21);
const choices=['a','b','c'];
function noSecrets(value) {
  if(!value||typeof value!=='object')return;
  for(const [key,item]of Object.entries(value)) {
    assert(!/^(answer|correct|solution|why|grammar|script|transcript|explanations?|key)$/i.test(key),'Learner payload contains '+key);
    noSecrets(item);
  }
}
export function validateBatch(batch,seed) {
  fields(batch,['batch','exam_id','version','authored_by','provenance','review_status','apply_hold','sets'],'Batch fields');
  assert.equal(batch.batch,'POOL-01-B12');assert.equal(batch.exam_id,'telc-deutsch-b1');assert.equal(batch.version,'v1');
  assert.equal(batch.review_status,'unreviewed');
  for(const key of ['authored_by','provenance','apply_hold'])assert(nonempty(batch[key]),key+' must be explicit');
  assert.equal(batch.sets.length,1);
  assert.deepEqual(batch.sets.map(set=>set.set_id),['06'].map(n=>'telc-deutsch-b1.sb1.'+n));
  const letters=new Set((seed.SB1||[]).map(set=>plain(set.letter))),titles=new Set(),summary=[];
  for(const set of batch.sets) {
    fields(set,['set_id','family','release','title','letter','gaps'],'Set fields');
    assert.equal(set.family,'SB1');assert.equal(set.release,'held');
    assert(nonempty(set.title)&&!titles.has(plain(set.title)),'Distinct nonempty title');titles.add(plain(set.title));
    assert(nonempty(set.letter)&&!letters.has(plain(set.letter)),'Letter distinct from existing and batch sources');letters.add(plain(set.letter));
    assert(words(set.letter)>=160&&words(set.letter)<=220,'Letter editorial target:160–220 words');
    assert.deepEqual([...set.letter.matchAll(/\{([^{}]*)\}/g)].map(match=>match[1]),numbers.map(String),'Exactly one ordered placeholder per gap');
    assert.deepEqual(set.gaps.map(gap=>gap.n),numbers,'Ten gaps21–30');
    const counts={a:0,b:0,c:0},grammar=new Set();
    for(const gap of set.gaps) {
      fields(gap,['n','options','answer','grammar','why'],'Gap fields');
      fields(gap.options,choices,'Three optionsa/b/c');
      assert(Object.values(gap.options).every(nonempty),'Nonempty options');
      assert.equal(new Set(Object.values(gap.options).map(plain)).size,3,'Distinct options');
      assert(choices.includes(gap.answer),'Key is an offered option');
      counts[gap.answer]++;
      assert(typeof gap.grammar==='string'&&/^[a-z]+(?:_[a-z]+)*$/.test(gap.grammar),'English technical grammar tag');grammar.add(gap.grammar);
      assert(nonempty(gap.why)&&words(gap.why)>=25&&words(gap.why)<=55,'Explanation editorial target:25–55 words');
    }
    assert(Object.values(counts).every(count=>count>=3&&count<=4),'Editorial answer balance:3–4 per option');
    assert(grammar.size>=7,'Editorial grammar variety:at least7 categories');
    const split=splitSet('SB1',{title:set.title,letter:set.letter,gaps:set.gaps});
    noSecrets(split.payload);assert.equal(split.transcript,null);
    assert.deepEqual(Object.keys(split.answers),numbers.map(String));
    for(const gap of set.gaps) {
      assert.equal(split.answers[gap.n],gap.answer);
      assert.equal(split.explanations[gap.n],gap.why);
    }
    const dto=normalisePracticeSet({set_id:set.set_id,version:'v1',family:'SB1',section:'SB',part:'1',title:set.title,payload:split.payload,item_count:10,media_required:false});
    noSecrets(dto);assert.equal(dto.material.letter,set.letter);
    assert.deepEqual(dto.items.map(item=>item.item_id),numbers.map(String));
    for(const [i,item]of dto.items.entries()) {
      assert.deepEqual(item.options.map(option=>option.value),choices);
      assert.deepEqual(item.options.map(option=>option.text),choices.map(key=>set.gaps[i].options[key]));
      assert(item.options.some(option=>option.value===split.answers[item.item_id]));
    }
    summary.push({setId:set.set_id,items:dto.items.length,letterWords:words(set.letter),answerCounts:counts,grammarCategories:grammar.size});
  }
  return {sets:summary,items:10,status:'held; human content review pending'};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const batch=read('content/pool-01/batch-12.json'),seed=read('data/seed.json');
  seed.SB1.push(...read('content/pool-01/batch-4.json').sets);
  const summary=validateBatch(batch,seed);
  const mutations=[
    ['release hold',b=>{b.sets[0].release='released';}],
    ['review status',b=>{b.review_status='approved';}],
    ['missing hold',b=>{b.apply_hold='';}],
    ['duplicate set identity',b=>{b.sets.push(structuredClone(b.sets[0]));}],
    ['missing gap',b=>{b.sets[0].gaps.pop();}],
    ['wrong gap number',b=>{b.sets[0].gaps[0].n=20;}],
    ['missing placeholder',b=>{b.sets[0].letter=b.sets[0].letter.replace('{21}','Wort');}],
    ['repeated placeholder',b=>{b.sets[0].letter=b.sets[0].letter.replace('{22}','{21}');}],
    ['unknown placeholder',b=>{b.sets[0].letter=b.sets[0].letter.replace('{21}','{99}');}],
    ['missing option',b=>{delete b.sets[0].gaps[0].options.c;}],
    ['duplicate option',b=>{b.sets[0].gaps[0].options.b=b.sets[0].gaps[0].options.a;}],
    ['unknown answer',b=>{b.sets[0].gaps[0].answer='x';}],
    ['unbalanced keys',b=>{b.sets[0].gaps.forEach(g=>{g.answer='a';});}],
    ['missing explanation',b=>{b.sets[0].gaps[0].why='';}],
    ['missing grammar variety',b=>{b.sets[0].gaps.forEach(g=>{g.grammar='case';});}],
    ['duplicate letter',b=>{b.sets[0].letter=seed.SB1.at(-1).letter;}],
    ['unexpected learner key',b=>{b.sets[0].solution='a';}],
  ];
  for(const [name,change]of mutations){const copy=structuredClone(batch);change(copy);assert.throws(()=>validateBatch(copy,seed),undefined,name+' must fail');}
  console.log(JSON.stringify(summary));
  console.log('PASS held SB1 shape, real learner/key separation and '+mutations.length+' negative mutations; semantic acceptance remains human.');
}
