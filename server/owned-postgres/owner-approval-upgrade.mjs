/** Narrow recovery for pending0049; existing historical approvals are never rewritten. */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

export const OWNER_APPROVAL_ID='0049-review-owner-approval';
export const REPLACEMENT_ID='0049-preserve-review-state-v1';
export const REPLACEMENT_FILE=new URL('../migration-replacements/0049-preserve-review-state-v1.sql',import.meta.url);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export const HISTORICAL_INVENTORY_SHA256='682192f7c46e93788e41fbcb27c53795a7537a6196c2bbafebff1cae69ca37ef';
// Exact frozen LF and CRLF SQL inventories; do not normalize arbitrary authored content.
export const HISTORICAL_INVENTORY_SHA256S=Object.freeze([HISTORICAL_INVENTORY_SHA256,'2715e23ba22a571d3c7928c4602d4675f0306cbfdc70f4d0fd3b81da72dc85b0']);
const ORIGINAL_SHA256='88d890e0ff010c2e7a2df7cfe776d9a81e9aed079625524cc26ea7c9568369a9';
const REPLACEMENT_SHA256='9cdb8064721b7fa19f8f2c285209f55d4a000429b2d996ee53402b5df5c92941';
const invalid=()=>{throw new Error('owner_approval_replacement_invalid');};
const CONTENT_TABLES=['content_version','rubric_version','task_version','exam_package','objective_set','objective_key','vocab_entry','noun_entry','guide','guide_section','exam_blueprint','exam_form','exam_form_member','exam_media','content_review_baseline'];

// This inventory covers every input the historical approval can modify or resolve.
// No learner data is read. PostgreSQL's canonical jsonb text and C ordering make it reproducible.
export async function ownerApprovalInventory(client) {
  const {rows}=await client.query(`WITH subjects AS (
    SELECT 'content'::text AS kind,NULL::text AS exam_id,content_version_id AS subject_id,''::text AS version FROM content_version
    UNION ALL SELECT 'blueprint',exam_id,exam_id,version FROM exam_blueprint
    UNION ALL SELECT 'form',exam_id,form_id,version FROM exam_form
  ), inventory AS (
    SELECT jsonb_build_array('subject',s.kind,s.exam_id,s.subject_id,s.version,to_jsonb(r),to_jsonb(p)) AS value
      FROM subjects s
      LEFT JOIN LATERAL resolve_review_subject(s.kind,s.exam_id,s.subject_id,s.version) r ON true
      LEFT JOIN LATERAL project_content_review(s.kind,s.exam_id,s.subject_id,s.version) p ON true
    ${CONTENT_TABLES.map(table=>`UNION ALL SELECT jsonb_build_array('${table}',to_jsonb(t)-'created_at'-'imported_at') FROM ${table} t`).join('\n')}
    UNION ALL SELECT jsonb_build_array('guide_translation',to_jsonb(t)-'created_at') FROM guide_translation t
    UNION ALL SELECT jsonb_build_array('noun_translation',to_jsonb(t)-'created_at') FROM noun_translation t
    UNION ALL SELECT jsonb_build_array('authority',to_jsonb(t)) FROM content_review_authority t
    UNION ALL SELECT jsonb_build_array('decision',to_jsonb(t)) FROM content_review_decision t
  ) SELECT encode(sha256(convert_to(COALESCE(jsonb_agg(value ORDER BY value::text COLLATE "C"),'[]'::jsonb)::text,'UTF8')),'hex') AS sha256,
    count(*)::integer AS entries FROM inventory`);
  return rows[0];
}

export async function lockOwnerApprovalInventory(client) {
  await client.query(`LOCK TABLE ${[...CONTENT_TABLES,'guide_translation','noun_translation','content_review_authority','content_review_decision'].join(',')} IN SHARE MODE`);
}

export function canonicalDigest(bytes) {
  const raw=Buffer.from(bytes).toString('latin1'),withoutPairs=raw.replaceAll('\r\n','');
  if(withoutPairs.includes('\r')||(raw.includes('\r\n')&&withoutPairs.includes('\n')))invalid();
  return digest(Buffer.from(raw.replaceAll('\r\n','\n'),'latin1'));
}

export function assertOriginalArtifact(bytes) {
  if(canonicalDigest(bytes)!==ORIGINAL_SHA256)invalid();
}

export async function replacementArtifact() {
  const bytes=await readFile(REPLACEMENT_FILE);
  if(canonicalDigest(bytes)!==REPLACEMENT_SHA256)invalid();
  return bytes;
}

export function hasReplacementMetadata(row) {
  return ['replacement_id','superseded_checksum','inventory_sha256'].some(key=>row[key]!=null);
}

export async function validateReplacementReceipt(row,originalBytes) {
  if(row.id!==OWNER_APPROVAL_ID||row.replacement_id!==REPLACEMENT_ID||!/^[0-9a-f]{64}$/.test(row.inventory_sha256??'')||HISTORICAL_INVENTORY_SHA256S.includes(row.inventory_sha256))invalid();
  assertOriginalArtifact(originalBytes);
  const compatible=(bytes,sha)=>digest(bytes)===sha||digest(Buffer.from(bytes.toString('utf8').replaceAll('\r\n','\n')) )===sha||digest(Buffer.from(bytes.toString('utf8').replaceAll('\r\n','\n').replaceAll('\n','\r\n')))===sha;
  if(!compatible(originalBytes,row.superseded_checksum)||!compatible(await replacementArtifact(),row.checksum))invalid();
}
