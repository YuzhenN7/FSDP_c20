// Student: Messages page - the emails the system sent this student.
// API: GET /student/messages   GET /student/messages/:id

const MESSAGE_TYPES = {
  promotion: 'Grading result',
  fee_reminder: 'Payment reminder',
  grading_application: 'Grading application',
  receipt: 'Receipt',
  test: 'Test',
};

function formatWhen(value) {
  const d = new Date(value);
  if (isNaN(d)) return '-';
  return d.toLocaleString('en-SG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

async function loadMessages() {
  try {
    const messages = await api.get('/student/messages');
    if (!messages.length) {
      document.getElementById('list').innerHTML = '<p class="muted">No messages yet.</p>';
      return;
    }
    renderTable('#list', [
      { label: 'Received', render: (m) => esc(formatWhen(m.created_at)) },
      { label: 'Type', render: (m) => esc(MESSAGE_TYPES[m.kind] || m.kind) },
      { label: 'Subject', key: 'subject' },
      { label: '', render: (m) => '<button class="btn small outline" data-open="' + esc(m.id) + '">Open</button>' },
    ], messages);
  } catch (err) {
    showError('#list', err);
  }
}

async function openMessage(id) {
  try {
    const m = await api.get('/student/messages/' + id);
    document.getElementById('message-subject').textContent = m.subject;
    document.getElementById('message-date').textContent = formatWhen(m.created_at);
    document.getElementById('message-frame').srcdoc = m.html;
    const card = document.getElementById('message-card');
    card.hidden = false;
    card.scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    showError('#list', err);
  }
}

document.getElementById('list').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-open]');
  if (btn) openMessage(btn.dataset.open);
});
document.getElementById('message-close').addEventListener('click', () => {
  document.getElementById('message-card').hidden = true;
});

loadMessages();