// Instructor: My availability page (SCRUM-16). An instructor can only see and change their OWN availability.
// API: GET /instructors/me   PUT /instructors/me/availability { slots, confirm }

(() => {
  const $ = (id) => document.getElementById(id);
  const form = $('avail-form');
  let me = null;

  function renderClasses() {
    if (!me.classes.length) {
      $('classes').innerHTML = '<p class="muted">You have no classes yet.</p>';
      return;
    }
    renderTable('#classes', [
      { label: 'Class', key: 'name' },
      { label: 'When', render: (c) => esc(c.day_of_week + ' ' + c.start_time + ' - ' + c.end_time) },
      { label: 'Where', render: (c) => esc(c.centre) + (c.venue ? '<div class="muted" style="font-size:12px">' + esc(c.venue) + '</div>' : '') },
      {
        label: 'Availability',
        render: (c) => (AvailabilityEditor.covers(me.slots, c.day_of_week, c.start_time, c.end_time)
          ? '<span class="badge active">covered</span>'
          : '<span class="badge failed">outside your times</span>'),
      },
    ], me.classes);
  }

  function render() {
    $('who').textContent = me.name + (me.centre ? ' · ' + me.centre : '');
    $('editor').innerHTML = AvailabilityEditor.html(me.slots);
    renderClasses();
  }

  function message(html, type) {
    $('avail-msg').innerHTML = html ? (type === 'html' ? html : `<div class="notice ${type}" style="margin-top:12px">${esc(html)}</div>`) : '';
  }

  async function save(confirm) {
    $('save').disabled = true;
    try {
      me = await api.put('/instructors/me/availability', { slots: AvailabilityEditor.read(form), confirm });
      render();
      message(me.conflicts.length
        ? 'Saved. Some of your classes are now outside your times; headquarters has been shown a warning.'
        : 'Your availability has been saved.', me.conflicts.length ? 'warn' : 'ok');
    } catch (err) {
      if (err.data && err.data.needs_confirm) message(AvailabilityEditor.conflictBox(err.data.conflicts), 'html');
      else message(err.message, 'err');
    }
    $('save').disabled = false;
  }

  AvailabilityEditor.attach(form);
  form.addEventListener('submit', (event) => { event.preventDefault(); save(false); });
  form.addEventListener('click', (event) => {
    const b = event.target.closest('[data-avail="confirm"], [data-avail="dismiss"]');
    if (!b) return;
    if (b.dataset.avail === 'confirm') save(true);
    else message('');
  });

  (async () => {
    try {
      me = await api.get('/instructors/me');
      render();
    } catch (err) {
      showError('#classes', err);
      $('who').textContent = err.message;
    }
  })();
})();
