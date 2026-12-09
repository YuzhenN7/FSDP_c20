// EMAIL - the ONE place that sends emails. Every email is also saved in the email_log table,
// so the admin can see on the Email log page who got what, and which emails failed.
//
// Settings in backend/.env (see .env.example):
//   EMAIL_MODE=console  (default) nothing is really sent: the email is printed in the terminal and logged.
//   EMAIL_MODE=smtp     sent with nodemailer through an SMTP server (Gmail app password, Mailtrap sandbox...).
//                       Works on your laptop. Does NOT work on Render's free plan (it blocks SMTP ports).
//   EMAIL_MODE=brevo    sent through Brevo's HTTPS API. Works on Render's free plan.
//   EMAIL_REDIRECT_TO   if set, EVERY email goes to this one address instead of the real student.
//                       Use it for testing: the sample students have made-up addresses. The subject
//                       starts with [for name@address] so you can tell who it was meant for.
//
// sendEmail() never throws. If sending fails, the failure is logged and the caller carries on,
// e.g. a promotion still stands even if its congratulation email could not be sent.

const emailLogModel = require('../models/emailLogModel');

const MODES = ['console', 'smtp', 'brevo'];

function settings() {
  const mode = (process.env.EMAIL_MODE || 'console').trim().toLowerCase();
  return {
    mode: MODES.includes(mode) ? mode : 'console',
    from: process.env.EMAIL_FROM || 'no-reply@shinjukai.test',
    fromName: process.env.EMAIL_FROM_NAME || 'Aikido Shinjukai',
    redirectTo: (process.env.EMAIL_REDIRECT_TO || '').trim() || null,
  };
}

function money(amount) {
  return '$' + Number(amount).toFixed(2);
}

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// The frame every email shares (navy header, white card). bodyHtml must already be escaped.
function layout(bodyHtml) {
  return `
<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;border:1px solid #e3e1d8;border-radius:8px;overflow:hidden">
  <div style="background:#1f3a5f;color:#fff;padding:16px 20px;font-weight:bold">Aikido Shinjukai</div>
  <div style="padding:20px">${bodyHtml}</div>
</div>`;
}

// ---------- How each mode sends ----------

let smtpTransport = null;
function getSmtpTransport() {
  if (!smtpTransport) {
    const nodemailer = require('nodemailer');
    const port = Number(process.env.SMTP_PORT || 587);
    smtpTransport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      // give up after a few seconds instead of hanging the request (e.g. when the port is blocked)
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
  }
  return smtpTransport;
}

async function sendWithSmtp(s, to, subject, html) {
  if (!process.env.SMTP_HOST) throw new Error('SMTP_HOST is not set in .env');
  await getSmtpTransport().sendMail({ from: `"${s.fromName}" <${s.from}>`, to, subject, html });
}

async function sendWithBrevo(s, to, subject, html) {
  if (!process.env.BREVO_API_KEY) throw new Error('BREVO_API_KEY is not set in .env');
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sender: { name: s.fromName, email: s.from }, to: [{ email: to }], subject, htmlContent: html }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Brevo said ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

// ---------- The one function everything else calls ----------

// email = { kind, to, subject, html, studentId?, refType?, refId? }
// Returns { ok, status, logId, error }
async function sendEmail(email) {
  const s = settings();
  const sentTo = s.redirectTo || email.to;
  const subject = s.redirectTo ? `[for ${email.to}] ${email.subject}` : email.subject;

  let status = 'sent';
  let error = null;
  try {
    if (!email.to) throw new Error('No email address.');
    if (s.mode === 'smtp') await sendWithSmtp(s, sentTo, subject, email.html);
    else if (s.mode === 'brevo') await sendWithBrevo(s, sentTo, subject, email.html);
    else {
      status = 'simulated';
      console.log(`[email: console mode] To: ${sentTo} | Subject: ${subject}`);
    }
  } catch (err) {
    status = 'failed';
    error = err.message || String(err);
    console.error(`[email failed] To: ${sentTo} | Subject: ${subject} | ${error}`);
  }

  let logId = null;
  try {
    logId = await emailLogModel.insertLog({
      kind: email.kind, toEmail: email.to || '-', sentTo: sentTo || '-',
      studentId: email.studentId, refType: email.refType, refId: email.refId,
      subject, html: email.html, mode: s.mode, status, error,
    });
  } catch (err) {
    console.error('[email] could not save to email_log:', err.message);
  }
  return { ok: status !== 'failed', status, logId, error };
}

// ---------- The emails ----------

// Receipt after a payment.  payment = { fee, amount, paid_at, method, reference }
// (layout follows the "5 · Receipt email" screen in Figma)
function renderReceiptHtml(studentName, payment) {
  const date = new Date(payment.paid_at).toLocaleDateString('en-SG', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
  return layout(`
    <h2 style="margin:0 0 8px">Payment received</h2>
    <p>Hi ${escapeHtml(studentName)}, thanks for your payment. This is your receipt.</p>
    <table style="width:100%;font-size:14px">
      <tr><td>Fee</td><td align="right"><b>${escapeHtml(payment.fee)}</b></td></tr>
      <tr><td>Date paid</td><td align="right"><b>${escapeHtml(date)}</b></td></tr>
      <tr><td>Method</td><td align="right"><b>${escapeHtml(payment.method)}</b></td></tr>
      <tr><td>Reference</td><td align="right"><b>${escapeHtml(payment.reference)}</b></td></tr>
      <tr><td><b>Amount paid</b></td><td align="right"><b>${money(payment.amount)}</b></td></tr>
    </table>
    <p style="font-size:12px;color:#666">Keep this email as proof of payment. If something looks wrong, contact your dojo admin.</p>`);
}

// opts = { studentId, paymentId }  (optional, for the log)
async function sendReceiptEmail(toEmail, studentName, payment, opts = {}) {
  return sendEmail({
    kind: 'receipt',
    to: toEmail,
    subject: `Receipt for your payment: ${payment.fee}`,
    html: renderReceiptHtml(studentName, payment),
    studentId: opts.studentId, refType: 'payment', refId: opts.paymentId,
  });
}

// Grading application approved / rejected.  opts = { studentId, applicationId }
async function sendGradingApplicationEmail(toEmail, studentName, action, remark, opts = {}) {
  const approved = action === 'approved';
  const html = layout(`
    <h2 style="margin:0 0 8px">Grading application ${approved ? 'approved' : 'not approved'}</h2>
    <p>Hi ${escapeHtml(studentName)},</p>
    <p>${approved
      ? 'Your grading application has been approved. See you at the grading!'
      : 'Unfortunately your grading application was not approved this time.'}</p>
    ${remark ? `<p><b>Remark from the admin:</b> ${escapeHtml(remark)}</p>` : ''}
    <p style="font-size:12px;color:#666">You can check your applications on the Grading page of the student portal.</p>`);
  return sendEmail({
    kind: 'grading_application',
    to: toEmail,
    subject: approved ? 'Your grading application was approved' : 'Your grading application was not approved',
    html,
    studentId: opts.studentId, refType: 'grading_application', refId: opts.applicationId,
  });
}

// Congratulation email after a promotion (SCRUM-23).
// p = { promotion_id, student_id, student, email, from_belt, to_belt, promoted_on, certificate_no, centre }
function renderPromotionHtml(p) {
  const date = new Date(p.promoted_on + 'T00:00:00').toLocaleDateString('en-SG', {
    day: 'numeric', month: 'long', year: 'numeric',
  });
  return layout(`
    <h2 style="margin:0 0 8px">Congratulations, ${escapeHtml(p.student)}!</h2>
    <p>You passed your grading and have been promoted.</p>
    <div style="background:#f4f1e8;border-radius:8px;padding:16px;text-align:center;margin:16px 0">
      <div style="font-size:13px;color:#666">Your new belt</div>
      <div style="font-size:24px;font-weight:bold;color:#1f3a5f;margin-top:4px">${escapeHtml(p.to_belt)}</div>
    </div>
    <table style="width:100%;font-size:14px">
      <tr><td>Promoted on</td><td align="right"><b>${escapeHtml(date)}</b></td></tr>
      ${p.from_belt ? `<tr><td>Previous belt</td><td align="right"><b>${escapeHtml(p.from_belt)}</b></td></tr>` : ''}
      ${p.centre ? `<tr><td>Dojo</td><td align="right"><b>${escapeHtml(p.centre)}</b></td></tr>` : ''}
      ${p.certificate_no ? `<tr><td>Certificate no.</td><td align="right"><b>${escapeHtml(p.certificate_no)}</b></td></tr>` : ''}
    </table>
    <p>Keep up the great training. You can see your belt and grading history on the My belt page of the student portal.</p>`);
}

async function sendPromotionEmail(p) {
  return sendEmail({
    kind: 'promotion',
    to: p.email,
    subject: `Congratulations! You have been promoted to ${p.to_belt}`,
    html: renderPromotionHtml(p),
    studentId: p.student_id, refType: 'promotion', refId: p.promotion_id,
  });
}

// Payment reminder (SCRUM-31).
// r = { stage, student, email, student_id, fee_id, fee, due_date, total_due, paid, balance, days_overdue }
//   stage: 'due_soon' | 'overdue' | 'still_overdue'
function renderFeeReminderHtml(r) {
  const due = new Date(r.due_date + 'T00:00:00').toLocaleDateString('en-SG', {
    day: 'numeric', month: 'long', year: 'numeric',
  });
  const days = Number(r.days_overdue);
  const intro = {
    due_soon: `This is a friendly reminder that your fee is due on <b>${escapeHtml(due)}</b>.`,
    overdue: `Your fee was due on <b>${escapeHtml(due)}</b> and has not been paid yet.`,
    still_overdue: `Your fee is still unpaid. It was due on <b>${escapeHtml(due)}</b>, ${days} day${days === 1 ? '' : 's'} ago.`,
  }[r.stage];
  const colour = r.stage === 'due_soon' ? '#1f3a5f' : '#b42318';
  const portal = (process.env.APP_URL || '').replace(/\/$/, '');
  return layout(`
    <h2 style="margin:0 0 8px;color:${colour}">${r.stage === 'due_soon' ? 'Payment reminder' : 'Payment overdue'}</h2>
    <p>Hi ${escapeHtml(r.student)},</p>
    <p>${intro}</p>
    <table style="width:100%;font-size:14px">
      <tr><td>Fee</td><td align="right"><b>${escapeHtml(r.fee)}</b></td></tr>
      <tr><td>Due date</td><td align="right"><b>${escapeHtml(due)}</b></td></tr>
      <tr><td>Total (incl. GST)</td><td align="right"><b>${money(r.total_due)}</b></td></tr>
      ${Number(r.paid) > 0 ? `<tr><td>Paid so far</td><td align="right"><b>${money(r.paid)}</b></td></tr>` : ''}
      <tr><td><b>Amount still owed</b></td><td align="right"><b style="color:${colour}">${money(r.balance)}</b></td></tr>
    </table>
    <p>You can pay online on the <b>Fees</b> page of the student portal${portal ? `: <a href="${escapeHtml(portal)}/student/fees.html">${escapeHtml(portal)}/student/fees.html</a>` : ''}, or at the counter of your dojo.</p>
    <p style="font-size:12px;color:#666">Already paid? Please ignore this email; it can take a moment for payments to show. Questions? Contact your dojo admin.</p>`);
}

async function sendFeeReminderEmail(r) {
  const subject = {
    due_soon: `Reminder: ${r.fee} is due on ${r.due_date}`,
    overdue: `Overdue: ${r.fee} was due on ${r.due_date}`,
    still_overdue: `Still unpaid: ${r.fee} (${r.days_overdue} days overdue)`,
  }[r.stage];
  return sendEmail({
    kind: 'fee_reminder',
    to: r.email,
    subject,
    html: renderFeeReminderHtml(r),
    studentId: r.student_id, refType: 'fee', refId: r.fee_id,
  });
}

// A simple email to check the settings work (Send test email button on the Email log page)
async function sendTestEmail(toEmail) {
  const s = settings();
  return sendEmail({
    kind: 'test',
    to: toEmail,
    subject: 'Test email from Aikido Shinjukai',
    html: layout(`
      <h2 style="margin:0 0 8px">It works</h2>
      <p>This is a test email from the Aikido Shinjukai admin system.</p>
      <p style="font-size:12px;color:#666">Mode: ${escapeHtml(s.mode)}. Sent ${escapeHtml(new Date().toLocaleString('en-SG'))}.</p>`),
  });
}

module.exports = {
  settings, layout, escapeHtml, money,
  sendEmail, sendReceiptEmail, renderReceiptHtml, sendGradingApplicationEmail, sendTestEmail,
  sendPromotionEmail, renderPromotionHtml,
  sendFeeReminderEmail, renderFeeReminderHtml,
};