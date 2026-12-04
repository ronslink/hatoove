#!/usr/bin/env node
/** Real bounded loopback HTTP/PG proof against the exact opt-in disposable fixture. */
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {guardFixture,withProcessWatchdog} from './soak-harness.mjs';
export async function main(args=process.argv.slice(2)){
  if(args.length!==1||args[0]!=='--run-disposable')throw Error('soak_fixture_opt_in_required');
  guardFixture();
  const {runFixture}=await import('./soak-harness-fixture.mjs');
  const config={cohort:4,durationMs:3000,intervalMs:20,maxOperations:200,maxErrors:0,operationTimeoutMs:5000,drainTimeoutMs:10000,maxRssMb:1024};
  const report=await runFixture(config);
  assert.equal(report.ok,true);assert.equal(report.transport,'loopback_owned_http');assert.equal(report.cleanup.verified,true);
  assert.equal(report.runtime.nodeVersion,process.versions.node);assert.match(report.runtime.postgresVersion,/^\d+/);
  assert.equal(report.runtime.workerConcurrency,1);assert.equal(report.runtime.poolMax.learner,1);assert.equal(report.invariantStatus,'verified');
  assert.equal(report.admitted,report.completed);assert.equal(report.outstanding,0);assert.equal(report.errors,0);assert(report.peakInFlight>1&&report.peakInFlight<=4);
  for(const operation of ['draft_save','draft_read','history','objective','submission','result','audio'])assert(report.operations[operation].count>0,operation);
  assert(Object.values(report.invariants).every(Boolean));assert.equal(report.coverage.workerClaims,4);assert(report.coverage.objectiveItems>=20);
  assert(report.resources.samples>0);assert(report.resources.peakConnections>0);assert(report.resources.poolCheckoutLatency.count>0);
  assert.equal(report.requests.measured,report.requests.responses+report.requests.transportErrors);
  assert(!JSON.stringify(report).includes('@'));assert(!JSON.stringify(report).includes('Sehr geehrte'));assert(!JSON.stringify(report).includes('ownapi_'));
  console.log(JSON.stringify({event:'soak_fixture_report',report}));
  const stopped=await runFixture({...config,maxRssMb:16});
  assert.equal(stopped.ok,false);assert.equal(stopped.stopReason,'rss_limit');assert.equal(stopped.admitted,0);assert.equal(stopped.cleanup.verified,true);
  assert.equal(stopped.invariantStatus,'unverified');assert(Object.values(stopped.invariants).every(value=>value===null));
  console.log('PASS bounded multi-owner HTTP workload, ownership/replay/debit/text/objective/media invariants and measured metadata');
  console.log('PASS real resource-stop refuses workload and verifies schema/roles/media cleanup');
  const aborted=await runFixture({...config,durationMs:2000,operationTimeoutMs:1000},{failureProbe:'blocked_http'});
  assert.equal(aborted.ok,false);assert.equal(aborted.stopReason,'operation_timeout');assert(aborted.timeouts>0);assert.equal(aborted.drained,true);
  assert.equal(aborted.requests.measured,aborted.requests.responses+aborted.requests.transportErrors);assert(aborted.requests.transportErrors>0);
  assert.equal(aborted.cleanup.verified,true);assert.equal(aborted.outstanding,0);
  console.log('PASS actual stalled HTTP requests abort, settle, retain failure accounting and verify cleanup');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)withProcessWatchdog(360000,()=>main()).catch(()=>{console.error('soak_pg_check_failed');process.exitCode=1;});
