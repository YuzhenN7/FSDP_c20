// STUDENT PORTAL - MODEL: queries about ONE student (the logged-in one).
const db = require('../config/db');
const crypto = require('crypto'); // gives each payment attempt its own hard-to-guess session id
const { GST_RATE, priceBreakdown } = require('../utils/feeCalculator'); 

async function findStudentByUserId(userId) {
  const { rows } = await db.query('SELECT id FROM students WHERE user_id = $1', [userId]);
  return rows[0];
}

// MY BELT (SCRUM-22) ---------------------------------------------------------
// The student's current belt, the date they got it, and the next belt on their ladder.
// belt is null for a student with no belt at all (shown as "No belt yet").
async function getCurrentBelt(studentId) {
  const { rows } = await db.query(
    `SELECT b.id, b.name, b.track, b.sort_order,
            nb.name AS next_belt, nb.grading_fee AS next_grading_fee,
            COALESCE(
              (SELECT p.changed_at::date FROM promotion_log p
                WHERE p.student_id = s.id AND p.to_belt_id = s.belt_id
                ORDER BY p.changed_at DESC LIMIT 1),
              (SELECT g.graded_on FROM gradings g
                WHERE g.student_id = s.id AND g.belt_id = s.belt_id AND g.result = 'pass'
                ORDER BY g.graded_on DESC LIMIT 1),
              s.joined_on
            )::text AS since
     FROM students s
     LEFT JOIN belt_levels b  ON b.id = s.belt_id
     LEFT JOIN belt_levels nb ON nb.track = b.track AND nb.sort_order = b.sort_order + 1
     WHERE s.id = $1`,
    [studentId]
  );
  return rows[0];
}

// Every grading this student took, newest first.
//   belt         = the belt they graded FOR
//   from_belt / to_belt = the promotion it gave (only for a pass); null for a fail
//   corrected    = the admin changed this result after it was first saved
async function getGradingHistory(studentId) {
  const { rows } = await db.query(
    `SELECT g.id, b.name AS belt, g.result, g.graded_on, g.notes, g.certificate_no,
            CASE gs.type WHEN 'mass_adult' THEN 'Mass grading (adults)'
                         WHEN 'mass_children' THEN 'Mass grading (children)'
                         WHEN 'private' THEN 'Private grading' END AS session_name,
            c.name AS dojo,
            CASE WHEN g.result = 'pass' THEN pl.from_belt END AS from_belt,
            CASE WHEN g.result = 'pass' THEN COALESCE(pl.to_belt, b.name) END AS to_belt,
            EXISTS (SELECT 1 FROM grading_edits ge WHERE ge.grading_id = g.id) AS corrected
     FROM gradings g
     JOIN belt_levels b ON b.id = g.belt_id
     LEFT JOIN grading_sessions gs ON gs.id = g.session_id
     LEFT JOIN centres c ON c.id = gs.centre_id
     LEFT JOIN LATERAL (
       SELECT fb.name AS from_belt, tb.name AS to_belt
       FROM promotion_log p
       LEFT JOIN belt_levels fb ON fb.id = p.from_belt_id
       JOIN belt_levels tb ON tb.id = p.to_belt_id
       WHERE p.grading_id = g.id AND p.to_belt_id = g.belt_id
       ORDER BY p.changed_at DESC, p.id DESC
       LIMIT 1
     ) pl ON TRUE
     WHERE g.student_id = $1
     ORDER BY g.graded_on DESC, g.id DESC`,
    [studentId]
  );
  return rows;
}

async function listFees(studentId) {
  const { rows } = await db.query(
    `SELECT id, description, amount, due_date, status
     FROM fees WHERE student_id = $1
     ORDER BY (status = 'unpaid') DESC, due_date DESC NULLS LAST, id DESC`,
    [studentId]
  );
  // Deleted return row;
  // total = what the student actually pays (fee + GST)
  return rows.map((r) => {
    const total = priceBreakdown(Number(r.amount), 0).final;
    const open = r.status === 'unpaid' || r.status === 'partial';
    const balance = open ? Math.max(Math.round((total - r.paid) * 100) / 100, 0) : 0;
    return { ...r, total, balance };
  });
}

async function listPayments(studentId) {
  const { rows } = await db.query(
    `SELECT p.id, f.description AS fee, p.amount, p.method, p.reference, p.paid_at, CASE WHEN p.status = 'void' THEN 'void' ELSE 'paid' END AS status
     FROM payments p JOIN fees f ON f.id = p.fee_id
     WHERE f.student_id = $1
     UNION ALL
     SELECT a.id, f.description, a.amount, 'online', a.session_id, a.created_at, 'failed'
     FROM payment_attempts a JOIN fees f ON f.id = a.fee_id
     WHERE f.student_id = $1 AND a.status = 'failed'
     ORDER BY paid_at DESC`,
    [studentId]
  );
 return rows;
}
/*
Added: 
UNION ALL
     SELECT a.id, f.description, a.amount, 'online', a.session_id, a.created_at, 'failed'
     FROM payment_attempts a JOIN fees f ON f.id = a.fee_id
     WHERE f.student_id = $1 AND a.status = 'failed'
*/

async function getPayment(studentId, paymentId) {
  const { rows } = await db.query(
    `SELECT p.id, f.description AS fee, p.amount, p.method, p.reference, p.paid_at, f.status,
            CASE WHEN p.is_manual THEN ROUND(p.amount / (1 + $3::numeric / 100), 2) ELSE f.amount END AS subtotal,
            CASE WHEN p.is_manual THEN p.amount - ROUND(p.amount / (1 + $3::numeric / 100), 2) ELSE (p.amount - f.amount) END AS gst,
            f.due_date, u.name AS student_name, u.email AS student_email, c.name AS centre
     FROM payments p
     JOIN fees f ON f.id = p.fee_id
     JOIN students s ON s.id = f.student_id
     JOIN users u ON u.id = s.user_id
     LEFT JOIN centres c ON c.id = s.centre_id
     WHERE p.id = $1 AND f.student_id = $2 AND p.status = 'valid'`,
    [paymentId, studentId, GST_RATE]
  );
  return rows[0];
}

// TODO (online payments): payFee(studentId, feeId)
//   1. check the fee belongs to this student and is still 'unpaid'
//   2. insert a row into payments (method 'online', make up a reference)
//   3. set the fee's status to 'paid'
//   4. return the new payment

// Pay now: make a pending attempt for one unpaid fee that belongs to this student (according to design in figma)
async function createAttempt(studentId, feeId) {
  const { rows } = await db.query(
    `SELECT f.id, f.amount, f.status,
            COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.fee_id = f.id AND p.status = 'valid'), 0)::float AS paid
     FROM fees f WHERE f.id = $1 AND f.student_id = $2`,
    [feeId, studentId]
  );
  const fee = rows[0];
  if (!fee) return { code: 404, error: 'Fee not found.' };
  if (fee.status !== 'unpaid' && fee.status !== 'partial') return { code: 400, error: 'This fee is already paid.' };
  // what is left to pay: fee + GST, minus anything already received
  const total = Math.round((priceBreakdown(Number(fee.amount), 0).final - fee.paid) * 100) / 100;
  if (total <= 0) return { code: 400, error: 'This fee is already paid.' };
  const sessionId = crypto.randomBytes(16).toString('hex');
  await db.query(
    `INSERT INTO payment_attempts (fee_id, session_id, amount, status)
     VALUES ($1, $2, $3, 'pending')`,
    [fee.id, sessionId, total]
  );
  return { sessionId };
}

// The attempt, only if it belongs to this student
async function getAttempt(studentId, sessionId) {
  const { rows } = await db.query(
    `SELECT a.session_id, a.fee_id, a.amount, a.status, a.failure_reason, f.description AS fee,
           ROUND(a.amount / (1 + $3::numeric / 100), 2) AS subtotal,
           (a.amount - ROUND(a.amount / (1 + $3::numeric / 100), 2)) AS gst,
           u.name AS student_name, u.email AS student_email
     FROM payment_attempts a
     JOIN fees f ON f.id = a.fee_id
     JOIN students s ON s.id = f.student_id
     JOIN users u ON u.id = s.user_id
     WHERE a.session_id = $1 AND f.student_id = $2`,
    [sessionId, studentId, GST_RATE]
  );
  return rows[0];
}

// The "webhook" handler: apply the gateway's result. Safe to call twice.
async function settleAttempt(studentId, sessionId, outcome, reason) {
  const reference = 'SIM-' + sessionId.slice(0, 10).toUpperCase();
  if (outcome === 'success') {
    // one statement, so the three changes happen together or not at all
    await db.query(
      `WITH a AS (
         UPDATE payment_attempts SET status = 'paid'
         WHERE session_id = $1 AND status = 'pending'
           AND fee_id IN (SELECT id FROM fees WHERE student_id = $2 AND status IN ('unpaid', 'partial'))
         RETURNING fee_id, amount
       ), p AS (
         INSERT INTO payments (fee_id, amount, method, reference, paid_at)
         SELECT fee_id, amount, 'online', $3, NOW() FROM a
         RETURNING id
       )
       UPDATE fees SET status = 'paid' WHERE id IN (SELECT fee_id FROM a)`,
      [sessionId, studentId, reference]
    );
  } else {
    await db.query(
      `UPDATE payment_attempts SET status = 'failed', failure_reason = $3
       WHERE session_id = $1 AND status = 'pending'
         AND fee_id IN (SELECT id FROM fees WHERE student_id = $2)`,
      [sessionId, studentId, reason || 'Payment declined']
    );
  }
  const attempt = await getAttempt(studentId, sessionId);
  const { rows } = await db.query('SELECT id FROM payments WHERE reference = $1', [reference]);
  return { attempt, paymentId: rows[0] ? rows[0].id : null };
}

module.exports = {
  findStudentByUserId, 
  getCurrentBelt, 
  getGradingHistory, 
  listFees, 
  listPayments, 
  getPayment,
  createAttempt, 
  getAttempt, 
  settleAttempt,
};