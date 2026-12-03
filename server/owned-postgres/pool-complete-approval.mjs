/** Apply exact accepted POOL-COMPLETE text/audio reviews without replacing later decisions. */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {recordReviewerAuthority,recordContentReview} from './content-review.mjs';

export const POOL_COMPLETE_APPROVAL=JSON.parse(readFileSync(new URL('./pool-complete-approval.json',import.meta.url),'utf8'));
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const eventId=key=>{const h=hash('pool-complete-release/2026-12-03/'+key).slice(0,32);return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;};

export async function applyPoolCompleteApprovedReviews(pool) {
  const meta=POOL_COMPLETE_APPROVAL,examId=meta.examId;
  const subjects=[
    ...meta.subjects.map(s=>({id:s.setId+'@'+s.version,sha256:s.sha256,category:'educational',language:''})),
    ...meta.audio.map(s=>({id:s.mediaId+'@'+s.version,sha256:s.descriptorSubjectSha256,category:s.category,language:s.language})),
  ];
  const evidenceRef='instruction://ron-product-owner/2026-12-03/pool-complete-text-audio-approved';
  const evidenceSha256=hash(meta.instruction);
  const rationale=`Ron (product owner), ${meta.reviewDate}: "${meta.instruction}". ${meta.acceptanceContext} Exact text/audio packet ${meta.packetSha256}; canonical source ${meta.batches.map(b=>b.canonicalBatchSha256).join(", ")}. No additional professional qualification or physical-device testing is asserted.`;
  const client=await pool.connect();let begun=false;
  try {
    await client.query('BEGIN');begun=true;
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,7351))',[examId]);
    // Validate every content and audio subject before granting authority or recording any review.
    for(const item of subjects) {
      const {rows:[row]}=await client.query("SELECT * FROM resolve_review_subject('content',$1,$2,'')",[examId,item.id]);
      if(!row||row.subject_sha256!==item.sha256||row.category!==item.category||row.language!==item.language) throw new Error('pool_complete_approved_subject_mismatch');
    }
    const authorities=new Map();let authorityRevoked=false;
    for(const item of subjects) {
      const key=item.category+':'+item.language;
      if(authorities.has(key))continue;
      const {rows:[head]}=await client.query('SELECT authority_id,action FROM content_review_authority WHERE reviewer_id=$1 AND exam_id=$2 AND category=$3 AND language=$4 ORDER BY revision DESC LIMIT 1',[meta.reviewerId,examId,item.category,item.language]);
      if(head&&head.action!=='grant'){authorities.set(key,null);authorityRevoked=true;continue;}
      const authorityId=head?.authority_id??(await recordReviewerAuthority(client,{eventId:eventId('authority/'+key),reviewerId:meta.reviewerId,reviewerName:meta.reviewerName,examId,category:item.category,language:item.language,action:'grant',expectedAuthorityId:null,evidenceRef,evidenceSha256,rationale})).authorityId;
      authorities.set(key,authorityId);
    }
    let approved=0,skipped=0;
    for(const item of subjects) {
      const authorityId=authorities.get(item.category+':'+item.language);
      if(!authorityId){skipped++;continue;}
      const {rows:[existing]}=await client.query("SELECT decision_id FROM content_review_decision WHERE exam_id=$1 AND subject_kind='content' AND subject_id=$2 AND subject_version='' AND subject_sha256=$3 AND category=$4 AND language=$5 ORDER BY revision DESC LIMIT 1",[examId,item.id,item.sha256,item.category,item.language]);
      if(existing){skipped++;continue;}
      // The shared audio review writer verifies the exact shipped WAV before approving it.
      await recordContentReview(client,{eventId:eventId(item.id),subject:{kind:'content',examId,subjectId:item.id,version:'',sha256:item.sha256},category:item.category,language:item.language,authorityId,expectedDecisionId:null,decision:'approve',packetSha256:meta.packetSha256,evidenceRef,evidenceSha256,rationale});
      approved++;
    }
    await client.query('COMMIT');begun=false;
    return {approved,skipped,total:subjects.length,authorityRevoked};
  } catch(error) {
    if(begun)await client.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally {client.release();}
}
