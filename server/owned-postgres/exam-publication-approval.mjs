/** Record Ron's exact packet approval; device evidence was waived, not performed. */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {recordReviewerAuthority,recordContentReview} from './content-review.mjs';

export const EXAM_PUBLICATION_APPROVAL=JSON.parse(readFileSync(new URL('./exam-publication-20261129.json',import.meta.url),'utf8'));
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const eventId=key=>{const h=hash('exam-publication/2026-11-29/'+key).slice(0,32);return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;};

export async function applyExamPublicationApprovedReviews(pool,examId,options={}) {
 const approval=EXAM_PUBLICATION_APPROVAL.exams.find(x=>x.examId===examId);
 if(!approval)throw new Error('unknown_approved_exam');
 const meta=EXAM_PUBLICATION_APPROVAL;
 const evidenceRef=`instruction://ron-product-owner/2026-11-29/${examId}-packet-approved`;
 const evidenceSha256=hash(meta.instruction);
 const rationale=`Ron (product owner), ${meta.reviewDate}: "${meta.instruction}". Reviewed ${examId} ${approval.reviewedRelease}, packet bundle ${approval.bundleSha256}. Owner approval; no additional professional qualification is asserted. Device evidence was explicitly waived for this release, not reported as performed.`;
 const client=await pool.connect();let begun=false;
 try {
  await client.query('BEGIN');begun=true;
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,7351))',[examId]);
  // Validate the entire approved inventory before writing any authority or decision.
  for(const subject of approval.subjects) {
   const {rows:[row]}=await client.query('SELECT * FROM resolve_review_subject($1,$2,$3,$4)',[subject.kind,examId,subject.subjectId,subject.version]);
   if(!row||row.subject_sha256!==subject.sha256)throw new Error('approved_subject_mismatch');
  }
  const scopes=[...new Map(approval.subjects.map(x=>[`${x.category}:${x.language}`,{category:x.category,language:x.language}])).values()];
  const heads=new Map();
  for(const scope of scopes) {
   const {rows:[head]}=await client.query('SELECT authority_id,action FROM content_review_authority WHERE reviewer_id=$1 AND exam_id=$2 AND category=$3 AND language=$4 ORDER BY revision DESC LIMIT 1',[meta.reviewerId,examId,scope.category,scope.language]);
   if(head&&head.action!=='grant') {
    await client.query('COMMIT');begun=false;
    return {approved:0,skipped:approval.subjects.length,authorityRevoked:true};
   }
   heads.set(`${scope.category}:${scope.language}`,head?.authority_id??null);
  }
  for(const scope of scopes) {
   const key=`${scope.category}:${scope.language}`;
   if(!heads.get(key)) {
    const receipt=await recordReviewerAuthority(client,{eventId:eventId(`${examId}/authority/${key}`),reviewerId:meta.reviewerId,reviewerName:meta.reviewerName,examId,...scope,action:'grant',expectedAuthorityId:null,evidenceRef,evidenceSha256,rationale});
    heads.set(key,receipt.authorityId);
   }
  }
  let approved=0,skipped=0;
  for(const item of approval.subjects) {
   const subject={kind:item.kind,examId,subjectId:item.subjectId,version:item.version,sha256:item.sha256};
   const {rows:[existing]}=await client.query('SELECT decision_id FROM content_review_decision WHERE exam_id=$1 AND subject_kind=$2 AND subject_id=$3 AND subject_version=$4 AND subject_sha256=$5 AND category=$6 AND language=$7 ORDER BY revision DESC LIMIT 1',[examId,item.kind,item.subjectId,item.version,item.sha256,item.category,item.language]);
   // Any subsequent decision, including reject/withdraw, belongs to its reviewer.
   if(existing){skipped++;continue;}
   await recordContentReview(client,{eventId:eventId(`${examId}/decision/${item.kind}/${item.subjectId}/${item.version}/${item.sha256}`),subject,category:item.category,language:item.language,authorityId:heads.get(`${item.category}:${item.language}`),expectedDecisionId:null,decision:'approve',packetSha256:item.packetSha256,evidenceRef,evidenceSha256,rationale},options);
   approved++;
  }
  await client.query('COMMIT');begun=false;
  return {approved,skipped,total:approval.subjects.length};
 } catch(error) {if(begun)await client.query('ROLLBACK').catch(()=>{});throw error;}
 finally {client.release();}
}
