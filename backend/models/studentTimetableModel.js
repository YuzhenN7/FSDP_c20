'use strict';
// SCRUM-20: only retrieve classes from the authenticated student's principal dojo.
const db = require('../config/db');
const { buildTimetable } = require('../utils/timetableBuilder');

async function getTimetable(studentId, weekStart, type = '') {
  const { rows: students } = await db.query(
    `SELECT s.centre_id, c.name AS dojo
       FROM students s LEFT JOIN centres c ON c.id = s.centre_id
      WHERE s.id = $1`, [studentId]);
  const student = students[0];
  if (!student) return null;
  if (!student.centre_id) {
    return { dojo: null, week_start: weekStart, week_end: '', types: [], classes: [], no_dojo: true };
  }
  const { rows: classes } = await db.query(
    `SELECT cl.id, cl.name, cl.day_of_week, cl.start_time::text AS start_time,
            cl.end_time::text AS end_time, c.name AS dojo,
            v.name AS venue, i.name AS instructor,
            t.start_date::text AS term_start, t.end_date::text AS term_end
       FROM classes cl
       JOIN centres c ON c.id = cl.centre_id
       LEFT JOIN venues v ON v.id = cl.venue_id
       LEFT JOIN instructors i ON i.id = cl.instructor_id
       LEFT JOIN term_class_schedule tc ON tc.class_id = cl.id
       LEFT JOIN terms t ON t.id = tc.term_id
      WHERE cl.centre_id = $1
      ORDER BY cl.name, cl.id`, [student.centre_id]);
  const { rows: holidays } = await db.query(
    `SELECT holiday_date::text AS holiday_date, name FROM public_holidays
      WHERE holiday_date BETWEEN $1::date AND ($1::date + 6)`, [weekStart]);
  const { rows: changes } = await db.query(
    `SELECT x.class_id, x.original_date::text AS original_date, x.status,
            x.new_date::text AS new_date, x.new_start_time::text AS new_start_time,
            x.new_end_time::text AS new_end_time, x.reason
       FROM class_schedule_changes x JOIN classes cl ON cl.id = x.class_id
      WHERE cl.centre_id = $1
        AND (x.original_date BETWEEN $2::date AND ($2::date + 6)
          OR x.new_date BETWEEN $2::date AND ($2::date + 6))`, [student.centre_id, weekStart]);
  return { dojo: student.dojo, no_dojo: false,
    ...buildTimetable({ weekStart, classes, holidays, changes, type }) };
}
module.exports = { getTimetable };
