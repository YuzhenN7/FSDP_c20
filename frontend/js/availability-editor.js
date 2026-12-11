// SCRUM-16: shared helpers for editing weekly availability (rows of day + start + end).
// Used by frontend/js/classes.js (admin) and frontend/js/instructor-availability.js (instructor).
// Needs ui.js (esc) loaded first.

const AvailabilityEditor = (() => {
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const hhmm = (t) => String(t || '').slice(0, 5);

  // Is the whole class inside one window on its day?
  function covers(slots, day, start, end) {
    return (slots || []).some((s) => s.day_of_week === day && hhmm(s.start_time) <= hhmm(start) && hhmm(s.end_time) >= hhmm(end));
  }

  // "Mon 18:00-22:00 · Sat 09:00-12:00"   (or "Not set")
  function summary(slots) {
    if (!slots || !slots.length) return '';
    return slots.map((s) => `${s.day_of_week.slice(0, 3)} ${hhmm(s.start_time)}-${hhmm(s.end_time)}`).join(' · ');
  }

  function row(slot = { day_of_week: 'Monday', start_time: '18:00', end_time: '21:00' }) {
    const days = DAYS.map((d) => `<option${d === slot.day_of_week ? ' selected' : ''}>${d}</option>`).join('');
    return `
      <div class="avail-row" style="display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap">
        <select data-field="day" aria-label="Day" style="max-width:160px">${days}</select>
        <input type="time" data-field="start" aria-label="From" value="${esc(hhmm(slot.start_time))}" required style="max-width:130px">
        <span class="muted">to</span>
        <input type="time" data-field="end" aria-label="To" value="${esc(hhmm(slot.end_time))}" required style="max-width:130px">
        <button type="button" class="btn small outline" data-avail="remove" aria-label="Remove this time">Remove</button>
      </div>`;
  }

  // The editor: one row per window, plus "Add a time"
  function html(slots) {
    return `
      <div data-avail="rows">${(slots || []).map(row).join('')}</div>
      <p class="muted" data-avail="empty" ${slots && slots.length ? 'hidden' : ''}>No times yet. Add the days and times you can teach.</p>
      <button type="button" class="btn small outline" data-avail="add">+ Add a time</button>`;
  }

  // Wire up Add / Remove inside `root` (call once per page; uses event delegation)
  function attach(root) {
    root.addEventListener('click', (event) => {
      const button = event.target.closest('[data-avail]');
      if (!button) return;
      const rows = root.querySelector('[data-avail="rows"]');
      if (!rows) return;
      if (button.dataset.avail === 'add') {
        // a new row starts on the day after the last one
        const last = rows.querySelector('.avail-row:last-child [data-field="day"]');
        const next = last ? DAYS[(DAYS.indexOf(last.value) + 1) % 7] : 'Monday';
        rows.insertAdjacentHTML('beforeend', row({ day_of_week: next, start_time: '18:00', end_time: '21:00' }));
      } else if (button.dataset.avail === 'remove') {
        button.closest('.avail-row').remove();
      } else {
        return;
      }
      root.querySelector('[data-avail="empty"]').hidden = rows.children.length > 0;
    });
  }

  // The rows as [{ day_of_week, start_time, end_time }]
  function read(root) {
    return [...root.querySelectorAll('.avail-row')].map((r) => ({
      day_of_week: r.querySelector('[data-field="day"]').value,
      start_time: r.querySelector('[data-field="start"]').value,
      end_time: r.querySelector('[data-field="end"]').value,
    }));
  }

  // Warning box listing the classes a change would leave uncovered, with "Save anyway"
  function conflictBox(conflicts) {
    const items = conflicts.map((c) =>
      `<li>${esc(c.name)} · ${esc(c.centre)} · ${esc(c.day_of_week)} ${esc(hhmm(c.start_time))}-${esc(hhmm(c.end_time))}</li>`).join('');
    return `
      <div class="notice warn" style="margin-top:12px">
        <b>Warning: this change conflicts with ${conflicts.length} scheduled class${conflicts.length === 1 ? '' : 'es'}.</b>
        The instructor would no longer be available for:
        <ul style="margin:8px 0 8px 18px">${items}</ul>
        Save anyway and reassign these classes later, or change the times.
        <div style="margin-top:8px;display:flex;gap:8px">
          <button type="button" class="btn small" data-avail="confirm">Save anyway</button>
          <button type="button" class="btn small outline" data-avail="dismiss">Change the times</button>
        </div>
      </div>`;
  }

  return { DAYS, covers, summary, html, attach, read, conflictBox };
})();
