// SCRUM-20: student timetable UI. Uses shared api.js and ui.js.
(() => {
  const $ = (id) => document.getElementById(id);
  const monday = (date) => {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const weekday = d.getDay();
    d.setDate(d.getDate() - (weekday === 0 ? 6 : weekday - 1));
    return d;
  };
  const dateIso = (date) => [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
  const shiftWeek = (days) => { const d = new Date(week); d.setDate(d.getDate()+days); week=monday(d); load(); };
  const prettyDate = (iso, opts={day:'numeric',month:'short'}) => new Date(iso+'T12:00:00').toLocaleDateString('en-SG',opts);
  const prettyTime = (value) => {
    if (!value) return '-';
    const [h,m] = String(value).split(':').map(Number);
    return `${h%12 || 12}:${String(m).padStart(2,'0')} ${h<12?'AM':'PM'}`;
  };
  let week = monday(new Date());
  let knownTypes = [];

  function renderSession(s) {
    const date = new Date(s.class_date+'T12:00:00');
    const weekDay = date.toLocaleDateString('en-SG',{weekday:'short'});
    const note = s.status === 'rescheduled'
      ? `Moved from ${prettyDate(s.original_date,{day:'numeric',month:'short',year:'numeric'})}` +
        (s.new_date !== s.class_date ? ` to ${prettyDate(s.new_date,{day:'numeric',month:'short',year:'numeric'})}` : '')
      : s.reason || '';
    const memo = [note, s.status === 'rescheduled' ? s.reason : null].filter(Boolean).join(' · ');
    return `<article class="timetable-session ${esc(s.status)}">
      <div class="timetable-date">${esc(weekDay)}<span>${esc(prettyDate(s.class_date))}</span></div>
      <div>
        <div class="timetable-title-row"><strong>${esc(s.class_type)}</strong><span class="timetable-badge ${esc(s.status)}">${esc(s.status[0].toUpperCase()+s.status.slice(1))}</span></div>
        <div class="timetable-details"><span>◷ ${esc(prettyTime(s.start_time))} – ${esc(prettyTime(s.end_time))}</span>
        <span>⌖ ${esc(s.venue)}</span><span>Instructor: ${esc(s.instructor)}</span></div>
        ${memo ? `<div class="timetable-note">${esc(memo)}</div>` : ''}
      </div></article>`;
  }

  async function load() {
    $('timetable-error').hidden = true;
    $('timetable-list').textContent = 'Loading classes…';
    const end = new Date(week); end.setDate(end.getDate()+6);
    $('week-range').textContent = `${prettyDate(dateIso(week))} – ${prettyDate(dateIso(end),{day:'numeric',month:'short',year:'numeric'})}`;
    try {
      const search = new URLSearchParams({week:dateIso(week)});
      if ($('class-type-filter').value) search.set('type',$('class-type-filter').value);
      const response = await api.get('/student/timetable?' + search.toString());
      $('principal-dojo').textContent = response.dojo || 'Not assigned';
      const selected = $('class-type-filter').value;
      const available = response.types || [];
      if (available.join('|') !== knownTypes.join('|')) {
        knownTypes = [...available];
        $('class-type-filter').innerHTML = '<option value="">All classes</option>' + available.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('');
        $('class-type-filter').value = available.includes(selected) ? selected : '';
      }
      if (response.no_dojo) {
        $('timetable-list').innerHTML='<div class="timetable-empty">You have no principal dojo assigned. Contact headquarters to update your profile.</div>';
      } else if (!response.classes.length) {
        $('timetable-list').innerHTML='<div class="timetable-empty">No classes found for this week and filter.</div>';
      } else {
        $('timetable-list').innerHTML = response.classes.map(renderSession).join('');
      }
    } catch(err) {
      $('timetable-list').textContent = '';
      $('timetable-error').textContent = err.message;
      $('timetable-error').hidden = false;
    }
  }
  $('previous-week').addEventListener('click',()=>shiftWeek(-7));
  $('next-week').addEventListener('click',()=>shiftWeek(7));
  $('current-week').addEventListener('click',()=>{week=monday(new Date());load();});
  $('class-type-filter').addEventListener('change',load);
  load();
})();
