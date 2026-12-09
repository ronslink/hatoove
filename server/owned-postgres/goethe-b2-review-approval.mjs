/**
 * Exact-SHA human review approvals for Goethe-Zertifikat B2 (24 subjects):
 *   - Listening (HV1–HV4 + 8 audio recordings), reading (LV1–LV5), writing tasks (A/B),
 *     rubric (writing.goethe-b2@v1), blueprint v2 and 3 forms — approved 28 Nov 2026.
 *
 * Recorded through the 0035 named-review ledger (`append_review_authority` / `append_content_review`).
 */
import { createHash } from 'node:crypto';
import { recordReviewerAuthority, recordContentReview } from './content-review.mjs';

const EXAM_ID = 'goethe-zertifikat-b2';
const INSTRUCTION = 'Ron (product owner), 28 November 2026: reviewed and approved Goethe-Zertifikat B2 complete written package v2 (LV1-LV5 reading, HV1-HV4 listening and 8 audio recordings, writing tasks A/B, rubric writing.goethe-b2@v1, blueprint v2 and forms).';

export const GOETHE_B2_APPROVAL_META = Object.freeze({
  examId: EXAM_ID,
  reviewerId: 'ron-product-owner',
  reviewerName: 'Ron (product owner)',
  evidenceRef: 'instruction://ron-product-owner/2026-11-28/goethe-b2-complete-approved',
  evidenceSha256: createHash('sha256').update(INSTRUCTION, 'utf8').digest('hex'),
  rationale: INSTRUCTION,
  eventNamespace: 'goethe-b2-complete-approval/2026-11-28',
});

export const GOETHE_B2_APPROVED_SUBJECTS = Object.freeze([
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv1.01.audio@v1', version: '', sha256: '12c0b50b75c9769b17f96de3ebc2d12d210216520d2eb8491f52890a53be7647', category: 'audio', language: 'de' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv1.02.audio@v1', version: '', sha256: 'dcb29885631970f0e68740188dbf7193c1dfbf5f3ec21ba37b84f4620f67ea75', category: 'audio', language: 'de' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv1.03.audio@v1', version: '', sha256: 'bba934814a9bb2a7f552998f0449f032440d5616fb04a43629a17c362e935116', category: 'audio', language: 'de' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv1.04.audio@v1', version: '', sha256: 'ecec4a4b33d53c064b502306206429fb999086828ab15249e8497e255d38f6d1', category: 'audio', language: 'de' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv1.05.audio@v1', version: '', sha256: '9be91abaf3e7f260df65397e070ce9ead2673dc98b801b165bc5f6aeb9ec5b0d', category: 'audio', language: 'de' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv2.01.audio@v1', version: '', sha256: '3573d80b5267854a7802f7eb1e7091e8db9275e415c0c539586d0e212648a741', category: 'audio', language: 'de' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv3.01.audio@v1', version: '', sha256: '745bccb660dedaeccdb3d9f62cdd4ee82a7bbae78ccc766f40ce5ae8c4712234', category: 'audio', language: 'de' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv4.01.audio@v1', version: '', sha256: '3f510f048e3675460f465100a680096ab49789094d5b8845a3bef9250daaa6db', category: 'audio', language: 'de' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.lv1.original01@v1', version: '', sha256: '3dee5ba153fae113a9ff4c44acc7d6f819aec3eb6b56e1d21b66d0ea97461262', category: 'educational', language: '' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.lv2.original01@v1', version: '', sha256: '7f07313af59978e979d819c94e11706fad882b859a515c17174b6fb6a2d6d952', category: 'educational', language: '' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.lv3.original01@v1', version: '', sha256: '44bf6672ad5fb686ab8b7b629708df996fd616ca5ab7c2b28ba69e4e9c121c86', category: 'educational', language: '' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.lv4.original01@v1', version: '', sha256: '0ac26bf8e0cff2585e7dd710488d78888a1430cff1f977b447935435201d8102', category: 'educational', language: '' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.lv5.original01@v1', version: '', sha256: 'c05c8bc0c243d4312e519db2e16c7b8db810c3a1b16c65a6c03a413dea418ee7', category: 'educational', language: '' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv1.original01@v1', version: '', sha256: '560dfd7083d70d2e310e8dcd0dec2783acef53cd30127bed7476a7bbaa576d17', category: 'educational', language: '' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv2.original01@v1', version: '', sha256: '5b2cd0953953d77cbf0c419431bc48dcfd0d592a8f08b99eceb0408670b6316b', category: 'educational', language: '' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv3.original01@v1', version: '', sha256: '017e3d5f43ae5d80d1a3d9b305678b3828784e6dbbc2fd0eaf592f6b4e4eb166', category: 'educational', language: '' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.hv4.original01@v1', version: '', sha256: '24c518b282b1f5754d0983b36754a39ae40a95b2315a15e9e0845d6db466b5cb', category: 'educational', language: '' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.writing.original01.a@v1', version: '', sha256: 'efc83649736401a290a78a9a25928e2887d261f04426dfd91034744699d71626', category: 'educational', language: '' }),
  Object.freeze({ kind: 'content', id: 'goethe-zertifikat-b2.writing.original01.b@v1', version: '', sha256: 'b0eadec93f7098755111d5575bfbd2f547143420e1f4ab81c41a8a9d319a8f0f', category: 'educational', language: '' }),
  Object.freeze({ kind: 'content', id: 'writing.goethe-b2@v1', version: '', sha256: '481a5a7e45622634e4fc0f84fcbce287f7e6640ee2ec7406cd523e35e2f480de', category: 'educational', language: '' }),
  Object.freeze({ kind: 'blueprint', id: 'goethe-zertifikat-b2', version: 'v2', sha256: 'e0c6a57b13a15ecaa199666f8d51e03a260e08cd69b1ff67fa698496ded3ba33', category: 'exam_format', language: '' }),
  Object.freeze({ kind: 'form', id: 'goethe-zertifikat-b2.complete.original01', version: 'v1', sha256: '5f77b088a19318555f249e731113ad22d652784a89df890041164b3d0d41f833', category: 'exam_format', language: '' }),
  Object.freeze({ kind: 'form', id: 'goethe-zertifikat-b2.listening.practice', version: 'v1', sha256: '9ad90d2642c75939fc3d7b8842882f8060a0e9853e478f171e1634a145e5d19c', category: 'exam_format', language: '' }),
  Object.freeze({ kind: 'form', id: 'goethe-zertifikat-b2.listening.mock', version: 'v1', sha256: 'c388daed8e7e45afb60caeb884609b61897369ee361f5f5c9ad80b034ffc4a83', category: 'exam_format', language: '' }),
]);

export function deterministicGoetheB2EventUuid(key, namespace = GOETHE_B2_APPROVAL_META.eventNamespace) {
  const hex = createHash('sha256').update(`${namespace}/${key}`, 'utf8').digest('hex').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

async function storedSubjectSha(client, item) {
  if (item.kind === 'content') {
    const row = (await client.query(
      `SELECT content_sha256 AS sha256 FROM content_version WHERE content_version_id = $1 AND exam_id = $2`,
      [item.id, EXAM_ID]
    )).rows[0];
    return row?.sha256 ?? null;
  }
  if (item.kind === 'blueprint') {
    const row = (await client.query(
      `SELECT sha256 FROM exam_blueprint WHERE exam_id = $1 AND version = $2`,
      [EXAM_ID, item.version]
    )).rows[0];
    return row?.sha256 ?? null;
  }
  if (item.kind === 'form') {
    const row = (await client.query(
      `SELECT sha256 FROM exam_form WHERE exam_id = $1 AND form_id = $2 AND version = $3`,
      [EXAM_ID, item.id, item.version]
    )).rows[0];
    return row?.sha256 ?? null;
  }
  return null;
}

export async function applyGoetheB2ApprovedReviews(pool, options = {}) {
  const client = await pool.connect();
  let begun = false;
  let approved = 0;
  let skipped = 0;
  const meta = GOETHE_B2_APPROVAL_META;
  try {
    await client.query('BEGIN');
    begun = true;
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 7354))', [EXAM_ID]);

    const authorities = new Map();
    for (const scope of [
      { category: 'educational', language: '' },
      { category: 'audio', language: 'de' },
      { category: 'exam_format', language: '' },
    ]) {
      const head = (await client.query(
        `SELECT authority_id, action FROM content_review_authority
          WHERE reviewer_id = $1 AND exam_id = $2 AND category = $3 AND language = $4
          ORDER BY revision DESC LIMIT 1`,
        [meta.reviewerId, EXAM_ID, scope.category, scope.language]
      )).rows[0];
      if (head?.action === 'grant') {
        authorities.set(`${scope.category}:${scope.language}`, head.authority_id);
      } else {
        const receipt = await recordReviewerAuthority(client, {
          eventId: deterministicGoetheB2EventUuid(`authority/${scope.category}/${scope.language}`, meta.eventNamespace),
          reviewerId: meta.reviewerId,
          reviewerName: meta.reviewerName,
          examId: EXAM_ID,
          category: scope.category,
          language: scope.language,
          action: 'grant',
          expectedAuthorityId: head?.authority_id ?? null,
          evidenceRef: meta.evidenceRef,
          evidenceSha256: meta.evidenceSha256,
          rationale: meta.rationale,
        });
        authorities.set(`${scope.category}:${scope.language}`, receipt.authorityId);
      }
    }

    for (const item of GOETHE_B2_APPROVED_SUBJECTS) {
      const actualSha = await storedSubjectSha(client, item);
      if (!actualSha || actualSha !== item.sha256) {
        skipped += 1;
        continue;
      }
      const existing = (await client.query(
        `SELECT decision_id FROM content_review_decision
          WHERE exam_id = $1 AND subject_kind = $2 AND subject_id = $3 AND subject_version = $4
            AND subject_sha256 = $5 AND category = $6 AND language = $7
          ORDER BY revision DESC LIMIT 1`,
        [EXAM_ID, item.kind, item.id, item.version, item.sha256, item.category, item.language]
      )).rows[0];
      if (existing) {
        skipped += 1;
        continue;
      }
      const authorityId = authorities.get(`${item.category}:${item.language}`);
      await recordContentReview(client, {
        eventId: deterministicGoetheB2EventUuid(`decision/${item.kind}/${item.id}/${item.version}/${item.sha256}`, meta.eventNamespace),
        subject: { kind: item.kind, examId: EXAM_ID, subjectId: item.id, version: item.version, sha256: item.sha256 },
        category: item.category,
        language: item.language,
        authorityId,
        expectedDecisionId: null,
        decision: 'approve',
        packetSha256: null,
        evidenceRef: meta.evidenceRef,
        evidenceSha256: meta.evidenceSha256,
        rationale: meta.rationale,
      }, options);
      approved += 1;
    }

    await client.query('COMMIT');
    return { approved, skipped, total: GOETHE_B2_APPROVED_SUBJECTS.length };
  } catch (error) {
    if (begun) await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
