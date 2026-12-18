// SCRUM-9: optional administrator-only endpoint to demo the template-and-values service.
// Other backend features should import services/emailTemplateService.js directly.
const { sendTemplate } = require('../services/emailTemplateService');
const ALLOWED = new Set(['general_notice', 'class_update', 'membership_update']);

async function preview(req, res) {
  // This is an admin-only endpoint. It intentionally does not send anything.
  const { template, values } = req.body || {};
  if (!ALLOWED.has(template)) return res.status(400).json({ error: 'Unknown template.' });
  try {
    const { renderTemplate } = require('../services/emailTemplateService');
    const output = renderTemplate(template, values);
    res.json(output);
  } catch (err) { res.status(400).json({ error: err.message }); }
}

async function send(req, res, next) {
  const { to, template, values } = req.body || {};
  if (!ALLOWED.has(template)) return res.status(400).json({ error: 'Unknown template.' });
  try {
    const result = await sendTemplate({ to, template, values });
    res.status(result.ok ? 200 : 502).json(result);
  } catch (err) {
    if (/required|too long|invalid|email address|Unknown template/i.test(err.message)) {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
}

module.exports = { preview, send };
