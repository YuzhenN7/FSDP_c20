// Student: My belt page (SCRUM-22) - current belt, next grading, grading history.
// API: GET /student/belt  ->  { current: {...}, history: [...] }   (only the logged-in student's own data)

function setText(id, text) {
  document.getElementById(id).textContent = text;
}

function renderCurrent(current) {
  if (!current || !current.name) {
    setText('current', 'No belt yet');
    setText('current-detail', 'You start as Mukyu (white belt) until your first grading.');
    setText('next', '-');
    setText('next-detail', 'Ask your dojo about your first grading.');
    return;
  }
  setText('current', current.name);
  const ladder = current.track === 'junior' ? 'Children\'s ladder' : 'Adult ladder';
  setText('current-detail', ladder + (current.since ? ' · since ' + formatDate(current.since) : ''));

  if (current.next_belt) {
    setText('next', current.next_belt);
    setText('next-detail', current.next_grading_fee != null
      ? 'Grading fee $' + Number(current.next_grading_fee).toFixed(2)
      : '');
  } else {
    setText('next', 'Top of ladder');
    setText('next-detail', 'You are on the highest belt of this ladder.');
  }
}

function promotionText(g) {
  if (g.result !== 'pass') return '<span class="muted">No change</span>';
  if (g.from_belt) return esc(g.from_belt) + ' &rarr; <b>' + esc(g.to_belt) + '</b>';
  return 'Promoted to <b>' + esc(g.to_belt) + '</b>';
}

function sessionText(g) {
  if (!g.session_name) return '<span class="muted">-</span>';
  return esc(g.session_name) + (g.dojo ? '<div class="muted" style="font-size:12px">' + esc(g.dojo) + '</div>' : '');
}

function renderHistory(history) {
  const passed = history.filter((g) => g.result === 'pass').length;
  setText('taken', history.length);
  setText('taken-detail', history.length ? passed + ' passed · ' + (history.length - passed) + ' not passed' : 'No gradings yet');

  if (!history.length) {
    document.getElementById('history').innerHTML =
      '<p class="muted">No gradings yet. Your results will appear here after your first grading.</p>';
    return;
  }
  renderTable('#history', [
    { label: 'Date', render: (g) => esc(formatDate(g.graded_on)) },
    { label: 'Graded for', key: 'belt' },
    { label: 'Result', render: (g) => statusBadge(g.result) + (g.corrected ? ' <span class="muted" style="font-size:12px">(corrected)</span>' : '') },
    { label: 'Promotion', render: promotionText },
    { label: 'Session', render: sessionText },
    { label: 'Certificate', render: (g) => g.certificate_no ? esc(g.certificate_no) : '<span class="muted">-</span>' },
    { label: 'Notes', render: (g) => g.notes ? esc(g.notes) : '<span class="muted">-</span>' },
  ], history);
}

(async () => {
  try {
    const data = await api.get('/student/belt');
    renderCurrent(data.current);
    renderHistory(data.history);
  } catch (err) {
    showError('#history', err);
  }
})();