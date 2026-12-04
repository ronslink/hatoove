/** Explicit disposable HTTP/PG workload. No import-time connections or provider configuration. */
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {monitorEventLoopDelay,performance} from 'node:perf_hooks';
import {guardFixture,validateConfig,runSoak,distribution} from './soak-harness.mjs';

const pause=ms=>new Promise(r=>setTimeout(r,ms));
const within=async(promise,ms)=>{let t;try{return await Promise.race([promise,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('soak_deadline')),ms);})]);}finally{clearTimeout(t);}};
const TEXT='Sehr geehrte Frau Weber, vielen Dank für Ihre Nachricht. Ich komme am Freitag und bringe die Unterlagen mit. Mit freundlichen Grüßen';
const POLICY=['B1PREP_CONTENT_MODE','B1PREP_SERVE_REVIEW','B1PREP_SERVE_RIGHTS'];
const check=(condition)=>{if(!condition)throw Error('soak_invariant_failed');};
export async function runFixture(input,{failureProbe=null}={}) {
  const config=validateConfig(input),environment=guardFixture();
  if(failureProbe!==null&&failureProbe!=='blocked_http')throw Error('soak_probe_invalid');
  // Database imports occur only after both argument and fixed-target guards.
  const [{createFixture},{createPostgresWorld},{createPostgresDatastore},{createOwnedApi},{createWorker},
    {createExamCatalogue},{importPackage},{createListeningFixture}]=await Promise.all([
    import('../server/owned-postgres/bootstrap.mjs'),import('../server/owned-postgres/fixture.mjs'),
    import('../server/owned-postgres/adapter.mjs'),import('../server/owned-api.mjs'),import('../server/owned-postgres/worker.mjs'),
    import('../server/preparation-contract.mjs'),import('../server/owned-postgres/package-importer.mjs'),import('./exam-s5-fixture.mjs')]);
  const pg=createRequire(new URL('../server/owned-postgres/bootstrap.mjs',import.meta.url))('pg');
  const saved=Object.fromEntries(POLICY.map(k=>[k,process.env[k]]));
  process.env.B1PREP_CONTENT_MODE='internal-preview';delete process.env.B1PREP_SERVE_REVIEW;delete process.env.B1PREP_SERVE_RIGHTS;
  let db,observer,mediaRoot,server,agent,scheduler,pump,stopWorker=false,sampling=false,sampleTask,report,cleanupOk=false;
  const owners=[],handlers=new Set(),poolCheckout=[],samples=[],httpLatencies=[];let poolCheckoutObserved=0,httpLatencyObserved=0;
  const counters={httpRequests:0,httpResponses:0,httpTransportErrors:0,httpUnexpectedStatus:0,httpBytes:0,expectedRefusals:0,workerClaims:0,workerErrors:0};
  const setupStart=performance.now();
  const eventLoop=monitorEventLoopDelay({resolution:10});
  let probeActive=false,releaseProbe;const probeGate=new Promise(resolve=>{releaseProbe=resolve;});
  try {
    mediaRoot=await mkdtemp(path.join(tmpdir(),'hatoove-soak-'));
    db=await createFixture();
    observer=new pg.Pool({...db.config,max:1,connectionTimeoutMillis:3000,statement_timeout:3000});
    const postgresVersion=(await observer.query("SELECT current_setting('server_version') AS version")).rows[0].version;
    check(typeof postgresVersion==='string'&&/^[0-9]+(?:\.[0-9]+)*(?:[ (].*)?$/.test(postgresVersion)&&postgresVersion.length<160);
    const runtime={nodeVersion:process.versions.node,postgresVersion,platform:process.platform,architecture:process.arch,workerConcurrency:1,
      poolMax:Object.fromEntries(['admin','learner','auth','worker','deletion','payments','migration','operator'].map(role=>[role,db[role].options.max])),observerPoolMax:observer.options.max};
    // Measure checkout latency, which includes connection creation; do not call it server queue wait.
    for(const key of ['learner','auth','worker','deletion','payments']) {
      const pool=db[key];pool.options.statement_timeout=4000;pool.options.lock_timeout=1500;pool.options.connectionTimeoutMillis=4000;
      pool.on('error',()=>{counters.workerErrors++;});
      const original=pool.connect.bind(pool);
      pool.connect=(callback)=>{
        const begun=performance.now();
        const record=()=>{poolCheckoutObserved++;if(poolCheckout.length<10000)poolCheckout.push(performance.now()-begun);};
        if(callback)return original((error,client,release)=>{record();callback(error,client,release);});
        return original().finally(record);
      };
    }
    const catalogue=createExamCatalogue({enabled:['telc-deutsch-b1','dtz-a2-b1']});
    const world=await createPostgresWorld({fixture:db,examCatalogue:catalogue});
    const port=createPostgresDatastore({pool:db.learner,mediaRoot,examCatalogue:catalogue});
    const api=createOwnedApi({datastore:port,sessions:world.sessions,settings:world.settings,accountDeletion:world.deletion});
    await importPackage(db.migration,await createListeningFixture({examId:'dtz-a2-b1',mediaRoot,durationMs:30000}),{mediaRoot});
    server=http.createServer((req,res)=>{
      const task=(async()=>{
        if(probeActive&&failureProbe==='blocked_http'&&req.method==='PUT'){await probeGate;if(res.destroyed)return;}
        await api.handleNode(req,res,{originChecked:true});
      })().catch(()=>{if(!res.headersSent)res.writeHead(500);res.end();}).finally(()=>handlers.delete(task));
      handlers.add(task);
    });
    server.requestTimeout=10000;server.headersTimeout=5000;
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const portNumber=server.address().port;
    agent=new http.Agent({keepAlive:true,maxSockets:config.cohort+1});
    async function request(account,method,url,body,expected=200,extra={},signal=null) {
      const payload=body===undefined?null:JSON.stringify(body);check(payload===null||Buffer.byteLength(payload)<65536);
      const begun=performance.now();counters.httpRequests++;let value;
      try {value=await new Promise((resolve,reject)=>{
        const requestSignal=signal?AbortSignal.any([signal,AbortSignal.timeout(Math.min(config.operationTimeoutMs,10000))]):AbortSignal.timeout(Math.min(config.operationTimeoutMs,10000));
        const req=http.request({hostname:'127.0.0.1',port:portNumber,path:url,method,agent,signal:requestSignal,
          headers:{accept:'application/json',...(account?{cookie:account.cookie,...(account.id?{'x-hatoove-account':account.id}:{})}:{}),
            ...(payload===null?{}:{'content-type':'application/json','content-length':Buffer.byteLength(payload)}),...extra}},res=>{
          const chunks=[];let n=0;res.on('data',chunk=>{n+=chunk.length;if(n>1048576){res.destroy();reject(Error('soak_response_bound'));}else chunks.push(chunk);});
          res.on('error',()=>reject(Error('soak_transport_failed')));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks)}));
        });
        req.setTimeout(Math.min(config.operationTimeoutMs,10000),()=>req.destroy(Error('soak_request_timeout')));
        req.on('error',()=>reject(Error('soak_transport_failed')));req.end(payload);
      });}catch(error){counters.httpTransportErrors++;throw error;}
      finally {httpLatencyObserved++;if(httpLatencies.length<10000)httpLatencies.push(performance.now()-begun);}
      counters.httpResponses++;counters.httpBytes+=value.bytes.length;
      if(value.status!==expected){counters.httpUnexpectedStatus++;check(false);}if(expected>=400)counters.expectedRefusals++;
      let json=null;try{json=JSON.parse(value.bytes);}catch{}
      return {...value,json};
    }
    for(let n=0;n<config.cohort;n++) {
      check(performance.now()-setupStart<180000);
      const signup=await request(null,'POST','/api/auth/sign-up/email',{name:'Synthetic soak',email:'soak-'+randomUUID()+'@example.invalid',password:'synthetic-'+randomUUID()});
      const cookie=String(signup.headers['set-cookie'][0]).split(';')[0];
      const account={cookie,id:null};account.id=(await request(account,'GET','/api/v1/account')).json.id;
      account.preparation=(await request(account,'GET','/api/v1/preparations')).json.preparations.find(p=>p.exam_id==='telc-deutsch-b1'&&p.state==='active').id;
      account.attempt=(await request(account,'POST','/api/v1/attempts',{preparationId:account.preparation},201)).json.id;
      account.revision=1;account.text='';account.submission=null;account.event=randomUUID();
      const dtz=(await port.createPreparation(account.id,'dtz-a2-b1')).preparation;
      const run=(await port.startMockRun(account.id,{preparationId:dtz.id,formId:'s5.dtz-a2-b1.listening.practice',formVersion:'v1',releaseVersion:'v9001',eventId:randomUUID()})).run;
      const recording=run.members.flatMap(m=>m.recordings)[0];
      await port.mutateMockPlayback(account.id,run.id,{eventId:randomUUID(),mediaId:recording.media_id,mediaVersion:recording.media_version,expectedRevision:0,action:'begin'});
      account.media=`/api/v1/mock-runs/${run.id}/media/${recording.media_id}/${recording.media_version}`;
      owners.push(account);
    }
    const setupMs=performance.now()-setupStart;
    const worker=createWorker({pool:db.worker});
    pump=(async()=>{while(!stopWorker){try{if((await worker.runOnce()).claimed)counters.workerClaims++;}catch{counters.workerErrors++;}await pause(20);}})();
    async function sample(){
      const row=(await observer.query(`SELECT
        (SELECT count(*)::int FROM pg_stat_activity WHERE application_name=$1) AS connections,
        (SELECT count(*)::int FROM pg_locks l JOIN pg_stat_activity a USING(pid) WHERE a.application_name=$1 AND NOT l.granted) AS waiting_locks`,[db.schema])).rows[0];
      const queue=(await db.admin.query("SELECT count(*)::int AS outstanding,COALESCE(EXTRACT(EPOCH FROM clock_timestamp()-MIN(s.created_at))*1000,0)::float8 AS age FROM jobs j JOIN submissions s ON s.id=j.submission_id WHERE j.status IN ('queued','running')")).rows[0];
      if(samples.length<10000)samples.push({connections:row.connections,waitingLocks:row.waiting_locks,queueOutstanding:queue.outstanding,queueAgeMs:Math.max(0,queue.age),poolWaiting:db.learner.waitingCount});
    }
    await sample();sampling=true;
    sampleTask=(async()=>{while(sampling){await pause(100);if(sampling)await sample();}})();sampleTask.catch(()=>{});
    poolCheckout.length=0;poolCheckoutObserved=0;httpLatencies.length=0;httpLatencyObserved=0;const measured={...counters},cpu=process.cpuUsage();eventLoop.enable();
    probeActive=true;
    scheduler=await runSoak(config,async({learner,sequence,signal})=>{
      const a=owners[learner],step=sequence%7;
      const opRequest=(owner,method,url,body,expected=200,extra={})=>request(owner,method,url,body,expected,extra,signal);
      if(step===0 && !a.submission){a.text=TEXT+' '+sequence;const r=await opRequest(a,'PUT',`/api/v1/attempts/${a.attempt}`,{expectedRevision:a.revision,text:a.text});a.revision=r.json.revision;return {operation:'draft_save'};}
      if(step===1 || step===0){const r=await opRequest(a,'GET',`/api/v1/attempts/${a.attempt}`);check(r.json.text===a.text);return {operation:'draft_read'};}
      if(step===2){const r=await opRequest(a,'GET',`/api/v1/attempts?preparationId=${a.preparation}`);check(r.json.attempts.some(x=>x.id===a.attempt));return {operation:'history'};}
      if(step===3){const p=(await opRequest(a,'GET',`/api/v1/practice/next?preparationId=${a.preparation}&family=LV2`)).json;
        check(p.attempt&&p.set);const answers=p.set.items.map(i=>({item_id:i.item_id,answer:i.options[0].value}));
        await opRequest(a,'POST','/api/v1/practice/check',{preparationId:a.preparation,attemptId:p.attempt.attempt_id,answers});return {operation:'objective'};}
      if(step===4&&!a.submission){const result=await opRequest(a,'POST',`/api/v1/attempts/${a.attempt}/submissions`,{expectedRevision:a.revision,eventId:a.event},202);a.submission=result.json.submissionId;return {operation:'submission'};}
      if(step===4||step===5){if(a.submission)await opRequest(a,'GET',`/api/v1/submissions/${a.submission}`);else await opRequest(a,'GET',`/api/v1/attempts/${a.attempt}`);return {operation:'result'};}
      const audio=await opRequest(a,'GET',a.media,undefined,206,{range:'bytes=0-127'});check(audio.bytes.length===128);return {operation:'audio',bytes:audio.bytes.length};
    });
    eventLoop.disable();sampling=false;await sampleTask;
    const cpuUsed=process.cpuUsage(cpu);
    report={...scheduler.report,transport:'loopback_owned_http',environment:environment.kind,runtime,failureProbe,setupMs:Number(setupMs.toFixed(3)),
      requests:{measured:counters.httpRequests-measured.httpRequests,responses:counters.httpResponses-measured.httpResponses,
        transportErrors:counters.httpTransportErrors-measured.httpTransportErrors,unexpectedStatus:counters.httpUnexpectedStatus-measured.httpUnexpectedStatus,
        responseBytes:counters.httpBytes-measured.httpBytes,latency:distribution(httpLatencies),latencyObserved:httpLatencyObserved,
        latencyTruncated:httpLatencyObserved>httpLatencies.length,latencyBasis:'all_completed_http_attempts'},
      resources:{poolCheckoutLatency:distribution(poolCheckout),poolCheckoutObserved,poolCheckoutTruncated:poolCheckoutObserved>poolCheckout.length,poolCheckoutBasis:'includes_connection_creation',
        peakPoolWaiting:Math.max(0,...samples.map(x=>x.poolWaiting)),peakConnections:Math.max(0,...samples.map(x=>x.connections)),
        peakWaitingLocks:Math.max(0,...samples.map(x=>x.waitingLocks)),peakQueueOutstanding:Math.max(0,...samples.map(x=>x.queueOutstanding)),
        peakQueueAgeMs:Math.max(0,...samples.map(x=>x.queueAgeMs)),samples:samples.length,samplingBasis:'initial_baseline_through_workload_drain',
        eventLoopP95Ms:eventLoop.percentile(95)/1e6,eventLoopP99Ms:eventLoop.percentile(99)/1e6,
        processCpuUserMs:cpuUsed.user/1000,processCpuSystemMs:cpuUsed.system/1000,
        hostCpuSteal:'unobserved',networkBandwidth:'unobserved',databaseHostResources:'unobserved'},
      limitations:['synthetic_fixture_only','setup_authentication_outside_measurement','fixture_trusted_origin_no_tls_caddy',
        'no_production_auth_throttle','closed_loop_not_open_arrival','no_real_provider_email_payment','local_results_are_not_production_capacity'],
      invariantStatus:'unverified',invariants:{ownership:null,replay:null,oneDebit:null,textPreserved:null,objectiveRecorded:null},ok:false};
    check(report.drained);
    if(['duration','operation_limit'].includes(report.stopReason)&&report.errors===0){
    for(const a of owners){
      if(!a.text){a.text=TEXT;const saved=await request(a,'PUT',`/api/v1/attempts/${a.attempt}`,{expectedRevision:a.revision,text:a.text});a.revision=saved.json.revision;}
      if(!a.submission){a.submission=(await request(a,'POST',`/api/v1/attempts/${a.attempt}/submissions`,{expectedRevision:a.revision,eventId:a.event},202)).json.submissionId;}
      const replay=await request(a,'POST',`/api/v1/attempts/${a.attempt}/submissions`,{expectedRevision:a.revision,eventId:a.event},202);check(replay.json.submissionId===a.submission);
      check((await request(a,'GET',`/api/v1/attempts/${a.attempt}`)).json.text===a.text);
      if(owners.length>1){const foreign=owners[(owners.indexOf(a)+1)%owners.length];await request(foreign,'GET',`/api/v1/attempts/${a.attempt}`,undefined,404);await request(foreign,'GET',a.media,undefined,404);}
      const independent=(await request(a,'POST','/api/v1/attempts',{preparationId:a.preparation},201)).json;
      await request(a,'PUT',`/api/v1/attempts/${independent.id}`,{expectedRevision:1,text:TEXT});
      await request(a,'PUT',`/api/v1/attempts/${independent.id}`,{expectedRevision:1,text:'must not replace preserved text'},409);
      check((await request(a,'GET',`/api/v1/attempts/${independent.id}`)).json.text===TEXT);
    }
    const workerDeadline=performance.now()+30000;
    while(true){const count=(await db.admin.query("SELECT count(*)::int AS n FROM jobs WHERE status IN ('queued','running')")).rows[0].n;if(!count)break;check(performance.now()<workerDeadline);await pause(50);}
    for(const a of owners){
      const balance=(await db.admin.query('SELECT used,reserved FROM entitlements WHERE owner_id=$1 AND exam_id=$2',[a.id,'telc-deutsch-b1'])).rows[0];check(balance.used===1&&balance.reserved===0);
      const ledger=(await db.admin.query('SELECT count(*)::int AS n FROM usage_ledger WHERE submission_id=$1',[a.submission])).rows[0];check(ledger.n===1);
      const job=(await db.admin.query('SELECT status FROM jobs WHERE submission_id=$1',[a.submission])).rows[0];check(job.status==='succeeded');
    }
    const objective=(await db.admin.query('SELECT count(*)::int AS n FROM item_evidence')).rows[0].n;
    report.invariants={ownership:owners.length>1,replay:true,oneDebit:true,textPreserved:true,objectiveRecorded:objective>0};
    report.invariantStatus=Object.values(report.invariants).every(Boolean)?'verified':'unverified';
    report.coverage={owners:owners.length,objectiveItems:objective,expectedRefusals:counters.expectedRefusals,workerClaims:counters.workerClaims};
    report.ok=report.errors===0&&counters.workerErrors===0&&Object.values(report.invariants).every(Boolean)&&report.operations.audio.count>0;
    }
  } finally {
    eventLoop.disable();sampling=false;stopWorker=true;releaseProbe();
    const cleanupErrors=[];
    const clean=async(fn,ms=10000)=>{try{await within(Promise.resolve().then(fn),ms);}catch{cleanupErrors.push('cleanup_failed');}};
    try{
      // Cancel only connections tagged with this random fixture schema; never another application.
      if(observer&&db&&(!report||!scheduler?.report.drained))await clean(()=>observer.query('SELECT pg_cancel_backend(pid) FROM pg_stat_activity WHERE application_name=$1 AND pid<>pg_backend_pid()',[db.schema]));
      if(pump)await clean(()=>pump);if(sampleTask)await clean(()=>sampleTask);
      if(scheduler)await clean(()=>scheduler.settled,5000);
      agent?.destroy();
      if(server){server.closeAllConnections();await clean(()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve())));}
      await clean(()=>Promise.allSettled([...handlers]));
      if(db)await clean(()=>db.cleanup());
      if(observer&&db)await clean(async()=>{const gone=(await observer.query('SELECT (SELECT count(*)::int FROM pg_namespace WHERE nspname=$1) AS schemas,(SELECT count(*)::int FROM pg_roles WHERE rolname=ANY($2::text[])) AS roles',[db.schema,Object.values(db.roles)])).rows[0];check(gone.schemas===0&&gone.roles===0);});
      if(mediaRoot)await clean(()=>rm(mediaRoot,{recursive:true,force:true}));cleanupOk=cleanupErrors.length===0;
    } finally {if(observer)await clean(()=>observer.end(),5000);for(const k of POLICY){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k];}}
    cleanupOk=cleanupErrors.length===0;check(cleanupOk);
  }
  return {...report,cleanup:{verified:cleanupOk},ok:report?.ok===true&&cleanupOk};
}
