// PAYMENT REMINDERS - MODEL (SCRUM-31): which fees need a reminder today, and the fee_reminders table.
//
// A fee gets a reminder when it is unpaid or part-paid, still has money owing, has a due date,
// and the student is ACTIVE (suspended / inactive students are skipped). The stage decides the email:
//   due_soon       due in the next 7 days                      - sent once
//   overdue        the due date has passed                     - sent once, the first day it is late
//   still_overdue  still unpaid 7+ days after the last reminder - repeats every 7 days
// Paid and void fees never match. A fee never gets two reminders on the same day (UNIQUE in fee_reminders).
const db = require('../config/db');
const { GST_RATE } = require('../utils/feeCalculator');

const DUE_SOON_DAYS = 7;   // "due soon" window, and the gap between "still overdue" repeats
const REPEAT_DAYS = 7;

// Fees that need a reminder on `today` ('YYYY-MM-DD', Singapore date), with the stage for each.
async function findDue(today) {
  const { rows } = await db.query(
    `SELECT * FROM (
       SELECT f.*, f.due_on::text AS due_date, (f.total_due - f.paid) AS balance, ($1::date - f.due_on) AS days_overdue,
              CASE
                WHEN f.due_on > $1::date AND f.due_on <= $1::date + $3::int AND NOT f.due_soon_sent THEN 'due_soon'
                WHEN f.due_on < $1::date AND NOT f.overdue_sent THEN 'overdue'
                WHEN f.due_on < $1::date AND f.overdue_sent AND f.last_sent <= $1::date - $4::int THEN 'still_overdue'
              END AS stage
       FROM (
         SELECT fe.id AS fee_id, fe.description AS fee, fe.due_date AS due_on, fe.status AS fee_status,
                s.id AS student_id, u.name AS student, u.email, c.name AS centre,
                ROUND(fe.amount * (1 + $2::numeric / 100), 2) AS total_due,
                COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.fee_id = fe.id AND p.status = 'valid'), 0) AS paid,
                (SELECT MAX(r.sent_on) FROM fee_reminders r WHERE r.fee_id = fe.id) AS last_sent,
                EXISTS (SELECT 1 FROM fee_reminders r WHERE r.fee_id = fe.id AND r.stage = 'due_soon') AS due_soon_sent,
                EXISTS (SELECT 1 FROM fee_reminders r WHERE r.fee_id = fe.id AND r.stage IN ('overdue', 'still_overdue')) AS overdue_sent
         FROM fees fe
         JOIN students s ON s.id = fe.student_id
         JOIN users u ON u.id = s.user_id
         LEFT JOIN centres c ON c.id = s.centre_id
         WHERE fe.status IN ('unpaid', 'partial')
           AND fe.due_date IS NOT NULL
           AND s.membership_status = 'active'
       ) f
       WHERE f.total_due - f.paid > 0
     ) x
     WHERE x.stage IS NOT NULL
       AND (x.last_sent IS NULL OR x.last_sent < $1::date)
     ORDER BY CASE x.stage WHEN 'still_overdue' THEN 1 WHEN 'overdue' THEN 2 ELSE 3 END, x.due_on, x.student`,
    [today, GST_RATE, DUE_SOON_DAYS, REPEAT_DAYS]
  );
  return rows.map(({ due_on, ...r }) => ({ ...r, total_due: Number(r.total_due), paid: Number(r.paid), balance: Number(r.balance) }));
}

// Owing fees of suspended / inactive students: these are skipped (shown on the admin page so it is clear why)
async function countPausedSkipped() {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS n
     FROM fees fe JOIN students s ON s.id = fe.student_id
     WHERE fe.status IN ('unpaid', 'partial') AND fe.due_date IS NOT NULL
       AND s.membership_status <> 'active'`
  );
  return rows[0].n;
}

// Claim (fee, today) before sending. Returns the claim id, or null if this fee already had a reminder today.
async function claim(feeId, stage, today, balance, source) {
  const { rows } = await db.query(
    `INSERT INTO fee_reminders (fee_id, stage, sent_on, balance, source)
     VALUES ($1, $2, $3::date, $4, $5)
     ON CONFLICT (fee_id, sent_on) DO NOTHING
     RETURNING id`,
    [feeId, stage, today, balance, source]
  );
  return rows[0] ? rows[0].id : null;
}

// The email went out: link the claim to its email_log row
async function attachEmail(claimId, emailLogId) {
  await db.query('UPDATE fee_reminders SET email_log_id = $2 WHERE id = $1', [claimId, emailLogId]);
}

// The email failed: give the claim back, so the next run (or Run now) tries again
async function release(claimId) {
  await db.query('DELETE FROM fee_reminders WHERE id = $1', [claimId]);
}

// Latest reminders for the admin page
async function listRecent(limit = 50) {
  const { rows } = await db.query(
    `SELECT r.id, r.stage, r.sent_on::text AS sent_on, r.balance::float AS balance, r.source, r.created_at,
            fe.description AS fee, fe.due_date::text AS due_date, u.name AS student, u.email,
            l.status AS email_status
     FROM fee_reminders r
     JOIN fees fe ON fe.id = r.fee_id
     JOIN students s ON s.id = fe.student_id
     JOIN users u ON u.id = s.user_id
     LEFT JOIN email_log l ON l.id = r.email_log_id
     ORDER BY r.created_at DESC, r.id DESC
     LIMIT $1`,
    [limit]
  );
  return rows;
}

module.exports = { findDue, countPausedSkipped, claim, attachEmail, release, listRecent, DUE_SOON_DAYS, REPEAT_DAYS };