// EMAIL LOG - CONTROLLER: the admin's Email log page (list, preview, settings, test email).
const emailLogModel = require('../models/emailLogModel');
const emailService = require('../services/emailService');

const KINDS = ['receipt', 'grading_application', 'promotion', 'fee_reminder', 'test'];
const STATUSES = ['sent', 'simulated', 'failed'];

// GET /api/emails?kind=&status=&search=
async function listEmails(req, res) {
  const kind = KINDS.includes(req.query.kind) ? req.query.kind : null;
  const status = STATUSES.includes(req.query.status) ? req.query.status : null;
  const search = String(req.query.search || '').trim() || null;
  res.json(await emailLogModel.listLogs({ kind, status, search }));
}

// GET /api/emails/settings  -> how emails are being sent right now (shown at the top of the page)
async function getSettings(req, res) {
  const s = emailService.settings();
  res.json({ mode: s.mode, from: s.from, redirect_to: s.redirectTo });
}

// GET /api/emails/:id  -> one email with its HTML, for the preview
async function getEmail(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid id.' });
  const email = await emailLogModel.getLog(id);
  if (!email) return res.status(404).json({ error: 'Email not found.' });
  res.json(email);
}

// POST /api/emails/test  { to }  -> send a test email to check the settings
async function sendTest(req, res) {
  const to = String(req.body.to || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const result = await emailService.sendTestEmail(to);
  res.status(result.ok ? 200 : 502).json(result);
}

module.exports = { listEmails, getSettings, getEmail, sendTest };