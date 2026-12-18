// SCRUM-9: optional admin UI for exercising the reusable template-and-values sender.
// Existing Email Log and emailService.js continue to handle normal notifications.
(function () {
  const $ = id => document.getElementById(id);
  const FIELDS = {
    general_notice: [
      { name: 'studentName', label: 'Recipient name' },
      { name: 'title', label: 'Notification title' },
      { name: 'message', label: 'Message', multiline: true },
    ],
    class_update: [
      { name: 'studentName', label: 'Recipient name' },
      { name: 'className', label: 'Class name' },
      { name: 'date', label: 'Class date' },
      { name: 'change', label: 'Change (e.g. Cancelled / Rescheduled)' },
      { name: 'details', label: 'Details', multiline: true },
    ],
    membership_update: [
      { name: 'studentName', label: 'Recipient name' },
      { name: 'status', label: 'Membership status' },
      { name: 'details', label: 'Details', multiline: true },
    ],
  };
  function notice(msg, kind = 'warn') {
    const el = $('email-compose-message');
    el.textContent = msg;
    el.className = msg ? 'notice ' + kind : '';
  }
  function redraw() {
    const el = $('dynamic-fields');
    el.textContent = '';
    const container = document.createElement('div');
    container.className = 'email-compose-fields';
    for (const field of FIELDS[$('template').value] || []) {
      const label = document.createElement('label');
      label.setAttribute('for', 'field-' + field.name);
      label.textContent = field.label;
      const input = document.createElement(field.multiline ? 'textarea' : 'input');
      input.id = 'field-' + field.name;
      input.name = field.name;
      input.required = true;
      input.maxLength = 600;
      label.appendChild(input);
      container.appendChild(label);
    }
    el.appendChild(container);
    $('preview-card').hidden = true;
    notice('');
  }
  function getPayload() {
    const template = $('template').value;
    const values = {};
    for (const field of FIELDS[template] || []) {
      values[field.name] = $('field-' + field.name).value.trim();
      if (!values[field.name]) throw new Error('Fill in ' + field.label.toLowerCase() + '.');
    }
    const to = $('to').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error('Enter a valid recipient email address.');
    return { to, template, values };
  }
  async function preview() {
    try {
      const payload = getPayload();
      const email = await api.post('/emails/template/preview', { template: payload.template, values: payload.values });
      $('email-preview-subject').textContent = 'Subject: ' + email.subject;
      $('email-preview-frame').srcdoc = email.html;
      $('preview-card').hidden = false;
      notice('Preview generated. No email was sent.', 'ok');
    } catch (err) { notice(err.message, 'err'); }
  }
  async function send(event) {
    event.preventDefault();
    let payload;
    try { payload = getPayload(); } catch (err) { notice(err.message, 'err'); return; }
    if (!window.confirm('Send this notification using the current email settings? Actual delivery depends on EMAIL_MODE and EMAIL_REDIRECT_TO.')) return;
    $('send-btn').disabled = true;
    notice('Sending...', 'warn');
    try {
      const result = await api.post('/emails/template', payload);
      notice(result.status === 'simulated'
        ? 'Simulated: logged in the server and Email Log. No real message was sent.'
        : 'Email sent. See Email Log for delivery status.', result.status === 'simulated' ? 'warn' : 'ok');
    } catch (err) { notice('Send failed: ' + err.message + '. See Email Log for the attempt.', 'err'); }
    $('send-btn').disabled = false;
  }
  async function loadMode() {
    try {
      const s = await api.get('/emails/settings');
      const msg = s.mode === 'console' ? 'Console mode: notifications are simulated, not delivered.'
        : `Delivery mode: ${s.mode.toUpperCase()}. Emails may actually be sent.`;
      $('email-mode-banner').textContent = msg + (s.redirect_to ? ' Test redirect: ' + s.redirect_to : '');
      $('email-mode-banner').className = 'notice ' + (s.mode === 'console' ? 'warn' : 'ok');
    } catch (err) { $('email-mode-banner').textContent = err.message; }
  }
  $('template').addEventListener('change', redraw);
  $('preview-btn').addEventListener('click', preview);
  $('compose-form').addEventListener('submit', send);
  redraw();
  loadMode();
})();
