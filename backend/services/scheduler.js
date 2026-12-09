// SCHEDULER - runs the payment reminders (SCRUM-31) once a day while the server is awake.
//
// Turned on with REMINDERS_AUTORUN=true in .env (leave it off on your laptop so every teammate's
// server does not email students). Every hour it checks: is it past REMINDER_HOUR in Singapore?
// If so it runs the reminders. Running more than once a day is harmless: a fee that already got a
// reminder today is skipped.
//
// Render's free plan sleeps when nobody uses the app, and a sleeping server runs nothing. That is why
// GitHub Actions also calls the protected URL /api/reminders/cron every morning (it wakes the server).
const { runReminders } = require('./reminderService');

const CHECK_EVERY_MS = 60 * 60 * 1000;   // 1 hour

function hourInSingapore() {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Singapore', hour: '2-digit', hour12: false }).format(new Date()));
}

async function tick() {
  const startHour = Number(process.env.REMINDER_HOUR || 9);
  if (hourInSingapore() < startHour) return;
  try {
    await runReminders('daily');
  } catch (err) {
    console.error('[scheduler] reminders failed:', err.message);
  }
}

function startScheduler() {
  if (String(process.env.REMINDERS_AUTORUN).toLowerCase() !== 'true') {
    console.log('Payment reminders: automatic run is off (set REMINDERS_AUTORUN=true to turn it on).');
    return;
  }
  console.log(`Payment reminders: run daily from ${process.env.REMINDER_HOUR || 9}:00 Singapore time.`);
  setTimeout(tick, 30 * 1000);              // shortly after start (e.g. when Render wakes up)
  setInterval(tick, CHECK_EVERY_MS).unref();
}

module.exports = { startScheduler };