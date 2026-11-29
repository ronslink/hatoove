/** Exact pending0054 recovery. Never rewrite applied SQL or normalize installed function bodies. */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

export const REQUIRED_WRITING_ID='0054-required-writing-tasks';
export const REQUIRED_WRITING_REPLACEMENT_ID='0054-required-writing-eol-v1';
const originalSha='4767b7c4bc373f8b0ce8e8d05a1b34b4b9d1279952a8bea18749217f02378f09';
const replacementSha='9ccbf0bf4cd112d00868270c8713537e4bd52fc36b2944ab7d5f861f87406846';
const pinsSha='0d994b29dfd2d71ddcbaf45e26e7c338ba78708d57a77fe7682828383095a9e4';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const invalid=()=>{throw new Error('required_writing_upgrade_invalid');};
const stable=value=>JSON.stringify(value&&typeof value==='object'&&!Array.isArray(value)
  ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,JSON.parse(stable(value[key]))]))
  :Array.isArray(value)?value.map(item=>JSON.parse(stable(item))):value);

function artifact(bytes,expected) {
  const raw=bytes.toString('utf8'),rest=raw.replaceAll('\r\n','');
  if(rest.includes('\r')||(raw.includes('\r\n')&&rest.includes('\n')))invalid();
  const lf=raw.replaceAll('\r\n','\n');
  if(digest(lf)!==expected)invalid();
  return {lf,ending:raw.includes('\r\n')?'CRLF':'LF',hashes:{LF:digest(lf),CRLF:digest(lf.replaceAll('\n','\r\n'))}};
}

async function pins() {
  const bytes=await readFile(new URL('../migration-replacements/0054-predecessors-v1.json',import.meta.url));
  artifact(bytes,pinsSha);
  return JSON.parse(bytes.toString('utf8'));
}

async function replacement() {
  const bytes=await readFile(new URL('../migration-replacements/0054-required-writing-eol-v1.sql',import.meta.url));
  artifact(bytes,replacementSha);
  return bytes;
}

// Schema-independent attestation of the exact verified body vector. Dynamic OIDs and ACLs
// are checked in the transaction, but do not enter a portable historical receipt.
const fingerprint=vector=>digest(JSON.stringify({pins:pinsSha,endings:vector}));

async function snapshot(client,schema) {
  const {rows}=await client.query(`SELECT p.proname,p.prosrc,
    jsonb_build_object('oid',p.oid,'owner',p.proowner,'acl',p.proacl,'namespace',p.pronamespace) AS identity,
    (to_jsonb(p)-ARRAY['prosrc','pronamespace','proowner','proacl','oid','prolang','proargdefaults'])
      ||jsonb_build_object('language',l.lanname,'arguments',pg_get_function_arguments(p.oid)) AS attributes
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
    WHERE n.nspname=$1 AND p.proname=ANY($2) ORDER BY p.proname`,
  [schema,['finalise_mock_run','form_review_allowed','protect_mock_run','protect_mock_writing']]);
  return rows;
}

/** Caller holds the schema migration lock and a transaction until SQL and receipt commit. */
export async function prepareRequiredWritingUpgrade(client,config,bytes) {
  const original=artifact(bytes,originalSha),expected=await pins(),before=await snapshot(client,config.schema);
  if(before.length!==expected.length)invalid();
  const vector=before.map((row,index)=>{
    const pin=expected[index];
    // Only the trusted search_path template is rendered; actual database text is untouched.
    const attributes={...pin.attributes,proconfig:pin.attributes.proconfig.map(value=>value.replace('__SCHEMA__',config.schema))};
    if(row.proname!==pin.name||stable(row.attributes)!==stable(attributes))invalid();
    const ending=Object.keys(pin.bodyHashes).find(key=>pin.bodyHashes[key]===digest(row.prosrc));
    if(!ending)invalid();
    return ending;
  });
  // Only protect_mock_writing has a multiline predecessor needle. Other exact body
  // variants are safe with the frozen SQL and require no replacement receipt.
  const required=vector[3]!==original.ending;
  return {before,executed:required?await replacement():bytes,
    replacementId:required?REQUIRED_WRITING_REPLACEMENT_ID:null,
    inventorySha:required?fingerprint(vector):null};
}

export async function verifyRequiredWritingMetadata(client,config,before) {
  const after=await snapshot(client,config.schema);
  const metadata=rows=>rows.map(({proname,identity,attributes})=>({proname,identity,attributes}));
  if(stable(metadata(before))!==stable(metadata(after)))invalid();
}

export async function validateRequiredWritingReceipt(row,bytes) {
  if(row.id!==REQUIRED_WRITING_ID||row.replacement_id!==REQUIRED_WRITING_REPLACEMENT_ID)invalid();
  await pins();
  const original=artifact(bytes,originalSha),executed=artifact(await replacement(),replacementSha);
  const originalEnding=Object.keys(original.hashes).find(key=>original.hashes[key]===row.superseded_checksum);
  if(!originalEnding||!Object.values(executed.hashes).includes(row.checksum))invalid();
  // Enumerate only pinned predecessor vectors whose multiline needle mismatched.
  const allowed=Array.from({length:16},(_,mask)=>Array.from({length:4},(_,index)=>(mask&(1<<index))?'CRLF':'LF'))
    .filter(vector=>vector[3]!==originalEnding).map(fingerprint);
  if(!allowed.includes(row.inventory_sha256))invalid();
}
