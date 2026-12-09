// Admin: Email log page - every email the system sent / tried to send.
// API: GET /emails?kind=&status=&search=   GET /emails/:id   GET /emails/settings   POST /emails/test

const KIND_LABELS = {
  promotion: 'Promotion',
  fee_reminder: 'Payment reminder',
  grading_application: 'Grading application',
  receipt: 'Receipt',
  test: 'Test',
};

function formatDateTime(value) {
  const d = new Date(value);
  if (isNaN(d)) return '-';
  return d.toLocaleString('en-SG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// Banner explaining how emails are being sent right now
async function loadSettings() {
  try {
    const s = await api.get('/emails/settings');
    const text = {
      console: 'Console mode: emails are NOT really sent. They are printed in the server terminal and listed below as "simulated".',
      smtp: 'SMTP mode: emails are really sent through the SMTP server in .env (this does not work on Render\'s free plan).',
      brevo: 'Brevo mode: emails are really sent through the Brevo API.',
    }[s.mode];
    const redirect = s.redirect_to
      ? ' <b>Test redirect is on:</b> every email goes to ' + esc(s.redirect_to) + ' instead of the real student.'
      : '';
    document.getElementById('mode-notice').innerHTML =
      '<div class="notice ' + (s.mode === 'console' ? 'warn' : 'ok') + '">' + esc(text) + redirect + '</div>';
  } catch (err) {
    showError('#mode-notice', err);
  }
}

async function loadList() {
  const params = new URLSearchParams();
  const kind = document.getElementById('f-kind').value;
  const status = document.getElementById('f-status').value;
  const search = document.getElementById('f-search').value.trim();
  if (kind) params.set('kind', kind);
  if (status) params.set('status', status);
  if (search) params.set('search', search);

  try {
    const emails = await api.get('/emails' + (params.toString() ? '?' + params : ''));
    const failed = emails.filter((e) => e.status === 'failed').length;
    document.getElementById('count').textContent =
      emails.length + ' email' + (emails.length === 1 ? '' : 's') + (failed ? ' · ' + failed + ' failed' : '');

    renderTable('#list', [
      { label: 'Time', render: (e) => esc(formatDateTime(e.created_at)) },
      { label: 'Type', render: (e) => esc(KIND_LABELS[e.kind] || e.kind) },
      { label: 'To', render: (e) => esc(e.student || '') + '<div class="muted" style="font-size:12px">' + esc(e.to_email) + '</div>' },
      { label: 'Subject', key: 'subject' },
      { label: 'Status', render: (e) => statusBadge(e.status) + (e.error ? '<div class="reason">' + esc(e.error) + '</div>' : '') },
      { label: '', render: (e) => '<button class="btn small outline" data-view="' + esc(e.id) + '">View</button>' },
    ], emails);
  } catch (err) {
    showError('#list', err);
  }
}

async function showPreview(id) {
  try {
    const e = await api.get('/emails/' + id);
    document.getElementById('preview-meta').innerHTML =
      '<div class="kv"><span>To</span><b>' + esc(e.to_email) + '</b></div>' +
      (e.sent_to !== e.to_email ? '<div class="kv"><span>Actually sent to</span><b>' + esc(e.sent_to) + '</b></div>' : '') +
      '<div class="kv"><span>Subject</span><b>' + esc(e.subject) + '</b></div>' +
      '<div class="kv"><span>When</span><b>' + esc(formatDateTime(e.created_at)) + '</b></div>' +
      '<div class="kv"><span>Status</span><b>' + statusBadge(e.status) + ' (' + esc(e.mode) + ')</b></div>' +
      (e.error ? '<div class="reason">' + esc(e.error) + '</div>' : '');
    document.getElementById('preview-frame').srcdoc = e.html;
    const card = document.getElementById('preview-card');
    card.hidden = false;
    card.scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    alertMsg('#test-msg', err.message, 'err');
  }
}

function alertMsg(target, text, type) {
  const el = document.querySelector(target);
  el.className = text ? 'notice ' + type : '';
  el.textContent = text;
}

async function sendTest() {
  const to = document.getElementById('test-to').value.trim();
  const btn = document.getElementById('test-send');
  btn.disabled = true;
  alertMsg('#test-msg', 'Sending...', 'warn');
  try {
    const r = await api.post('/emails/test', { to });
    alertMsg('#test-msg', r.status === 'simulated'
      ? 'Logged as simulated (console mode). Check the server terminal.'
      : 'Test email sent. Check the inbox.', 'ok');
  } catch (err) {
    alertMsg('#test-msg', 'Failed: ' + err.message, 'err');
  }
  btn.disabled = false;
  loadList();
}

// ---------- events ----------
document.getElementById('f-kind').addEventListener('change', loadList);
document.getElementById('f-status').addEventListener('change', loadList);
let searchTimer;
document.getElementById('f-search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadList, 300);
});
document.getElementById('list').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-view]');
  if (btn) showPreview(btn.dataset.view);
});
document.getElementById('preview-close').addEventListener('click', () => {
  document.getElementById('preview-card').hidden = true;
});
document.getElementById('test-send').addEventListener('click', sendTest);

loadSettings();
loadList();