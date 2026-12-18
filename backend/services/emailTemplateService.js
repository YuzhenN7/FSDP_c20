// SCRUM-9: a simple template-and-values API for other features to call.

function normaliseValue(values, key, required = true) {
  const value = String(values?.[key] ?? '').trim();
  if (required && !value) throw new Error(`${key} is required.`);
  if (value.length > 600) throw new Error(`${key} is too long.`);
  return value;
}

function renderTemplate(template, values = {}) {
  const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const layout = (bodyHtml) => `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;border:1px solid #e3e1d8;border-radius:8px;overflow:hidden"><div style="background:#1f3a5f;color:#fff;padding:16px 20px;font-weight:bold">Aikido Shinjukai</div><div style="padding:20px">${bodyHtml}</div></div>`;
  const e = (key, required = true) => escapeHtml(normaliseValue(values, key, required));
  let subject, kind, body;

  switch (template) {
    case 'general_notice': {
      const title = normaliseValue(values, 'title');
      const name = e('studentName');
      const message = e('message');
      subject = `Aikido Shinjukai: ${title}`;
      kind = 'general_notice';
      body = `<h2>${escapeHtml(title)}</h2><p>Hi ${name},</p><p>${message}</p>`;
      break;
    }
    case 'class_update': {
      const name = e('studentName');
      const className = normaliseValue(values, 'className');
      const date = e('date');
      const change = e('change');
      const details = e('details');
      subject = `Class update: ${className}`;
      kind = 'class_update';
      body = `<h2>Class schedule update</h2><p>Hi ${name},</p>
        <p>${escapeHtml(className)} (${date}): <b>${change}</b></p><p>${details}</p>`;
      break;
    }
    case 'membership_update': {
      const name = e('studentName');
      const status = e('status');
      const details = e('details');
      subject = 'Your Aikido Shinjukai membership';
      kind = 'membership_update';
      body = `<h2>Membership update</h2><p>Hi ${name},</p>
        <p>Membership status: <b>${status}</b></p><p>${details}</p>`;
      break;
    }
    default:
      throw new Error('Unknown email template.');
  }
  return { kind, subject, html: layout(body) };
}

function createTemplateService(sendEmail) {
  return {
    async sendTemplate({ to, template, values, studentId, refType, refId }) {
      const email = String(to || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        throw new Error('A valid recipient email address is required.');
      }
      const rendered = renderTemplate(template, values);
      return sendEmail({ ...rendered, to: email, studentId, refType, refId });
    },
  };
}

async function sendTemplate(opts) {
  const emailService = require('./emailService');
  return createTemplateService(emailService.sendEmail).sendTemplate(opts);
}

module.exports = { normaliseValue, renderTemplate, createTemplateService, sendTemplate };
