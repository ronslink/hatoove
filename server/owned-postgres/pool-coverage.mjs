/** Consistent, read-only projection using the same admission boundaries as learner part listing. */
import {contentPolicy, servableReview} from '../content-policy.mjs';
import {createExamCatalogue} from '../preparation-contract.mjs';
import {blueprintMetadata} from '../exam-parts.mjs';
import {MAX_COVERAGE_SETS, validateCoverageTargets, validateCoverageSnapshot} from '../pool-coverage.mjs';
import {servablePartSetSql} from './adapter.mjs';
import {readCurrentReleaseEligibility} from './release-eligibility.mjs';

export async function readPoolCoverageSnapshot(pool, targets, {catalogue = createExamCatalogue()} = {}) {
  const requested = validateCoverageTargets(targets);
  const runtimePolicy = contentPolicy();
  const policy = {mode: runtimePolicy.mode, review: servableReview('approved', runtimePolicy), rights: [...runtimePolicy.rights]};
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const exams = [], families = new Map();
    for (const examId of [...new Set(requested.map(row => row.examId))].sort()) {
      const eligibility = await readCurrentReleaseEligibility(client, examId, {catalogue});
      let status = eligibility.eligible ? 'eligible' : ['exam_unavailable', 'invalid_policy'].includes(eligibility.reason)
        ? eligibility.reason : 'release_unavailable';
      const availableFamilies = new Set();
      if (eligibility.eligible) {
        const row = (await client.query(`SELECT b.payload FROM exam_release_head h
          JOIN exam_release r ON r.exam_id=h.exam_id AND r.version=h.release_version
          JOIN exam_blueprint b ON b.exam_id=r.exam_id AND b.version=r.blueprint_version
          WHERE h.exam_id=$1`, [examId])).rows[0];
        if (!row?.payload) status = 'release_unavailable';
        else {
          try {
            if (row.payload.exam?.id !== examId) throw new TypeError();
            for (const part of blueprintMetadata(row.payload).parts) {
              // Keep the current practiceSetForPart route's family syntax, even for an inconsistent imported blueprint.
              if (/^[A-Za-z]{2}\d?$/.test(part.family)) availableFamilies.add(part.family);
            }
          } catch { throw new TypeError('pool_coverage_unavailable'); }
        }
      }
      families.set(examId, availableFamilies);
      exams.push({examId, status, releaseVersion: eligibility.releaseVersion});
    }
    const result = await client.query(`
      WITH targets AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS t("examId" text, family text, version text))
      SELECT s.exam_id AS "examId", s.family, s.version, s.set_id AS "setId", s.item_count AS "itemCount",
        (${servablePartSetSql('$2', '$3')}) IS TRUE AS servable,
        CASE WHEN s.payload->>'practice_kind' = 'grammar-drill' THEN 'grammar-drill' ELSE 'exam-format' END AS kind
      FROM objective_set s
      JOIN targets t ON t."examId" = s.exam_id AND t.family = s.family AND t.version = s.version
      JOIN reviewed_content_version c ON c.content_version_id = s.content_version_id
      LEFT JOIN content_rights cr ON cr.content_version_id = s.content_version_id
      ORDER BY s.exam_id, s.set_id, s.version LIMIT $4`,
    [JSON.stringify(requested), policy.review, policy.rights, MAX_COVERAGE_SETS + 1]);
    const sets = result.rows.map(row => ({...row, servable: row.servable && families.get(row.examId).has(row.family)}));
    const snapshot = validateCoverageSnapshot({schemaVersion: 1, policy, exams, sets});
    await client.query('COMMIT');
    return snapshot;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}
