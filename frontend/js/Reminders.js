// Admin: Payment reminders page (SCRUM-31).
// API: GET /reminders/preview   POST /reminders/run   GET /reminders/recent

const STAGES = {
  due_soon: { label: 'due soon', css: 'upcoming' },
  overdue: { label: 'overdue', css: 'unpaid' },
  still_overdue: { label: 'still overdue', css: 'failed' },
};

function stageBadge(stage) {
  const s = STAGES[stage] || { label: stage, css: '' };
  return '<span class="badge ' + s.css + '">' + esc(s.label) + '</span>';
}

function money(n) {
  return '$' + Number(n).toFixed(2);
}

function dueText(r) {
  const days = Number(r.days_overdue);
  const when = days > 0 ? days + ' day' + (days === 1 ? '' : 's') + ' late'
    : days === 0 ? 'due today' : 'in ' + -days + ' day' + (days === -1 ? '' : 's');
  return esc(formatDate(r.due_date)) + '<div class="muted" style="font-size:12px">' + esc(when) + '</div>';
}

async function loadPreview() {
  try {
    const p = await api.get('/reminders/preview');
    const total = p.due.reduce((sum, r) => sum + r.balance, 0);
    document.getElementById('preview-summary').textContent =
      formatDate(p.date) + ' · ' + p.due.length + ' reminder' + (p.due.length === 1 ? '' : 's') +
      (p.due.length ? ' · ' + money(total) + ' owed' : '') +
      (p.skipped_paused ? ' · ' + p.skipped_paused + ' fee(s) of suspended/inactive students skipped' : '');
    document.getElementById('run').disabled = p.due.length === 0;

    if (!p.due.length) {
      document.getElementById('preview').innerHTML = '<p class="muted">Nobody needs a reminder right now.</p>';
      return;
    }
    renderTable('#preview', [
      { label: 'Reminder', render: (r) => stageBadge(r.stage) },
      { label: 'Student', render: (r) => esc(r.student) + '<div class="muted" style="font-size:12px">' + esc(r.centre || '') + '</div>' },
      { label: 'Fee', key: 'fee' },
      { label: 'Due', render: dueText },
      { label: 'Still owed', render: (r) => '<b>' + money(r.balance) + '</b>' + (r.paid > 0 ? '<div class="muted" style="font-size:12px">' + money(r.paid) + ' paid</div>' : '') },
    ], p.due);
  } catch (err) {
    showError('#preview', err);
  }
}

async function loadRecent() {
  try {
    const rows = await api.get('/reminders/recent');
    if (!rows.length) {
      document.getElementById('recent').innerHTML = '<p class="muted">No reminders sent yet.</p>';
      return;
    }
    renderTable('#recent', [
      { label: 'Date', render: (r) => esc(formatDate(r.sent_on)) },
      { label: 'Reminder', render: (r) => stageBadge(r.stage) },
      { label: 'Student', key: 'student' },
      { label: 'Fee', key: 'fee' },
      { label: 'Owed then', render: (r) => money(r.balance) },
      { label: 'Email', render: (r) => r.email_status ? statusBadge(r.email_status) : '<span class="muted">-</span>' },
      { label: 'Run by', render: (r) => esc(r.source === 'manual' ? 'Admin (button)' : 'Daily') },
    ], rows);
  } catch (err) {
    showError('#recent', err);
  }
}

async function runNow() {
  const btn = document.getElementById('run');
  const msg = document.getElementById('run-msg');
  btn.disabled = true;
  msg.className = 'notice warn';
  msg.textContent = 'Sending reminders...';
  try {
    const r = await api.post('/reminders/run', {});
    const parts = [r.sent + ' reminder' + (r.sent === 1 ? '' : 's') + ' sent.'];
    if (r.failed) parts.push(r.failed + ' failed (they will be retried on the next run; see Email log for why).');
    if (r.already) parts.push(r.already + ' already reminded today, skipped.');
    msg.className = 'notice ' + (r.failed ? 'err' : 'ok');
    msg.textContent = parts.join(' ');
  } catch (err) {
    msg.className = 'notice err';
    msg.textContent = err.message;
  }
  await loadPreview();
  await loadRecent();
}

document.getElementById('run').addEventListener('click', runNow);
loadPreview();
loadRecent();