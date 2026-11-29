/** Migration-only completion of durable pilot grant intents after bundled imports. */
export async function fulfilPendingPilotExamCredits(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT DISTINCT owner_id FROM pilot_exam_credit_grant WHERE fulfilled_at IS NULL ORDER BY owner_id');
    let fulfilled = 0;
    for (const { owner_id } of rows) {
      const result = await client.query('SELECT fulfil_pilot_exam_credit_grants($1) AS count', [owner_id]);
      fulfilled += result.rows[0].count;
    }
    await client.query('COMMIT');
    return { fulfilled };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}
