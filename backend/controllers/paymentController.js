// PAYMENTS (admin view / payment tracking) - CONTROLLER: reads the request, calls the model, sends the answer.

const bcrypt = require('bcryptjs');
const paymentModel = require('../models/paymentModel');
const feeModel = require('../models/feeModel');

const { PaymentError } = paymentModel;

// channels an admin can choose when recording a payment received outside the system
const MANUAL_CHANNELS = ['whatsapp', 'email', 'cash', 'bank_transfer', 'paynow'];
// when editing, older rows may also be 'card' or 'online', so those stay selectable
const EDIT_CHANNELS = [...MANUAL_CHANNELS, 'card', 'online'];
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_PROOF_BYTES = 2 * 1024 * 1024;   // 2 MB. app.js must allow a JSON body of about 3 MB (see README note)

// ---------- Small checks ----------
const text = (value, max = 200) => String(value == null ? '' : value).trim().slice(0, max);
const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const isMonth = (value) => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);   // Singapore date

function parseId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}
// money above 0 with at most 2 decimals, or null
function parseAmount(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n < 100000 ? Math.round(n * 100) / 100 : null;
}

// Proof image: { name, type, data (base64 text, no "data:" prefix) }. Returns { proof } or { error }.
function parseProof(p) {
  if (p === undefined || p === null) return { proof: null };
  if (typeof p !== 'object') return { error: 'The proof file could not be read.' };
  const type = text(p.type, 40).toLowerCase();
  const name = text(p.name, 120) || 'proof';
  const data = typeof p.data === 'string' ? p.data : '';
  if (!IMAGE_TYPES.includes(type)) return { error: 'The proof must be a PNG, JPG or WebP image.' };
  if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return { error: 'The proof image could not be read.' };
  if (Math.floor((data.length * 3) / 4) > MAX_PROOF_BYTES) return { error: 'The proof image must be 2 MB or smaller.' };

  // the first bytes of a real image: PNG, JPEG or WebP
  const head = Buffer.from(data.slice(0, 24), 'base64');
  const isPng = head.length >= 4 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isJpg = head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isWebp = head.length >= 12 && head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP';
  if (!isPng && !isJpg && !isWebp) return { error: 'That file is not a real PNG, JPG or WebP image.' };
  return { proof: { name, type, data } };
}

// Turns any error into a normal answer: our own PaymentError -> its message, anything else -> the app's error handler
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof PaymentError) return res.status(err.status).json({ error: err.message });
    next(err);
  }
};

// ---------- GET /api/payments ----------   (old simple list)
const listPayments = handle(async (req, res) => {
  res.json(await paymentModel.listPayments());
});

// ---------- GET /api/payments/outstanding?centre_id=&status=&from=&to=&month=&search= ----------
const listOutstanding = handle(async (req, res) => {
  const status = text(req.query.status, 20).toLowerCase();
  if (status && !['pending', 'overdue', 'partial'].includes(status)) {
    return res.status(400).json({ error: 'Unknown status filter.' });
  }
  const rows = await paymentModel.listOutstanding({
    centreId: parseId(req.query.centre_id),
    status: status || null,
    from: isDate(req.query.from) ? req.query.from : null,
    to: isDate(req.query.to) ? req.query.to : null,
    month: isMonth(req.query.month) ? req.query.month : null,
    search: text(req.query.search, 80) || null,
  });
  const cents = (n) => Math.round(Number(n) * 100);
  res.json({
    rows,
    total_balance: rows.reduce((s, r) => s + cents(r.balance), 0) / 100,
    overdue_count: rows.filter((r) => r.days_overdue > 0).length,
  });
});

// ---------- GET /api/payments/transactions?centre_id=&status=&from=&to=&month=&search= ----------
const listTransactions = handle(async (req, res) => {
  const status = text(req.query.status, 20).toLowerCase();
  if (status && !['paid', 'void', 'failed'].includes(status)) {
    return res.status(400).json({ error: 'Unknown status filter.' });
  }
  const rows = await paymentModel.listTransactions({
    centreId: parseId(req.query.centre_id),
    status: status || null,
    from: isDate(req.query.from) ? req.query.from : null,
    to: isDate(req.query.to) ? req.query.to : null,
    month: isMonth(req.query.month) ? req.query.month : null,
    search: text(req.query.search, 80) || null,
  });
  const cents = (n) => Math.round(Number(n) * 100);
  res.json({
    rows,
    total_received: rows.filter((r) => r.status === 'paid').reduce((s, r) => s + cents(r.amount), 0) / 100,
  });
});

// ---------- POST /api/payments/manual ----------
// { fee_id, amount, method, paid_on, reference, note, proof: { name, type, data } }
const recordManual = handle(async (req, res) => {
  const feeId = parseId(req.body.fee_id);
  const amount = parseAmount(req.body.amount);
  const method = text(req.body.method, 20).toLowerCase();
  const reference = text(req.body.reference, 60) || null;
  const note = text(req.body.note, 200) || null;
  const paidOn = req.body.paid_on ? String(req.body.paid_on) : null;

  if (!feeId) return res.status(400).json({ error: 'Choose a fee.' });
  if (amount === null) return res.status(400).json({ error: 'Enter an amount above 0.' });
  if (!MANUAL_CHANNELS.includes(method)) return res.status(400).json({ error: 'Choose a channel: WhatsApp, email, cash, bank transfer or PayNow.' });
  if (paidOn !== null && (!isDate(paidOn) || paidOn > today())) {
    return res.status(400).json({ error: 'Enter a valid date received (not in the future).' });
  }
  const parsed = parseProof(req.body.proof);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  if (!reference && !parsed.proof) {
    return res.status(400).json({ error: 'Add a reference number or upload a screenshot or receipt as proof.' });
  }

  const result = await paymentModel.createManualPayment({
    feeId,
    amount,
    method,
    reference,
    // a date on its own means "that day"; today is stored with the actual time
    paidOn: paidOn === null || paidOn === today() ? null : paidOn,
    note,
    proof: parsed.proof,
    adminId: req.user.id,
  });
  res.status(201).json(result);
});

// ---------- PUT /api/payments/:id ----------
// { amount, method, paid_on, reference, reason }
const editPayment = handle(async (req, res) => {
  const id = parseId(req.params.id);
  const amount = parseAmount(req.body.amount);
  const method = text(req.body.method, 20).toLowerCase();
  const reference = text(req.body.reference, 60) || null;
  const reason = text(req.body.reason, 200) || null;
  const paidOn = req.body.paid_on ? String(req.body.paid_on) : null;

  if (!id) return res.status(400).json({ error: 'Invalid payment id.' });
  if (amount === null) return res.status(400).json({ error: 'Enter an amount above 0.' });
  if (!EDIT_CHANNELS.includes(method)) return res.status(400).json({ error: 'Choose a valid channel.' });
  if (paidOn !== null && (!isDate(paidOn) || paidOn > today())) {
    return res.status(400).json({ error: 'Enter a valid date (not in the future).' });
  }
  res.json(await paymentModel.updatePayment({ id, amount, method, reference, paidOn, reason, adminId: req.user.id }));
});

// ---------- POST /api/payments/:id/void ----------
// { reason, password }   Same "signature" rule as voiding a fee: the admin re-enters their own password.
const voidPayment = handle(async (req, res) => {
  const id = parseId(req.params.id);
  const reason = text(req.body.reason, 200);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!id) return res.status(400).json({ error: 'Invalid payment id.' });
  if (!reason) return res.status(400).json({ error: 'A reason is required to void a payment.' });
  if (!password) return res.status(400).json({ error: 'Re-enter your password to sign.' });

  const hash = await feeModel.getPasswordHash(req.user.id);
  if (!hash || !(await bcrypt.compare(password, hash))) {
    // 403, not 401: a 401 would make the page think the login has expired
    return res.status(403).json({ error: 'Password is incorrect. The payment was not voided.' });
  }
  res.json(await paymentModel.voidPayment({ id, reason, adminId: req.user.id }));
});

// ---------- GET /api/payments/:id/proof ----------
const getProof = handle(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid payment id.' });
  const proof = await paymentModel.getProof(id);
  if (!proof) return res.status(404).json({ error: 'No proof was uploaded for this payment.' });
  res.json(proof);
});

// ---------- GET /api/payments/:id/history ----------
const getHistory = handle(async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid payment id.' });
  res.json(await paymentModel.getHistory(id));
});

module.exports = {
  listPayments, listOutstanding, listTransactions,
  recordManual, editPayment, voidPayment, getProof, getHistory,
};
