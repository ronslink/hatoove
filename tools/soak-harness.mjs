#!/usr/bin/env node
/** Bounded synthetic workload scheduler. Importing this module performs no I/O. */
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';

const FIELDS = Object.freeze({cohort:[1,200],durationMs:[100,600000],intervalMs:[1,60000],maxOperations:[1,10000],
  maxErrors:[0,10000],operationTimeoutMs:[10,30000],drainTimeoutMs:[10,30000],maxRssMb:[16,16384]});
export const OPERATIONS = Object.freeze(['draft_save','draft_read','history','objective','submission','result','audio']);
const fail = () => { throw Error('soak_configuration_invalid'); };
export function validateConfig(value) {
  if (!value || Array.isArray(value) || typeof value !== 'object' || Object.keys(value).sort().join() !== Object.keys(FIELDS).sort().join()) fail();
  const result={};
  for (const [key,[min,max]] of Object.entries(FIELDS)) {
    const n=value[key]; if(!Number.isSafeInteger(n)||Object.is(n,-0)||n<min||n>max) fail(); result[key]=n;
  }
  if(result.maxErrors>result.maxOperations) fail();
  return Object.freeze(result);
}
export function parseArgs(args) {
  if(args.length===0 || (args.length===1 && args[0]==='--help')) return null;
  if(args[0]!=='--run-disposable') fail();
  const config={};
  for(const arg of args.slice(1)) {
    const match=/^--([A-Za-z]+)=(0|[1-9][0-9]*)$/.exec(arg);
    if(!match||!Object.hasOwn(FIELDS,match[1])||Object.hasOwn(config,match[1])) fail();
    config[match[1]]=Number(match[2]);
  }
  return validateConfig(config);
}
export function guardFixture(env=process.env) {
  const local=env.OWNAPI_PG_PORT==='62639' && env.OWNAPI_PG_DATABASE==='hatoove_spike';
  const ci=env.CI==='true' && env.GITHUB_ACTIONS==='true' && env.OWNAPI_PG_PORT==='5432' && env.OWNAPI_PG_DATABASE==='hatoove_ci';
  if(env.OWNAPI_PG_ALLOW!=='1'||env.OWNAPI_PG_HOST!=='127.0.0.1'||env.OWNAPI_PG_USER!=='postgres'||(!local&&!ci)) throw Error('soak_fixture_refused');
  // libpq-style defaults can otherwise override a supposedly isolated pg connection.
  if(Object.keys(env).some(k=>/^PG/.test(k) && env[k])) throw Error('soak_fixture_refused');
  return {kind:local?'local_disposable':'ci_disposable'};
}
export function distribution(values) {
  if(!Array.isArray(values)||values.length>10000||values.some(v=>!Number.isFinite(v)||v<0)) fail();
  const sorted=values.slice().sort((a,b)=>a-b);
  const at=q=>sorted.length?Number(sorted[Math.max(0,Math.ceil(q*sorted.length)-1)].toFixed(3)):null;
  return {count:sorted.length,p50Ms:at(.5),p95Ms:at(.95),p99Ms:at(.99),maxMs:at(1)};
}
const sleep=(ms,signal)=>new Promise(resolve=>{
  if(signal?.aborted)return resolve();
  const finish=()=>{clearTimeout(timer);signal?.removeEventListener('abort',finish);resolve();};
  const timer=setTimeout(finish,ms);signal?.addEventListener('abort',finish,{once:true});
});

/** Closed loop: one outstanding operation per learner; slow work reduces offered rate. */
export async function runSoak(input,execute,{rss=()=>process.memoryUsage().rss}={}) {
  const config=validateConfig(input);if(typeof execute!=='function')fail();
  const start=performance.now(), controller=new AbortController();
  const durations=[], failureDurations=[], byOperation=Object.fromEntries(OPERATIONS.map(k=>[k,[]]));
  let admitted=0,completed=0,errors=0,timeouts=0,bytes=0,inFlight=0,peakInFlight=0,peakRssBytes=0,reason=null;
  const stop=code=>{if(reason===null)reason=code;controller.abort();};
  const sample=()=>{const n=rss();if(!Number.isFinite(n)||n<0)throw Error('soak_sampler_invalid');peakRssBytes=Math.max(peakRssBytes,n);if(n>config.maxRssMb*1048576)stop('rss_limit');};
  sample();
  const durationTimer=setTimeout(()=>stop('duration'),config.durationMs);
  const sampler=setInterval(()=>{try{sample();}catch{stop('sampler_failed');}},Math.min(100,config.durationMs));
  const users=Array.from({length:config.cohort},(_,learner)=>(async()=>{
    let sequence=0;
    while(!controller.signal.aborted) {
      if(admitted>=config.maxOperations){stop('operation_limit');break;}
      admitted++;inFlight++;peakInFlight=Math.max(peakInFlight,inFlight);
      const begun=performance.now(), operationAbort=new AbortController();
      // Planned duration/count completion drains current operations; faults cancel them.
      const abort=()=>{if(!['duration','operation_limit'].includes(reason))operationAbort.abort();};controller.signal.addEventListener('abort',abort,{once:true});
      let timedOut=false;
      const timer=setTimeout(()=>{timedOut=true;operationAbort.abort();stop('operation_timeout');},config.operationTimeoutMs);
      try {
        const value=await execute({learner,sequence:sequence++,signal:operationAbort.signal});
        if(!value||!OPERATIONS.includes(value.operation)||!Number.isSafeInteger(value.bytes??0)||(value.bytes??0)<0||(value.bytes??0)>1048576)throw Error('soak_result_invalid');
        if(timedOut)throw Error('soak_operation_timeout');
        const elapsed=performance.now()-begun;durations.push(elapsed);byOperation[value.operation].push(elapsed);bytes+=value.bytes??0;
      } catch {failureDurations.push(performance.now()-begun);errors++;if(timedOut)timeouts++;if(errors>config.maxErrors)stop('error_limit');}
      finally {clearTimeout(timer);controller.signal.removeEventListener('abort',abort);completed++;inFlight--;}
      await sleep(config.intervalMs,controller.signal);
    }
  })());
  const settled=Promise.allSettled(users);
  // Admission ends at the duration/operation/error/resource boundary. Drain separately.
  await new Promise(resolve=>controller.signal.aborted?resolve():controller.signal.addEventListener('abort',resolve,{once:true}));
  clearTimeout(durationTimer);clearInterval(sampler);
  let drainTimer; const drained=await Promise.race([settled.then(()=>true),new Promise(resolve=>{drainTimer=setTimeout(()=>resolve(false),config.drainTimeoutMs);})]);clearTimeout(drainTimer);
  const report={schemaVersion:1,transport:'callback',unit:'workload_operation',model:'closed_loop_per_learner',config,
    elapsedMs:Number((performance.now()-start).toFixed(3)),stopReason:reason,drained,admitted,completed,errors,timeouts,
    outstanding:admitted-completed,peakInFlight,peakRssBytes,audioBytes:bytes,latencyBasis:'successful_operations',latency:distribution(durations),failureLatency:distribution(failureDurations),
    operations:Object.fromEntries(OPERATIONS.map(k=>[k,distribution(byOperation[k])]))};
  return {report,settled};
}
const HELP='Synthetic loopback owned HTTP/PostgreSQL soak; not production capacity evidence.\nUsage: node tools/soak-harness.mjs --run-disposable --cohort=N --durationMs=N --intervalMs=N --maxOperations=N --maxErrors=N --operationTimeoutMs=N --drainTimeoutMs=N --maxRssMb=N\nRequires the dedicated disposable PostgreSQL fixture; no default execution or remote URL.';
/** Last-resort process boundary: interrupted cleanup is explicitly unverified. */
export async function withProcessWatchdog(milliseconds,work) {
  if(!Number.isSafeInteger(milliseconds)||milliseconds<10||milliseconds>1200000||typeof work!=='function')fail();
  const timer=setTimeout(()=>{console.error(JSON.stringify({event:'soak_error',code:'soak_watchdog_timeout',cleanup:'unverified'}));process.exit(1);},milliseconds);
  try{return await work();}finally{clearTimeout(timer);}
}
export async function main(args=process.argv.slice(2)) {
  let config;
  try {config=parseArgs(args);if(!config){console.log(HELP);return 0;}guardFixture();}
  catch {console.error(JSON.stringify({event:'soak_error',code:'soak_configuration_or_fixture_invalid'}));return 2;}
  try {
    const {runFixture}=await import('./soak-harness-fixture.mjs');
    const report=await withProcessWatchdog(300000+config.durationMs+config.operationTimeoutMs+config.drainTimeoutMs,()=>runFixture(config));console.log(JSON.stringify(report));return report.ok?0:1;
  } catch {console.error(JSON.stringify({event:'soak_error',code:'soak_fixture_failed'}));return 1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().then(code=>{process.exitCode=code;},()=>{process.exitCode=1;});
