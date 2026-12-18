'use strict';
// SCRUM-20: pure functions, independently testable without a database.
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function parseDay(value) {
  if (typeof value !== 'string' || !ISO.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : d;
}
function dateText(d) { return d.toISOString().slice(0, 10); }
function addDays(d, n) { return new Date(d.getTime() + n * 86400000); }
function mondayOf(d) { const day = d.getUTCDay(); return addDays(d, -(day === 0 ? 6 : day - 1)); }
function inWeek(date, from, to) { return Boolean(date && date >= from && date <= to); }

function buildTimetable({ weekStart, classes, holidays, changes, type = '' }) {
  const start = parseDay(weekStart);
  if (!start || start.getUTCDay() !== 1) throw new Error('weekStart must be a valid Monday (YYYY-MM-DD).');
  const last = addDays(start, 6);
  const from = dateText(start), to = dateText(last);
  const holidayMap = new Map(holidays.map(h => [String(h.holiday_date).slice(0, 10), h.name]));
  const changeMap = new Map(changes.map(c => [`${c.class_id}|${String(c.original_date).slice(0, 10)}`, c]));

  // Multiple term links may return multiple rows for the same class. Group once.
  const byClass = new Map();
  for (const c of classes) {
    if (!byClass.has(c.id)) byClass.set(c.id, { ...c, termRanges: [] });
    if (c.term_start && c.term_end) {
      const item = byClass.get(c.id);
      const range = [String(c.term_start).slice(0, 10), String(c.term_end).slice(0, 10)];
      if (!item.termRanges.some(x => x[0] === range[0] && x[1] === range[1])) item.termRanges.push(range);
    }
  }
  const all = [...byClass.values()];
  const types = [...new Set(all.map(c => c.name).filter(Boolean))].sort((a,b) => a.localeCompare(b));
  const filtered = type ? all.filter(c => c.name.toLowerCase() === type.toLowerCase()) : all;
  const result = [];
  const handled = new Set();

  function row(c, date, status, change = null, reason = null, timeFrom = null, timeTo = null) {
    return {
      class_id: Number(c.id), class_type: c.name, class_date: date,
      start_time: timeFrom || c.start_time, end_time: timeTo || c.end_time,
      venue: c.venue || 'Not assigned', instructor: c.instructor || 'Not assigned',
      dojo: c.dojo, status, reason: reason || (change && change.reason) || null,
      original_date: change && change.status === 'rescheduled' ? String(change.original_date).slice(0,10) : null,
      new_date: change && change.status === 'rescheduled' ? String(change.new_date).slice(0,10) : null,
    };
  }
  for (const c of filtered) {
    for (let n = 0; n < 7; n++) {
      const d = addDays(start, n);
      if (WEEKDAYS[d.getUTCDay()] !== c.day_of_week) continue;
      const date = dateText(d);
      // If linked to term(s), only show the class during an assigned term.
      if (c.termRanges.length && !c.termRanges.some(([a,b]) => date >= a && date <= b)) continue;
      const k = `${c.id}|${date}`;
      const change = changeMap.get(k);
      if (change) {
        handled.add(k);
        if (change.status === 'cancelled') {
          result.push(row(c, date, 'cancelled', change));
        } else {
          const moved = String(change.new_date).slice(0,10);
          result.push(row(c, inWeek(moved,from,to) ? moved : date,
            'rescheduled', change, change.reason,
            change.new_start_time || null, change.new_end_time || null));
        }
      } else if (holidayMap.has(date)) {
        result.push(row(c, date, 'cancelled', null, `Public holiday: ${holidayMap.get(date)}`));
      } else {
        result.push(row(c, date, 'scheduled'));
      }
    }
  }

  // Handle classes moved *into* this week from an earlier/later week.
  for (const change of changes) {
    if (change.status !== 'rescheduled') continue;
    const original = String(change.original_date).slice(0,10);
    const moved = String(change.new_date).slice(0,10);
    const k = `${change.class_id}|${original}`;
    if (handled.has(k) || !inWeek(moved,from,to)) continue;
    const c = filtered.find(x => Number(x.id) === Number(change.class_id));
    if (!c) continue;
    result.push(row(c, moved, 'rescheduled', change, change.reason,
      change.new_start_time || null, change.new_end_time || null));
  }
  result.sort((a,b) => a.class_date.localeCompare(b.class_date)
    || String(a.start_time).localeCompare(String(b.start_time)) || a.class_type.localeCompare(b.class_type));
  return { week_start: from, week_end: to, types, classes: result };
}
module.exports = { parseDay, dateText, addDays, mondayOf, buildTimetable };
