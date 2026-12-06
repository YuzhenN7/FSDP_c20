/* SCRUM-7: Admin dojo directory + detail + non-destructive venue management.
 * Uses existing api.js, ui.js (esc/formatTime), and layout.js.
 */
(() => {
  const $ = (selector) => document.querySelector(selector);
  const state = { dojos: [], selectedId: null, detail: null, editDojoId: null, editVenueId: null };
  const message = (text, error = false) => {
    const el = $('#s2-message');
    el.hidden = false;
    el.textContent = text;
    el.classList.toggle('error', error);
  };
  const apiPatch = (path, body) => api.request('PATCH', path, body);
  const statusBadge = (active) => `<span class="s2-tag ${active ? 'yes' : 'no'}">${active ? 'Active' : 'Inactive'}</span>`;

  function shownDojos() {
    const text = $('#dojo-search').value.trim().toLowerCase();
    const region = $('#dojo-region').value;
    const status = $('#dojo-status').value;
    return state.dojos.filter(d =>
      `${d.name} ${d.address || ''}`.toLowerCase().includes(text) &&
      (!region || d.region === region) &&
      (!status || d.is_active === (status === 'active')));
  }
  function drawList() {
    const rows = shownDojos();
    $('#dojo-list').innerHTML = rows.length ? rows.map(d => `
      <button type="button" class="s2-dojo" data-open-dojo="${Number(d.id)}"
        aria-pressed="${d.id === state.selectedId}">
        <span class="s2-icon" aria-hidden="true">⌂</span>
        <span class="s2-flex"><span class="s2-name">${esc(d.name)}</span>
          <span class="s2-info" style="display:block">${Number(d.instructor_count)} instructors · ${Number(d.student_count)} students</span></span>
        ${statusBadge(d.is_active)} <span aria-hidden="true">›</span>
      </button>`).join('') : '<p class="s2-empty">No dojos match your search.</p>';
  }
  function personLines(rows) {
    return rows.length ? rows.map(p => `<div class="s2-person"><span>${esc(p.name)}<small>${esc(p.email || '')}</small></span></div>`).join('')
      : '<p class="s2-empty">No instructors recorded for this dojo.</p>';
  }
  function venueLines(rows) {
    return rows.length ? rows.map(v => `
      <div class="s2-venue"><div><strong>${esc(v.name)}</strong><small>${Number(v.class_count)} linked classes · ${v.is_active ? 'Active' : 'Inactive'}</small></div>
      <div class="s2-actions" style="margin:0"><button class="btn outline small" type="button" data-edit-venue="${Number(v.id)}">Edit</button>
      <button class="btn outline small" type="button" data-toggle-venue="${Number(v.id)}">${v.is_active ? 'Deactivate' : 'Reactivate'}</button></div></div>`).join('')
      : '<p class="s2-empty">No venues have been added yet.</p>';
  }
  function timetable(rows) {
    if (!rows.length) return '<p class="s2-empty">No weekly classes are scheduled at this dojo.</p>';
    return `<div class="s2-tablewrap"><table class="s2-table"><thead><tr>
      <th>Day</th><th>Time</th><th>Class type</th><th>Venue</th><th>Instructor</th>
      </tr></thead><tbody>${rows.map(c => `<tr><td>${esc(c.day_of_week || '-')}</td>
      <td>${esc(formatTime(c.start_time))}–${esc(formatTime(c.end_time))}</td>
      <td>${esc(c.class_type || '-')}</td><td>${esc(c.venue || 'Unassigned')}</td>
      <td>${esc(c.instructor || 'Unassigned')}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function drawDetail() {
    const el = $('#dojo-detail'), d = state.detail;
    if (!d) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `
      <div class="s2-row"><div><h2>${esc(d.name)}</h2><p class="s2-minor">${esc(d.address || 'Address not set')} · ${esc(d.region || 'No region')}</p></div>${statusBadge(d.is_active)}</div>
      <div class="s2-actions"><button type="button" class="btn outline" id="edit-dojo">Edit dojo</button>
      <button type="button" class="btn outline" id="toggle-dojo">${d.is_active ? 'Deactivate dojo' : 'Reactivate dojo'}</button></div>
      <div class="s2-statgrid">
        <div class="s2-stat"><small>Instructors</small><strong>${Number(d.instructor_count)}</strong></div>
        <div class="s2-stat"><small>Students</small><strong>${Number(d.student_count)}</strong></div>
        <div class="s2-stat"><small>Weekly classes</small><strong>${Number(d.class_count)}</strong></div>
      </div>
      <div class="s2-subsection"><h3>Instructors</h3>${personLines(d.instructors)}</div>
      <div class="s2-subsection"><div class="s2-row"><h3>Venues (${d.venues.length})</h3><button type="button" class="btn outline small" id="add-venue">+ Add venue</button></div>${venueLines(d.venues)}</div>
      <div class="s2-subsection"><h3>Weekly class timetable</h3>${timetable(d.weekly_classes)}</div>`;
  }
  async function refreshList(preferId = state.selectedId) {
    state.dojos = await api.get('/dojos');
    state.selectedId = preferId && state.dojos.some(d => Number(d.id) === Number(preferId)) ? Number(preferId) : null;
    state.detail = null;
    drawList(); drawDetail();
    if (state.selectedId) await selectDojo(state.selectedId);
  }
  async function selectDojo(id) {
    state.selectedId = Number(id);
    drawList();
    try {
      const detail = await api.get(`/dojos/${state.selectedId}`);
      if (Number(detail.id) !== state.selectedId) return;
      state.detail = detail;
      drawDetail();
    } catch (err) { message(err.message, true); }
  }
  function openDojoForm(edit = false) {
    const d = edit ? state.detail : null;
    state.editDojoId = d ? Number(d.id) : null;
    const form = $('#dojo-form'); form.reset();
    $('#dojo-dialog-title').textContent = d ? 'Edit dojo' : 'Add dojo';
    $('#dojo-form-error').hidden = true;
    if (d) for (const name of ['name', 'address', 'region', 'condition']) form.elements.namedItem(name).value = d[name] || (name === 'condition' ? 'Open' : '');
    $('#dojo-dialog').showModal();
  }
  function openVenueForm(venue = null) {
    state.editVenueId = venue ? Number(venue.id) : null;
    const form = $('#venue-form'); form.reset();
    $('#venue-dialog-title').textContent = venue ? 'Edit venue' : 'Add venue';
    $('#venue-for-dojo').textContent = state.detail?.name || '';
    $('#venue-form-error').hidden = true;
    if (venue) form.elements.namedItem('name').value = venue.name;
    $('#venue-dialog').showModal();
  }
  $('#add-dojo').addEventListener('click', () => openDojoForm());
  for (const id of ['dojo-search', 'dojo-region', 'dojo-status']) $("#" + id).addEventListener(id === 'dojo-search' ? 'input' : 'change', drawList);
  $('#dojo-list').addEventListener('click', e => {
    const row = e.target.closest('[data-open-dojo]');
    if (row) selectDojo(row.dataset.openDojo);
  });
  $('#dojo-detail').addEventListener('click', async (e) => {
    const d = state.detail;
    if (!d) return;
    if (e.target.closest('#edit-dojo')) return openDojoForm(true);
    if (e.target.closest('#add-venue')) return openVenueForm();
    if (e.target.closest('#toggle-dojo')) {
      const active = !d.is_active;
      if (!confirm(`${active ? 'Reactivate' : 'Deactivate'} ${d.name}? Existing records will be retained.`)) return;
      try { await apiPatch(`/dojos/${d.id}/status`, { is_active: active }); message('Dojo status updated.'); await refreshList(d.id); }
      catch (err) { message(err.message, true); }
      return;
    }
    const edit = e.target.closest('[data-edit-venue]');
    if (edit) return openVenueForm(d.venues.find(v => Number(v.id) === Number(edit.dataset.editVenue)));
    const toggle = e.target.closest('[data-toggle-venue]');
    if (toggle) {
      const venue = d.venues.find(v => Number(v.id) === Number(toggle.dataset.toggleVenue));
      if (!venue) return;
      const active = !venue.is_active;
      if (!confirm(`${active ? 'Reactivate' : 'Deactivate'} ${venue.name}? Linked classes will be kept.`)) return;
      try { await apiPatch(`/dojos/${d.id}/venues/${venue.id}/status`, { is_active: active }); message('Venue status updated.'); await refreshList(d.id); }
      catch (err) { message(err.message, true); }
    }
  });
  $('#dojo-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget;
    const payload = Object.fromEntries(new FormData(f).entries());
    $('#dojo-save').disabled = true;
    try {
      const d = state.editDojoId ? await api.put(`/dojos/${state.editDojoId}`, payload) : await api.post('/dojos', payload);
      $('#dojo-dialog').close(); message(state.editDojoId ? 'Dojo updated.' : 'Dojo created.');
      await refreshList(d.id);
    } catch (err) { $('#dojo-form-error').textContent = err.message; $('#dojo-form-error').hidden = false; }
    finally { $('#dojo-save').disabled = false; }
  });
  $('#venue-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.currentTarget, dojoId = state.detail?.id;
    if (!dojoId) return;
    $('#venue-save').disabled = true;
    try {
      const payload = { name: f.elements.namedItem('name').value.trim() };
      if (state.editVenueId) await api.put(`/dojos/${dojoId}/venues/${state.editVenueId}`, payload);
      else await api.post(`/dojos/${dojoId}/venues`, payload);
      $('#venue-dialog').close(); message(state.editVenueId ? 'Venue updated.' : 'Venue created.');
      await refreshList(dojoId);
    } catch (err) { $('#venue-form-error').textContent = err.message; $('#venue-form-error').hidden = false; }
    finally { $('#venue-save').disabled = false; }
  });
  document.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', () => {
    $(`#${btn.dataset.close}-dialog`).close();
  }));
  refreshList().catch(err => message(err.message, true));
})();
