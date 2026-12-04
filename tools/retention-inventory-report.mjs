#!/usr/bin/env node
/** Supplied-snapshot CLI only; never imports a database module or reads runtime configuration. */
import {open} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {buildRetentionInventory} from '../server/retention-inventory.mjs';

const HELP = `Usage: node tools/retention-inventory-report.mjs --request=PATH --snapshot=PATH
Explicit supplied metadata only; no database mode, policy defaults, generation, expiry or deletion.
Request requires asOf (UTC milliseconds ending Z) and targets with examId, kind, clock and periodDays.
Clock created-at means attempts.created_at for drafts or immutable submissions.created_at for submissions.
Clock last-save is unsupported. Age cutoff is inclusive; periods are fixed 24-hour days.`;
const invalid = () => { throw new TypeError('retention_inventory_invalid'); };
export function parseInventoryArguments(argv) {
  if (!argv.length || (argv.length === 1 && argv[0] === '--help')) return null;
  const args = {};
  for (const arg of argv) {
    const match = /^--(request|snapshot)=(.+)$/.exec(arg);
    if (!match || Object.hasOwn(args, match[1]) || match[2].length > 4096 || /[\x00-\x1f]/.test(match[2])) invalid();
    args[match[1]] = match[2];
  }
  if (!args.request || !args.snapshot) invalid();
  return args;
}
async function jsonFile(file) {
  const handle = await open(file, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024) invalid();
    return JSON.parse(await handle.readFile('utf8'));
  } finally { await handle.close(); }
}
export async function main(argv = process.argv.slice(2)) {
  try {
    const args = parseInventoryArguments(argv);
    if (!args) { console.log(HELP); return 0; }
    const report = buildRetentionInventory(await jsonFile(args.request), await jsonFile(args.snapshot));
    console.log(JSON.stringify(report)); return 0;
  } catch {
    console.error(JSON.stringify({event: 'retention_inventory_error', code: 'retention_inventory_invalid'})); return 2;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(code => { process.exitCode = code; });
}
