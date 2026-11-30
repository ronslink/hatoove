/** Apply Ron's exact POOL-01 batch 4 approval without superseding later review decisions. */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {recordReviewerAuthority,recordContentReview} from './content-review.mjs';

export const POOL04_APPROVAL=JSON.parse(readFileSync(new URL('./pool-04-approval.json',import.meta.url),'utf8'));
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const eventId=key=>{const h=hash('pool-04-release/2026-11-30/'+key).slice(0,32);return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;};

export async function applyPool04ApprovedReviews(pool) {
  const meta=POOL04_APPROVAL,examId=meta.examId;
  const evidenceRef='instruction://ron-product-owner/2026-11-30/pool-01-batch-4-approved';
  const evidenceSha256=hash(JSON.stringify({instruction:meta.instruction,confirmation:meta.confirmation}));
  const rationale=`Ron (product owner), ${meta.reviewDate}: "${meta.instruction}". Confirmation: "${meta.confirmation}". Exact two-set editorial packet ${meta.packetSha256}; canonical source ${meta.canonicalBatchSha256}. Owner content approval; no additional professional qualification or physical-device testing is asserted.`;
  const client=await pool.connect();let begun=false;
  try {
    await client.query('BEGIN');begun=true;
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,7351))',[examId]);
    for(const item of meta.subjects) {
      const {rows:[row]}=await client.query("SELECT * FROM resolve_review_subject('content',$1,$2,'')",[examId,item.setId+'@'+item.version]);
      if(!row||row.subject_sha256!==item.sha256||row.category!=='educational'||row.language!=='') throw new Error('pool04_approved_subject_mismatch');
    }
    const {rows:[head]}=await client.query("SELECT authority_id,action FROM content_review_authority WHERE reviewer_id=$1 AND exam_id=$2 AND category='educational' AND language='' ORDER BY revision DESC LIMIT 1",[meta.reviewerId,examId]);
    if(head&&head.action!=='grant') {
      await client.query('COMMIT');begun=false;
      return {approved:0,skipped:meta.subjects.length,authorityRevoked:true};
    }
    let authorityId=head?.authority_id;
    if(!authorityId) authorityId=(await recordReviewerAuthority(client,{eventId:eventId('authority'),reviewerId:meta.reviewerId,reviewerName:meta.reviewerName,examId,category:'educational',language:'',action:'grant',expectedAuthorityId:null,evidenceRef,evidenceSha256,rationale})).authorityId;
    let approved=0,skipped=0;
    for(const item of meta.subjects) {
      const subject={kind:'content',examId,subjectId:item.setId+'@'+item.version,version:'',sha256:item.sha256};
      const {rows:[existing]}=await client.query("SELECT decision_id FROM content_review_decision WHERE exam_id=$1 AND subject_kind='content' AND subject_id=$2 AND subject_version='' AND subject_sha256=$3 AND category='educational' AND language='' ORDER BY revision DESC LIMIT 1",[examId,subject.subjectId,item.sha256]);
      if(existing) {skipped++;continue;}
      await recordContentReview(client,{eventId:eventId(subject.subjectId),subject,category:'educational',language:'',authorityId,expectedDecisionId:null,decision:'approve',packetSha256:meta.packetSha256,evidenceRef,evidenceSha256,rationale});
      approved++;
    }
    await client.query('COMMIT');begun=false;
    return {approved,skipped,total:meta.subjects.length};
  } catch(error) {
    if(begun)await client.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally {client.release();}
}
