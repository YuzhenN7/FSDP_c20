// SCRUM-9: retry audit record, separate from the shared emailLogModel.js.
// The original failed email remains in email_log for history.
const db = require('../config/db');

async function claimRetry(originalEmailId) {
  // A partial UNIQUE index prevents simultaneous admin requests from
  // claiming the same email. A past failed retry can be retried again.
  const { rows } = await db.query(
    `INSERT INTO email_retry_attempts (original_email_id, status)
     SELECT l.id, 'pending' FROM email_log l
     WHERE l.id = $1 AND l.status = 'failed'
       AND NOT EXISTS (
         SELECT 1 FROM email_retry_attempts a
         WHERE a.original_email_id = l.id
           AND a.status IN ('pending', 'sent', 'simulated')
       )
     RETURNING id`, [originalEmailId]
  );
  return rows[0] ? rows[0].id : null;
}

async function completeRetry(attemptId, result) {
  const { rows } = await db.query(
    `UPDATE email_retry_attempts
        SET status = $2, retry_email_log_id = $3,
            error = $4, completed_at = NOW()
      WHERE id = $1 AND status = 'pending'
      RETURNING id`,
    [attemptId, result.status, result.logId || null, result.error || null]
  );
  if (!rows.length) throw new Error('Retry attempt could not be updated.');
}

async function listLatestStatuses(ids) {
  if (!ids.length) return {};
  const { rows } = await db.query(
    `SELECT DISTINCT ON (original_email_id)
            original_email_id, status
       FROM email_retry_attempts
      WHERE original_email_id = ANY($1::integer[])
      ORDER BY original_email_id, attempted_at DESC, id DESC`, [ids]
  );
  return Object.fromEntries(rows.map(r => [String(r.original_email_id), r.status]));
}

module.exports = { claimRetry, completeRetry, listLatestStatuses };
