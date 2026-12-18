// PAYMENT REMINDERS - CONTROLLER (SCRUM-31): admin preview / run now / recent, and the daily cron URL.
const crypto = require('crypto');
const reminderService = require('../services/reminderService');
const reminderModel = require('../models/reminderModel');

// GET /api/reminders/preview  -> who would get a reminder if it ran now (sends nothing)
async function preview(req, res) {
  res.json(await reminderService.previewReminders());
}

// POST /api/reminders/run  -> admin's "Send reminders now" button
async function runNow(req, res) {
  const summary = await reminderService.runReminders('manual');
  if (summary.busy) return res.status(409).json({ error: 'Reminders are already being sent. Try again in a minute.' });
  res.json(summary);
}

// GET /api/reminders/recent  -> latest reminders sent
async function recent(req, res) {
  res.json(await reminderModel.listRecent(50));
}

// POST /api/reminders/cron   (header  X-Cron-Secret: <REMINDER_CRON_SECRET>)
// Called once a day by GitHub Actions. No login; protected by the secret instead.
async function cron(req, res) {
  const secret = process.env.REMINDER_CRON_SECRET || '';
  if (!secret) return res.status(503).json({ error: 'REMINDER_CRON_SECRET is not set on the server.' });
  const given = String(req.get('X-Cron-Secret') || '');
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Wrong cron secret.' });

  const summary = await reminderService.runReminders('daily');
  if (summary.busy) return res.status(409).json({ error: 'A reminder run is already in progress.' });
  // keep the cron log short: counts only, no student names
  res.json({ date: summary.date, sent: summary.sent, failed: summary.failed, already: summary.already });
}

module.exports = { preview, runNow, recent, cron };