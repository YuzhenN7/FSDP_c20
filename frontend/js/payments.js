// Admin Payments page (frontend/admin/payments.html)
//   SCRUM-28  two tabs: Outstanding, and All transactions, with filters and a total
//   SCRUM-26  record a manual payment (with an optional proof image)
//   SCRUM-27  edit or void a payment (never deleted, every change is logged)
(() => {
  const $ = (s) => document.querySelector(s);

  const CHANNELS = [['whatsapp', 'WhatsApp'], ['email', 'Email'], ['cash', 'Cash'], ['bank_transfer', 'Bank transfer'], ['paynow', 'PayNow']];
  const EDIT_CHANNELS = CHANNELS.concat([['card', 'Card'], ['online', 'Online']]);
  const channelName = (v) => (EDIT_CHANNELS.find(([k]) => k === v) || [v, v])[1];

  const STATUS_OPTIONS = {
    outstanding: [['', 'All statuses'], ['pending', 'Pending'], ['overdue', 'Overdue'], ['partial', 'Partially paid']],
    transactions: [['', 'All statuses'], ['paid', 'Paid'], ['void', 'Void'], ['failed', 'Failed']],
  };
  const MAX_BYTES = 2 * 1024 * 1024;

  let tab = 'outstanding';
  let rows = [];
  let openFees = [];   // fees the Record dialog can pick from

  const todaySg = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const dateSg = (value) => new Date(new Date(value).getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const dateTime = (value) => new Date(value).toLocaleString('en-SG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const fillSelect = (el, list, selected) => {
    el.innerHTML = list.map(([k, v]) => `<option value="${esc(k)}"${k === selected ? ' selected' : ''}>${esc(v)}</option>`).join('');
  };
  const setError = (sel, message) => {
    const el = $(sel);
    el.textContent = message || '';
    el.hidden = !message;
  };
  const flash = (message) => {
    const el = $('#flash');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(flash.t);
    flash.t = setTimeout(() => { el.hidden = true; }, 8000);
  };
  const feeStatusText = (status, balance) => {
    if (status === 'paid') return 'The fee is now paid in full.';
    if (status === 'partial') return `The fee is now partially paid. Balance ${formatMoney(balance)}.`;
    return 'The fee is unpaid again.';
  };

  // ---------- Filters ----------
  function setStatusOptions() {
    fillSelect($('#status'), STATUS_OPTIONS[tab], '');
    // on the Outstanding tab the date filters apply to the DUE date
    $('#month-label').textContent = tab === 'outstanding' ? 'Due month' : 'Month';
    $('#from-label').textContent = tab === 'outstanding' ? 'Due from' : 'From';
    $('#to-label').textContent = tab === 'outstanding' ? 'Due to' : 'To';
  }

  function query() {
    const q = new URLSearchParams();
    const set = (k, v) => { if (v) q.set(k, v); };
    set('centre_id', $('#centre').value);
    set('month', $('#month').value);
    set('from', $('#from').value);
    set('to', $('#to').value);
    set('status', $('#status').value);
    set('search', $('#search').value.trim());
    return q.toString();
  }

  async function loadCentres() {
    try {
      const list = await api.get('/centres');
      $('#centre').innerHTML = '<option value="">All branches</option>' +
        list.map((c) => `<option value="${Number(c.id)}">${esc(c.name)}</option>`).join('');
    } catch (e) {
      console.warn('Failed to load centres:', e.message);
    }
  }

  // ---------- The two tabs ----------
  const outstandingColumns = [
    { label: 'Student', render: (r) => esc(r.student) },
    { label: 'Fee', render: (r) => esc(r.fee) },
    { label: 'Due', render: (r) => esc(formatDate(r.due_date)) },
    { label: 'Status', render: (r) => statusBadge(r.display_status) },
    { label: 'Days overdue', render: (r) => (r.days_overdue > 0 ? `<span class="badge failed">${esc(r.days_overdue)} days</span>` : 'Not due yet') },
    { label: 'Total due', render: (r) => esc(formatMoney(r.total_due)) },
    { label: 'Paid so far', render: (r) => esc(formatMoney(r.paid)) },
    { label: 'Balance', render: (r) => `<strong>${esc(formatMoney(r.balance))}</strong>` },
    { label: '', render: (r) => `<button class="btn small" type="button" data-act="record" data-fee="${Number(r.fee_id)}">Record payment</button>` },
  ];

  const transactionColumns = [
    { label: 'Date', render: (r) => esc(formatDate(r.at)) },
    { label: 'Student', render: (r) => esc(r.student) },
    { label: 'Fee', render: (r) => esc(r.fee) },
    { label: 'Channel', render: (r) => esc(channelName(r.method)) },
    { label: 'Reference', render: (r) => esc(r.reference || '-') },
    { label: 'Amount', render: (r) => esc(formatMoney(r.amount)) },
    { label: 'Status', render: (r) => statusBadge(r.status) + (r.is_manual ? '<span class="pm-tag">manual</span>' : '') },
    { label: '', render: actionButtons },
  ];

  function actionButtons(r) {
    if (r.kind !== 'payment') return `<span class="muted">${esc(r.note || '')}</span>`;   // failed online attempt: show why it failed
    const id = Number(r.id);
    const view = `<button class="btn small outline" type="button" data-act="view" data-id="${id}">View</button>`;
    if (r.status === 'void') return `<div class="pm-actions">${view}</div>`;
    return `<div class="pm-actions">${view}
      <button class="btn small outline" type="button" data-act="edit" data-id="${id}">Edit</button>
      <button class="btn small outline" type="button" data-act="void" data-id="${id}">Void</button></div>`;
  }

  function drawOutstanding(d) {
    $('#summary').innerHTML =
      `<div>Fees still owing<b>${esc(d.rows.length)}</b></div>` +
      `<div>Overdue<b>${esc(d.overdue_count)}</b></div>` +
      `<div>Total outstanding<b>${esc(formatMoney(d.total_balance))}</b></div>`;
    renderTable('#table', outstandingColumns, d.rows);
    const body = $('#table tbody');
    if (body) {
      body.insertAdjacentHTML('beforeend',
        `<tr class="pm-total"><td colspan="7"><strong>Total outstanding</strong></td>` +
        `<td><strong>${esc(formatMoney(d.total_balance))}</strong></td><td></td></tr>`);
    }
    $('#note').textContent = 'Amounts include 9% GST. A partly paid fee only owes what is left.';
  }

  function drawTransactions(d) {
    $('#summary').innerHTML =
      `<div>Transactions<b>${esc(d.rows.length)}</b></div>` +
      `<div>Money received<b>${esc(formatMoney(d.total_received))}</b></div>`;
    renderTable('#table', transactionColumns, d.rows);
    $('#note').textContent = 'Void payments and failed online attempts are listed but are not counted as money received. Shows the latest 500.';
  }

  async function load() {
    $('#table').textContent = 'Loading...';
    try {
      if (tab === 'outstanding') {
        const d = await api.get('/payments/outstanding?' + query());
        rows = d.rows;
        drawOutstanding(d);
      } else {
        const d = await api.get('/payments/transactions?' + query());
        rows = d.rows;
        drawTransactions(d);
      }
    } catch (err) {
      showError('#table', err);
    }
  }

  // ---------- Record a manual payment (SCRUM-26) ----------
  const recordFee = () => openFees.find((f) => String(f.fee_id) === $('#r-fee').value);

  function showBalance() {
    const f = recordFee();
    $('#r-balance').textContent = f
      ? `Total due ${formatMoney(f.total_due)} (incl. GST) · paid so far ${formatMoney(f.paid)} · balance ${formatMoney(f.balance)}`
      : '';
    $('#r-amount').max = f ? f.balance : '';
  }

  async function openRecord(feeId) {
    $('#f-record').reset();
    setError('#r-error', '');
    fillSelect($('#r-method'), CHANNELS, 'bank_transfer');
    $('#r-date').value = todaySg();
    $('#r-date').max = todaySg();
    $('#r-fee').innerHTML = '<option value="">Loading...</option>';
    $('#r-balance').textContent = '';
    $('#dlg-record').showModal();
    try {
      const d = await api.get('/payments/outstanding');
      openFees = d.rows;
      if (openFees.length === 0) {
        $('#r-fee').innerHTML = '<option value="">Nothing is outstanding</option>';
        return;
      }
      $('#r-fee').innerHTML = openFees.map((f) =>
        `<option value="${Number(f.fee_id)}">${esc(f.student)} · ${esc(f.fee)} · owes ${esc(formatMoney(f.balance))}</option>`).join('');
      if (feeId) $('#r-fee').value = String(feeId);
      showBalance();
    } catch (err) {
      setError('#r-error', err.message);
    }
  }

  // read the chosen image as plain base64 (no "data:" prefix)
  function readProof(file) {
    return new Promise((resolve, reject) => {
      if (!file) return resolve(null);
      if (file.size > MAX_BYTES) return reject(new Error('The proof image must be 2 MB or smaller.'));
      const reader = new FileReader();
      reader.onload = () => {
        const s = String(reader.result);
        resolve({ name: file.name, type: file.type, data: s.slice(s.indexOf(',') + 1) });
      };
      reader.onerror = () => reject(new Error('Could not read the image.'));
      reader.readAsDataURL(file);
    });
  }

  $('#r-fee').addEventListener('change', showBalance);
  $('#r-full').addEventListener('click', () => {
    const f = recordFee();
    if (f) $('#r-amount').value = Number(f.balance).toFixed(2);
  });

  $('#f-record').addEventListener('submit', async (e) => {
    e.preventDefault();
    setError('#r-error', '');
    const save = $('#r-save');
    save.disabled = true;
    try {
      if (!$('#r-fee').value) throw new Error('Choose a fee.');
      const proof = await readProof($('#r-proof').files[0]);
      const res = await api.post('/payments/manual', {
        fee_id: Number($('#r-fee').value),
        amount: $('#r-amount').value,
        method: $('#r-method').value,
        paid_on: $('#r-date').value,
        reference: $('#r-ref').value.trim(),
        note: $('#r-note').value.trim(),
        proof,
      });
      $('#dlg-record').close();
      flash('Payment recorded. ' + feeStatusText(res.fee_status, res.balance));
      await load();
    } catch (err) {
      setError('#r-error', err.message);
    } finally {
      save.disabled = false;
    }
  });

  // ---------- Edit a payment (SCRUM-27) ----------
  const findPayment = (id) => rows.find((r) => r.kind === 'payment' && Number(r.id) === Number(id));
  let editingId = null;

  function openEdit(id) {
    const r = findPayment(id);
    if (!r) return;
    editingId = r.id;
    $('#f-edit').reset();
    setError('#e-error', '');
    $('#e-who').textContent = `${r.student} · ${r.fee}`;
    $('#e-amount').value = Number(r.amount).toFixed(2);
    fillSelect($('#e-method'), EDIT_CHANNELS, r.method);
    $('#e-date').value = dateSg(r.at);
    $('#e-date').max = todaySg();
    $('#e-ref').value = r.reference || '';
    $('#dlg-edit').showModal();
  }

  $('#f-edit').addEventListener('submit', async (e) => {
    e.preventDefault();
    setError('#e-error', '');
    const save = $('#e-save');
    save.disabled = true;
    try {
      const res = await api.put('/payments/' + Number(editingId), {
        amount: $('#e-amount').value,
        method: $('#e-method').value,
        paid_on: $('#e-date').value,
        reference: $('#e-ref').value.trim(),
        reason: $('#e-reason').value.trim(),
      });
      $('#dlg-edit').close();
      flash('Payment updated and the change was logged. Fee status: ' + res.fee_status + '.');
      await load();
    } catch (err) {
      setError('#e-error', err.message);
    } finally {
      save.disabled = false;
    }
  });

  // ---------- Void a payment (SCRUM-27) ----------
  let voidingId = null;

  function openVoid(id) {
    const r = findPayment(id);
    if (!r) return;
    voidingId = r.id;
    $('#f-void').reset();
    setError('#v-error', '');
    $('#v-who').textContent = `${r.student} · ${r.fee} · ${formatMoney(r.amount)}`;
    $('#dlg-void').showModal();
  }

  $('#f-void').addEventListener('submit', async (e) => {
    e.preventDefault();
    setError('#v-error', '');
    const save = $('#v-save');
    save.disabled = true;
    try {
      const res = await api.post(`/payments/${Number(voidingId)}/void`, {
        reason: $('#v-reason').value.trim(),
        password: $('#v-password').value,
      });
      $('#v-password').value = '';
      $('#dlg-void').close();
      flash('Payment voided and kept on record. Fee status: ' + res.fee_status + '.');
      await load();
    } catch (err) {
      setError('#v-error', err.message);
    } finally {
      save.disabled = false;
    }
  });

  // ---------- Payment details: proof image and edit history ----------
  function describeChanges(changes) {
    const names = { amount: 'Amount', method: 'Channel', reference: 'Reference', date: 'Date' };
    const parts = Object.entries(changes || {})
      .filter(([k]) => k !== 'reason')
      .map(([k, v]) => {
        if (v && typeof v === 'object' && 'from' in v) {
          const show = (x) => (k === 'amount' ? formatMoney(x) : k === 'method' ? channelName(x) : (x ?? '-'));
          return `${names[k] || k}: ${show(v.from)} → ${show(v.to)}`;
        }
        if (k === 'proof_attached') return v ? 'proof attached' : '';
        if (k === 'amount') return 'Amount: ' + formatMoney(v);
        if (k === 'method') return 'Channel: ' + channelName(v);
        return v ? `${names[k] || k}: ${v}` : '';
      })
      .filter(Boolean);
    if (changes && changes.reason) parts.push('Reason: ' + changes.reason);
    return parts.join(' · ');
  }

  const ACTIONS = { create: 'Recorded', edit: 'Edited', void: 'Voided' };

  async function openView(id) {
    const r = findPayment(id);
    if (!r) return;
    $('#view-body').textContent = 'Loading...';
    $('#dlg-view').showModal();
    try {
      const [history, proof] = await Promise.all([
        api.get(`/payments/${Number(id)}/history`),
        r.has_proof ? api.get(`/payments/${Number(id)}/proof`).catch(() => null) : Promise.resolve(null),
      ]);
      const proofHtml = proof
        ? `<img class="proof-img" alt="Proof of payment" src="data:${esc(proof.type)};base64,${esc(proof.data)}">`
        : '<p class="muted">No proof image was uploaded.</p>';
      const historyHtml = history.length
        ? `<ul class="history">${history.map((h) =>
            `<li><strong>${esc(ACTIONS[h.action] || h.action)}</strong> <span class="who">by ${esc(h.edited_by || 'unknown')} on ${esc(dateTime(h.edited_at))}</span><br>${esc(describeChanges(h.changes))}</li>`).join('')}</ul>`
        : '<p class="muted">No changes are logged for this payment.</p>';
      $('#view-body').innerHTML =
        `<dl class="detail-grid">
           <dt>Student</dt><dd>${esc(r.student)}</dd>
           <dt>Fee</dt><dd>${esc(r.fee)}</dd>
           <dt>Amount</dt><dd>${esc(formatMoney(r.amount))}</dd>
           <dt>Channel</dt><dd>${esc(channelName(r.method))}</dd>
           <dt>Date</dt><dd>${esc(formatDate(r.at))}</dd>
           <dt>Reference</dt><dd>${esc(r.reference || '-')}</dd>
           <dt>Status</dt><dd>${statusBadge(r.status)}${r.is_manual ? '<span class="pm-tag">manual</span>' : ''}</dd>
           ${r.note ? `<dt>Note</dt><dd>${esc(r.note)}</dd>` : ''}
           ${r.void_reason ? `<dt>Void reason</dt><dd>${esc(r.void_reason)}</dd>` : ''}
         </dl>
         <strong>Proof</strong>${proofHtml}
         <strong style="display:block;margin-top:14px">History</strong>${historyHtml}`;
    } catch (err) {
      showError('#view-body', err);
    }
  }

  // ---------- Wiring ----------
  document.querySelectorAll('dialog [data-close]').forEach((b) => {
    b.addEventListener('click', () => b.closest('dialog').close());
  });

  $('#table').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'record') openRecord(Number(btn.dataset.fee));
    if (act === 'view') openView(Number(btn.dataset.id));
    if (act === 'edit') openEdit(Number(btn.dataset.id));
    if (act === 'void') openVoid(Number(btn.dataset.id));
  });

  $('#open-record').addEventListener('click', () => openRecord(null));

  $('#tabs').addEventListener('click', (e) => {
    if (!e.target.dataset.tab || e.target.dataset.tab === tab) return;
    tab = e.target.dataset.tab;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    setStatusOptions();
    load();
  });

  $('#apply').addEventListener('click', load);
  $('#search').addEventListener('keydown', (e) => { if (e.key === 'Enter') load(); });
  $('#clear').addEventListener('click', () => {
    ['#centre', '#month', '#from', '#to', '#status', '#search'].forEach((s) => { $(s).value = ''; });
    load();
  });

  (async function init() {
    setStatusOptions();
    await loadCentres();
    load();
  })();
})();