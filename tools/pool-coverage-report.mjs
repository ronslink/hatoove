#!/usr/bin/env node
/** Explicit engineering report. No generation, policy persistence, bootstrap or .env loading. */
import {pathToFileURL} from 'node:url';
import {buildPoolCoverageReport, validateCoverageTargets, validateCoverageSnapshot} from '../server/pool-coverage.mjs';

const HELP = `Usage: node tools/pool-coverage-report.mjs --mode=snapshot --targets=PATH --snapshot=PATH
       node tools/pool-coverage-report.mjs --mode=postgres --targets=PATH
Targets: [{"examId":"...","family":"...","version":"v1","targetSets":0}]
Explicit whole-set targets only. Snapshot mode is supplied evidence; postgres mode reads the configured learner role.
No default target, content generation, human acceptance claim or database provisioning.`;
const errorOutput = code => console.error(JSON.stringify({event: 'pool_coverage_error', code}));
const invalid = () => { throw new TypeError('pool_coverage_invalid'); };
export function parseCoverageArguments(argv) {
  if (!argv.length || (argv.length === 1 && argv[0] === '--help')) return null;
  const args = {};
  for (const arg of argv) {
    const match = /^--(mode|targets|snapshot)=(.+)$/.exec(arg);
    if (!match || Object.hasOwn(args, match[1]) || match[2].length > 4096 || /[\x00-\x1f]/.test(match[2])) invalid();
    args[match[1]] = match[2];
  }
  if (!['snapshot', 'postgres'].includes(args.mode) || !args.targets) invalid();
  if ((args.mode === 'snapshot') !== Object.hasOwn(args, 'snapshot')) invalid();
  return args;
}
async function jsonFile(file) {
  // Bound memory use for supplied files before parsing; no file content reaches diagnostics.
  const {open} = await import('node:fs/promises');
  const handle = await open(file, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) invalid();
    return JSON.parse(await handle.readFile('utf8'));
  } finally { await handle.close(); }
}
export async function main(argv = process.argv.slice(2)) {
  let args, targets, supplied;
  try {
    args = parseCoverageArguments(argv);
    if (!args) { console.log(HELP); return 0; }
    targets = validateCoverageTargets(await jsonFile(args.targets));
    if (args.mode === 'snapshot') supplied = validateCoverageSnapshot(await jsonFile(args.snapshot));
  } catch { errorOutput('pool_coverage_invalid'); return 2; }
  let pool, failed = false, report;
  try {
    if (args.mode === 'snapshot') report = buildPoolCoverageReport(targets, supplied);
    else {
      // Import/configuration is deliberately deferred until all arguments and target data are valid.
      const {persistentConfig, persistentRolePool} = await import('../server/owned-postgres/provision.mjs');
      const {readPoolCoverageSnapshot} = await import('../server/owned-postgres/pool-coverage.mjs');
      if (!process.env.OWNAPI_PG_HOST || !process.env.OWNAPI_PG_PORT || !process.env.OWNAPI_PG_DATABASE ||
          !process.env.OWNAPI_PG_SCHEMA || !process.env.OWNAPI_PG_ROLE_PREFIX) invalid();
      pool = persistentRolePool(persistentConfig(), 'learner', {max: 1});
      pool.on('error', () => { failed = true; });
      report = buildPoolCoverageReport(targets, await readPoolCoverageSnapshot(pool, targets), {provenance: 'database-derived'});
    }
  } catch { failed = true; }
  finally { if (pool) await pool.end().catch(() => { failed = true; }); }
  if (failed) { errorOutput('pool_coverage_unavailable'); return 1; }
  console.log(JSON.stringify(report));
  return 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(code => { process.exitCode = code; }, () => { errorOutput('pool_coverage_unavailable'); process.exitCode = 1; });
}
