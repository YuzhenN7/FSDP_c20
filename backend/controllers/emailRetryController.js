// SCRUM-9: admin-only endpoints used by the existing Email log page.
const model = require('../models/emailRetryModel');
const retryService = require('../services/emailRetryService');

async function listStatuses(req, res, next) {
  try {
    const raw = String(req.query.ids || '');
    if (raw.length > 1200) return res.status(400).json({ error: 'Too many email IDs.' });
    const ids = raw.split(',').filter(Boolean).map(Number);
    if (ids.length > 200 || ids.some(n => !Number.isSafeInteger(n) || n <= 0)) {
      return res.status(400).json({ error: 'Invalid email IDs.' });
    }
    res.json(await model.listLatestStatuses(ids));
  } catch (err) { next(err); }
}

async function retryFailed(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid email ID.' });
    }
    const result = await retryService.retryFailed(id);
    res.status(result.code).json(result);
  } catch (err) { next(err); }
}

module.exports = { listStatuses, retryFailed };
