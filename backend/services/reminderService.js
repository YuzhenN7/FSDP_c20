// PAYMENT REMINDERS - the daily routine (SCRUM-31).
//
// runReminders() finds the fees that need a reminder today, then for each one:
//   1. claims (fee, today) in fee_reminders  -> if another run already did, it is skipped (no double sends)
//   2. sends the email                       -> logged in email_log like every email
//   3. sent: the claim is linked to the email.  failed: the claim is given back so the next run retries.
// It is started by: the daily scheduler (services/scheduler.js), the protected cron URL
// (GitHub Actions, see .github/workflows/daily-reminders.yml), or the admin's "Send reminders now" button.
const reminderModel = require('../models/reminderModel');
const { sendFeeReminderEmail } = require('./emailService');

// Today's date in Singapore, 'YYYY-MM-DD' (the server itself may run in another time zone).
// For TESTING only: REMINDER_TODAY=2026-12-20 in .env pretends it is that date. Never set it on Render.
function todaySg() {
  if (/^\d{4}-\d{2}-\d{2}$/.test(process.env.REMINDER_TODAY || '')) return process.env.REMINDER_TODAY;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date());
}

// What a run would do right now, without sending anything
async function previewReminders() {
  const today = todaySg();
  return {
    date: today,
    due: await reminderModel.findDue(today),
    skipped_paused: await reminderModel.countPausedSkipped(),
  };
}

let running = false;   // one run at a time in this server (the UNIQUE rule also protects across servers)

// source: 'daily' (automatic) or 'manual' (admin button)
async function runReminders(source = 'daily') {
  if (running) return { date: todaySg(), busy: true, sent: 0, failed: 0, already: 0, results: [] };
  running = true;
  try {
    const today = todaySg();
    const due = await reminderModel.findDue(today);
    const results = [];
    let sent = 0;
    let failed = 0;
    let already = 0;

    for (const r of due) {
      const claimId = await reminderModel.claim(r.fee_id, r.stage, today, r.balance, source);
      if (!claimId) { already++; continue; }   // this fee already had a reminder today

      const email = await sendFeeReminderEmail(r);
      if (email.ok) {
        if (email.logId) await reminderModel.attachEmail(claimId, email.logId);
        sent++;
      } else {
        await reminderModel.release(claimId);   // try again next run
        failed++;
      }
      results.push({ student: r.student, fee: r.fee, stage: r.stage, balance: r.balance, status: email.status, error: email.error });
    }

    const summary = { date: today, source, sent, failed, already, skipped_paused: await reminderModel.countPausedSkipped(), results };
    console.log(`[reminders] ${today} (${source}): ${sent} sent, ${failed} failed, ${already} already reminded today`);
    return summary;
  } finally {
    running = false;
  }
}

module.exports = { previewReminders, runReminders, todaySg };