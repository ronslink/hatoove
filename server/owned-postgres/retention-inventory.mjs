/** Restricted learner-role metadata projection. Caller supplies its already-authorized owner identity. */
import {MAX_INVENTORY_ROWS, validateInventoryScope, validateInventorySnapshot} from '../retention-inventory.mjs';

export async function readRetentionInventorySnapshot(pool, scope) {
  const selected = validateInventoryScope(scope);
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SELECT set_config('hatoove.owner_id',$1,true)", [selected.ownerId]);
    const result = await client.query(`
      WITH scoped_attempts AS (
        SELECT id, owner_id, exam_id, created_at, deleted_at, parent_submission_id
        FROM attempts WHERE owner_id=$1 AND exam_id=ANY($2::text[])
      ), inventory AS (
        SELECT a.id, a.id AS attempt_id, a.owner_id, a.exam_id, 'draft'::text AS kind,
          a.created_at, a.deleted_at, a.parent_submission_id FROM scoped_attempts a JOIN drafts d ON d.attempt_id=a.id
        UNION ALL
        SELECT s.id, a.id, a.owner_id, a.exam_id, 'submission'::text, s.created_at, a.deleted_at, a.parent_submission_id
        FROM scoped_attempts a JOIN submissions s ON s.attempt_id=a.id AND s.owner_id=a.owner_id
      )
      SELECT r.id, r.owner_id AS "ownerId", r.exam_id AS "examId", r.kind, r.created_at AS "createdAt",
        r.deleted_at IS NOT NULL AS tombstoned,
        jsonb_build_object(
          'submissions', (SELECT count(*) FROM submissions s WHERE s.attempt_id=r.attempt_id AND s.owner_id=r.owner_id),
          'queuedJobs', j.queued, 'runningJobs', j.running, 'succeededJobs', j.succeeded,
          'failedJobs', j.failed, 'cancelledJobs', j.cancelled,
          'directRevisionChildren', (SELECT count(*) FROM attempts child JOIN submissions parent
             ON parent.id=child.parent_submission_id AND parent.owner_id=child.owner_id
             WHERE child.owner_id=r.owner_id AND child.exam_id=r.exam_id AND parent.attempt_id=r.attempt_id
               AND (r.kind='draft' OR parent.id=r.id)),
          'mockBindings', (SELECT count(*) FROM mock_writing w JOIN mock_run m ON m.id=w.run_id AND m.owner_id=w.owner_id
             WHERE w.attempt_id=r.attempt_id AND w.owner_id=r.owner_id AND m.exam_id=r.exam_id),
          'parentSubmissions', CASE WHEN r.parent_submission_id IS NULL THEN 0 ELSE 1 END
        ) AS dependencies
      FROM inventory r
      CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE job.status='queued') AS queued, count(*) FILTER (WHERE job.status='running') AS running,
          count(*) FILTER (WHERE job.status='succeeded') AS succeeded, count(*) FILTER (WHERE job.status='failed') AS failed,
          count(*) FILTER (WHERE job.status='cancelled') AS cancelled
        FROM jobs job JOIN submissions s ON s.id=job.submission_id AND s.owner_id=job.owner_id
        WHERE s.attempt_id=r.attempt_id AND s.owner_id=r.owner_id AND job.exam_id=r.exam_id
          AND (r.kind='draft' OR s.id=r.id)
      ) j
      ORDER BY r.exam_id, r.kind, r.id LIMIT $3`, [selected.ownerId, selected.examIds, MAX_INVENTORY_ROWS + 1]);
    const rows = result.rows.map(row => ({...row, createdAt: row.createdAt?.toISOString() ?? null}));
    const snapshot = validateInventorySnapshot({schemaVersion: 1, scope: selected, rows});
    await client.query('COMMIT');
    return snapshot;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}
