#!/usr/bin/env node
/** Pure scheduler/CLI boundary proof; no database, Docker or external service. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {validateConfig,parseArgs,guardFixture,distribution,runSoak} from './soak-harness.mjs';
const CONFIG={cohort:3,durationMs:150,intervalMs:1,maxOperations:12,maxErrors:0,operationTimeoutMs:50,drainTimeoutMs:30,maxRssMb:1024};
let passed=0;
async function check(name,work){await work();passed++;console.log('PASS '+name);}
await check('configuration is explicit closed bounded and canonical',()=>{
  assert.equal(parseArgs([]),null);assert.equal(parseArgs(['--help']),null);
  for(const bad of [{},{...CONFIG,extra:1},{...CONFIG,cohort:0},{...CONFIG,cohort:201},{...CONFIG,durationMs:Infinity},{...CONFIG,maxOperations:-0},{...CONFIG,maxErrors:13},{...CONFIG,maxRssMb:'1024'}])assert.throws(()=>validateConfig(bad));
  for(const args of [['--run-disposable'],['--help','--run-disposable'],['--run-disposable','--cohort=03'],['--url=https://example.invalid'],['--run-disposable','--cohort=3','--cohort=3']])assert.throws(()=>parseArgs(args));
  assert.deepEqual(parseArgs(['--run-disposable',...Object.entries(CONFIG).map(([k,v])=>`--${k}=${v}`)]),CONFIG);
});
await check('fixture address and PG environment overrides fail closed',()=>{
  const good={OWNAPI_PG_ALLOW:'1',OWNAPI_PG_HOST:'127.0.0.1',OWNAPI_PG_PORT:'62639',OWNAPI_PG_DATABASE:'hatoove_spike',OWNAPI_PG_USER:'postgres'};
  assert.equal(guardFixture(good).kind,'local_disposable');
  for(const bad of [{},{...good,OWNAPI_PG_HOST:'localhost'},{...good,OWNAPI_PG_PORT:'5432'},{...good,OWNAPI_PG_DATABASE:'production'},{...good,PGHOST:'private.invalid'},{...good,PGPASSWORD:'private_secret'},{...good,OWNAPI_PG_USER:'application'}])assert.throws(()=>guardFixture(bad));
  assert.equal(guardFixture({...good,CI:'true',GITHUB_ACTIONS:'true',OWNAPI_PG_PORT:'5432',OWNAPI_PG_DATABASE:'hatoove_ci'}).kind,'ci_disposable');
});
await check('nearest-rank quantiles discriminate averages and empty samples',()=>{
  assert.deepEqual(distribution([100,1,2,3]),{count:4,p50Ms:2,p95Ms:100,p99Ms:100,maxMs:100});
  assert.equal(distribution([]).p95Ms,null);assert.throws(()=>distribution([NaN]));assert.throws(()=>distribution([-1]));
});
await check('cohorts stay bounded and accounting loses no completions',async()=>{
  let live=0,peak=0;const perUser=new Set();
  const {report}=await runSoak(CONFIG,async({learner})=>{assert(!perUser.has(learner));perUser.add(learner);live++;peak=Math.max(peak,live);await new Promise(r=>setTimeout(r,3));live--;perUser.delete(learner);return {operation:'audio',bytes:8};});
  assert.equal(report.stopReason,'operation_limit');assert.equal(report.admitted,12);assert.equal(report.completed,12);assert.equal(report.errors,0);assert.equal(report.audioBytes,96);assert.equal(report.latency.count,12);assert.equal(report.outstanding,0);assert(report.drained);assert(peak<=3);
});
await check('duration stops admission and settles slower cooperative work',async()=>{
  const {report}=await runSoak({...CONFIG,durationMs:100,maxOperations:1000,operationTimeoutMs:1000},async()=>{await new Promise(r=>setTimeout(r,20));return {operation:'history'};});
  assert.equal(report.stopReason,'duration');assert(report.admitted>0);assert(report.admitted<1000);assert.equal(report.admitted,report.completed);assert(report.drained);
});
await check('failures are counted without exception or body disclosure',async()=>{
  const {report}=await runSoak({...CONFIG,cohort:1},async()=>{throw Error('SECRET_OWNER_TEXT');});
  assert.equal(report.stopReason,'error_limit');assert.equal(report.errors,1);assert.equal(report.admitted,1);assert(!JSON.stringify(report).includes('SECRET'));
  const malformed=await runSoak({...CONFIG,cohort:1},async()=>({operation:'SECRET_OWNER_TEXT',bytes:0}));assert.equal(malformed.report.errors,1);assert(!JSON.stringify(malformed.report).includes('SECRET'));
});
await check('operation deadline aborts and bounded drain detects ignored cancellation',async()=>{
  const {report}=await runSoak({...CONFIG,cohort:1,operationTimeoutMs:10},({signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('private timeout')),{once:true})));
  assert.equal(report.stopReason,'operation_timeout');assert.equal(report.timeouts,1);assert(report.drained);
  const hung=await runSoak({...CONFIG,cohort:1,operationTimeoutMs:10,drainTimeoutMs:10},()=>new Promise(()=>{}));
  assert.equal(hung.report.drained,false);assert.equal(hung.report.outstanding,1);assert.equal(hung.report.completed,0);
});
await check('resource ceiling stops before admitting work',async()=>{
  let called=false;const {report}=await runSoak(CONFIG,()=>{called=true;return {operation:'history'};},{rss:()=>2*1024**3});
  assert.equal(report.stopReason,'rss_limit');assert.equal(report.admitted,0);assert(!called);
});
await check('help invalid and unapproved execution never import database dependencies',()=>{
  const file=fileURLToPath(new URL('./soak-harness.mjs',import.meta.url));
  for(const args of [[],['--help'],['--bad'],['--run-disposable',...Object.entries(CONFIG).map(([k,v])=>`--${k}=${v}`)]]){
    const result=spawnSync(process.execPath,[file,...args],{env:{PATH:process.env.PATH,SYSTEMROOT:process.env.SYSTEMROOT,OWNAPI_PG_PASSWORD:'SECRET_SENTINEL'},encoding:'utf8',timeout:3000});
    assert.equal(result.status,args.length===0||args[0]==='--help'?0:2);assert(!`${result.stdout}${result.stderr}`.includes('SECRET_SENTINEL'));assert(!`${result.stdout}${result.stderr}`.includes('ERR_MODULE_NOT_FOUND'));
  }
});
await check('process watchdog exits with explicit unverified cleanup on a hung operation',()=>{
  const moduleUrl=new URL('./soak-harness.mjs',import.meta.url).href;
  const source=`import {withProcessWatchdog} from ${JSON.stringify(moduleUrl)}; await withProcessWatchdog(30,()=>new Promise(()=>{}));`;
  const result=spawnSync(process.execPath,['--input-type=module','-e',source],{encoding:'utf8',timeout:3000});
  assert.equal(result.status,1);const output=JSON.parse(result.stderr.trim());assert.deepEqual(output,{event:'soak_error',code:'soak_watchdog_timeout',cleanup:'unverified'});
});
console.log(`${passed} synthetic soak checks passed`);
