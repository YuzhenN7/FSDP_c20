// PAYMENTS (admin view / payment tracking) - MODEL: the database queries. (Controllers call these; routes never touch the database.)
//
// Sprint 2:  SCRUM-26 record a manual payment,  SCRUM-27 edit or void a payment,
//            SCRUM-28 outstanding payments + transaction history.
//
// How a fee's status follows its payments (see refreshFeeStatus):
//   nothing paid yet                  -> unpaid
//   paid some, balance left           -> partial
//   paid the fee + GST in full        -> paid
// A payment is never deleted. Voiding keeps the row (status 'void') and every change is written to payment_edits.

const db = require('../config/db');
const { GST_RATE, priceBreakdown } = require('../utils/feeCalculator');

// An error the controller turns into a normal message for the admin (400 / 404 / 409)
class PaymentError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Today's date in Singapore, so "overdue" flips at local midnight rather than UTC midnight
const TODAY = `(now() AT TIME ZONE 'Asia/Singapore')::date`;
const todaySg = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);

// Money is compared in whole cents so 59.95 vs 59.949999 never causes a wrong "partial"
const cents = (n) => Math.round(Number(n) * 100);
const dollars = (c) => '$' + (c / 100).toFixed(2);
// What the student really has to pay for a fee: the price + GST (same rule as online payments and the Reports page)
const dueCents = (feeAmount) => cents(priceBreakdown(Number(feeAmount), 0).final);

// ---------- Helpers used inside a transaction (q = the transaction's query function) ----------

// Lock one fee row and read how much has been paid on it so far (void payments do not count)
async function lockFee(q, feeId) {
  const { rows } = await q(
    `SELECT f.id, f.amount, f.status,
            COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.fee_id = f.id AND p.status = 'valid'), 0) AS paid
     FROM fees f WHERE f.id = $1 FOR UPDATE`,
    [feeId]
  );
  return rows[0];
}

// Lock a payment and its fee (fee first, always, so two admins can never deadlock each other)
async function lockPayment(q, id) {
  const first = await q('SELECT fee_id FROM payments WHERE id = $1', [id]);
  if (first.rows.length === 0) throw new PaymentError('Payment not found.', 404);
  const fee = await lockFee(q, first.rows[0].fee_id);
  const { rows } = await q(
    `SELECT p.id, p.fee_id, p.amount, p.method, p.reference, p.status,
            (p.paid_at AT TIME ZONE 'Asia/Singapore')::date::text AS paid_date
     FROM payments p WHERE p.id = $1 FOR UPDATE`,
    [id]
  );
  return { payment: rows[0], fee };
}

// Set the fee to unpaid / partial / paid from what has actually been paid. A voided fee is left alone.
async function refreshFeeStatus(q, feeId) {
  const fee = await lockFee(q, feeId);
  if (!fee) return null;
  if (fee.status === 'void') return 'void';
  const due = dueCents(fee.amount);
  const paid = cents(fee.paid);
  const status = paid <= 0 ? 'unpaid' : paid >= due ? 'paid' : 'partial';
  if (status !== fee.status) await q('UPDATE fees SET status = $2 WHERE id = $1', [feeId, status]);
  return status;
}

async function logEdit(q, paymentId, adminId, action, changes) {
  await q(
    `INSERT INTO payment_edits (payment_id, edited_by, action, changes) VALUES ($1, $2, $3, $4::jsonb)`,
    [paymentId, adminId, action, JSON.stringify(changes)]
  );
}

// ---------- SCRUM-26: record a manual payment ----------
// { feeId, amount, method, reference, paidOn ('YYYY-MM-DD' or null = now), note, proof ({name,type,data} or null), adminId }
async function createManualPayment({ feeId, amount, method, reference, paidOn, note, proof, adminId }) {
  return db.transaction(async (q) => {
    const fee = await lockFee(q, feeId);
    if (!fee) throw new PaymentError('Fee not found.', 404);
    if (fee.status === 'void') throw new PaymentError('This fee was voided, so no payment can be recorded for it.', 409);
    if (fee.status === 'paid') throw new PaymentError('This fee is already paid in full.', 409);

    const balance = dueCents(fee.amount) - cents(fee.paid);
    if (cents(amount) > balance) {
      throw new PaymentError(`The amount is more than the balance still owed (${dollars(balance)}).`, 409);
    }

    const ins = await q(
      `INSERT INTO payments (fee_id, amount, method, reference, paid_at, status, is_manual, recorded_by,
                             note, proof_name, proof_type, proof_data)
       VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now()), 'valid', true, $6, $7, $8, $9, $10)
       RETURNING id`,
      [feeId, amount, method, reference, paidOn, adminId, note,
        proof ? proof.name : null, proof ? proof.type : null, proof ? proof.data : null]
    );
    const id = ins.rows[0].id;
    await logEdit(q, id, adminId, 'create', { amount, method, reference, note, proof_attached: Boolean(proof) });
    const feeStatus = await refreshFeeStatus(q, feeId);
    return { id, fee_status: feeStatus, balance: (balance - cents(amount)) / 100 };
  });
}

// ---------- SCRUM-27: edit a payment (amount, date, channel, reference) ----------
// paidOn: 'YYYY-MM-DD' or null. Only a date that really differs from the current one changes the stored time.
async function updatePayment({ id, amount, method, reference, paidOn, reason, adminId }) {
  return db.transaction(async (q) => {
    const { payment: before, fee } = await lockPayment(q, id);
    if (before.status === 'void') throw new PaymentError('A voided payment cannot be edited.', 409);
    if (fee.status === 'void') throw new PaymentError('The fee for this payment was voided, so the payment cannot be edited.', 409);

    // what was already paid on the OTHER payments of this fee, so the new amount cannot overpay it
    const others = cents(fee.paid) - cents(before.amount);
    const room = dueCents(fee.amount) - others;
    if (cents(amount) !== cents(before.amount) && cents(amount) > room) {
      throw new PaymentError(`The amount is more than the fee allows (${dollars(room)} at most).`, 409);
    }

    const changes = {};
    if (cents(amount) !== cents(before.amount)) changes.amount = { from: Number(before.amount), to: amount };
    if (method !== before.method) changes.method = { from: before.method, to: method };
    if ((reference || null) !== (before.reference || null)) changes.reference = { from: before.reference, to: reference };
    let newPaidAt = null;
    if (paidOn && paidOn !== before.paid_date) {
      changes.date = { from: before.paid_date, to: paidOn };
      newPaidAt = paidOn === todaySg() ? new Date().toISOString() : paidOn;
    }
    if (Object.keys(changes).length === 0) throw new PaymentError('Nothing was changed.', 400);
    if (reason) changes.reason = reason;

    await q(
      `UPDATE payments SET amount = $2, method = $3, reference = $4,
              paid_at = COALESCE($5::timestamptz, paid_at), updated_at = now()
       WHERE id = $1`,
      [id, amount, method, reference, newPaidAt]
    );
    await logEdit(q, id, adminId, 'edit', changes);

    // the fee only needs a new status when the money amount changed
    const feeStatus = changes.amount ? await refreshFeeStatus(q, fee.id) : fee.status;
    return { id, fee_status: feeStatus };
  });
}

// ---------- SCRUM-27: void a payment (kept on record, the fee goes back to unpaid / partial) ----------
async function voidPayment({ id, reason, adminId }) {
  return db.transaction(async (q) => {
    const { payment, fee } = await lockPayment(q, id);
    if (payment.status === 'void') throw new PaymentError('This payment is already void.', 409);

    await q(
      `UPDATE payments SET status = 'void', voided_at = now(), voided_by = $2, void_reason = $3, updated_at = now()
       WHERE id = $1`,
      [id, adminId, reason]
    );
    await logEdit(q, id, adminId, 'void', { reason, amount: Number(payment.amount) });
    const feeStatus = await refreshFeeStatus(q, fee.id);
    return { id, fee_status: feeStatus };
  });
}

// ---------- SCRUM-28: all transactions (payments, void payments and failed online attempts) ----------
// filters: { centreId, status ('paid'|'void'|'failed'), from, to ('YYYY-MM-DD'), month ('YYYY-MM'), search }
async function listTransactions(f = {}) {
  const { rows } = await db.query(
    `SELECT * FROM (
       SELECT 'payment'::text AS kind, p.id, p.paid_at AS at, s.id AS student_id, u.name AS student,
              c.name AS centre, s.centre_id, fe.id AS fee_id, fe.description AS fee,
              p.amount::float AS amount, p.method, p.reference,
              CASE WHEN p.status = 'void' THEN 'void' ELSE 'paid' END AS status,
              p.is_manual, (p.proof_data IS NOT NULL) AS has_proof, p.note, p.void_reason
       FROM payments p
       JOIN fees fe ON fe.id = p.fee_id
       JOIN students s ON s.id = fe.student_id
       JOIN users u ON u.id = s.user_id
       LEFT JOIN centres c ON c.id = s.centre_id
       UNION ALL
       SELECT 'attempt', a.id, a.created_at, s.id, u.name,
              c.name, s.centre_id, fe.id, fe.description,
              a.amount::float, 'online', NULL::text,
              'failed', false, false, a.failure_reason, NULL::text
       FROM payment_attempts a
       JOIN fees fe ON fe.id = a.fee_id
       JOIN students s ON s.id = fe.student_id
       JOIN users u ON u.id = s.user_id
       LEFT JOIN centres c ON c.id = s.centre_id
       WHERE a.status = 'failed'
     ) x
     WHERE ($1::int  IS NULL OR x.centre_id = $1::int)
       AND ($2::text IS NULL OR x.status = $2::text)
       AND ($3::date IS NULL OR x.at >= (($3::date)::timestamp AT TIME ZONE 'Asia/Singapore'))
       AND ($4::date IS NULL OR x.at <  ((($4::date + 1))::timestamp AT TIME ZONE 'Asia/Singapore'))
       AND ($5::text IS NULL OR to_char(x.at AT TIME ZONE 'Asia/Singapore', 'YYYY-MM') = $5::text)
       AND ($6::text IS NULL OR x.student ILIKE '%' || $6 || '%' OR COALESCE(x.reference, '') ILIKE '%' || $6 || '%')
     ORDER BY x.at DESC, x.id DESC
     LIMIT 500`,
    [f.centreId || null, f.status || null, f.from || null, f.to || null, f.month || null, f.search || null]
  );
  return rows;
}

// ---------- SCRUM-28: outstanding fees (unpaid or partly paid), oldest due date first ----------
// filters: { centreId, status ('pending'|'overdue'|'partial'), from, to (on the due date), month ('YYYY-MM' of the due date), search }
async function listOutstanding(f = {}) {
  const { rows } = await db.query(
    `SELECT * FROM (
       SELECT fe.id AS fee_id, s.id AS student_id, u.name AS student, c.name AS centre, s.centre_id,
              fe.description AS fee, fe.due_date, fe.status,
              CASE WHEN fe.status = 'partial' THEN 'partial'
                   WHEN fe.due_date < ${TODAY} THEN 'overdue'
                   ELSE 'pending' END AS display_status,
              ROUND(fe.amount * (1 + $1::numeric / 100), 2)::float AS total_due,
              COALESCE(pp.paid, 0)::float AS paid,
              GREATEST(ROUND(fe.amount * (1 + $1::numeric / 100), 2) - COALESCE(pp.paid, 0), 0)::float AS balance,
              COALESCE(GREATEST(${TODAY} - fe.due_date, 0), 0)::int AS days_overdue
       FROM fees fe
       JOIN students s ON s.id = fe.student_id
       JOIN users u ON u.id = s.user_id
       LEFT JOIN centres c ON c.id = s.centre_id
       LEFT JOIN LATERAL (
         SELECT SUM(p.amount) AS paid FROM payments p WHERE p.fee_id = fe.id AND p.status = 'valid'
       ) pp ON TRUE
       WHERE fe.status IN ('unpaid', 'partial')
     ) x
     WHERE ($2::int  IS NULL OR x.centre_id = $2::int)
       AND ($3::text IS NULL OR x.display_status = $3::text)
       AND ($4::date IS NULL OR x.due_date >= $4::date)
       AND ($5::date IS NULL OR x.due_date <= $5::date)
       AND ($6::text IS NULL OR to_char(x.due_date, 'YYYY-MM') = $6::text)
       AND ($7::text IS NULL OR x.student ILIKE '%' || $7 || '%' OR x.fee ILIKE '%' || $7 || '%')
     ORDER BY x.due_date ASC NULLS LAST, x.fee_id`,
    [GST_RATE, f.centreId || null, f.status || null, f.from || null, f.to || null, f.month || null, f.search || null]
  );
  return rows;
}

// the proof image of one payment (undefined if none was attached)
async function getProof(id) {
  const { rows } = await db.query(
    `SELECT proof_name AS name, proof_type AS type, proof_data AS data
     FROM payments WHERE id = $1 AND proof_data IS NOT NULL`,
    [id]
  );
  return rows[0];
}

// who did what to a payment, newest first
async function getHistory(id) {
  const { rows } = await db.query(
    `SELECT e.id, e.edited_at, e.action, e.changes, u.name AS edited_by
     FROM payment_edits e
     LEFT JOIN users u ON u.id = e.edited_by
     WHERE e.payment_id = $1
     ORDER BY e.edited_at DESC, e.id DESC`,
    [id]
  );
  return rows;
}

// list all payments, newest first
async function listPayments() {
  const { rows } = await db.query(
    `SELECT p.id, u.name AS student, f.description AS fee, p.amount, p.method, p.reference, p.paid_at
     FROM payments p
     JOIN fees f ON f.id = p.fee_id
     JOIN students s ON s.id = f.student_id
     JOIN users u ON u.id = s.user_id
     ORDER BY p.paid_at DESC`
  );
  return rows;
}

// TODO: filters (by centre, date range, student) for payment tracking

module.exports = 
{  
  createManualPayment, 
  updatePayment, 
  voidPayment,
  listTransactions, 
  listOutstanding, 
  getProof,
  getHistory, 
  listPayments,
  PaymentError,
};
