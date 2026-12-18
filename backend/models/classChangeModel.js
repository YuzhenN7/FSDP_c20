'use strict';
const db = require('../config/db');
async function listOptions() {
  const { rows } = await db.query(
    `SELECT cl.id, cl.name, cl.day_of_week, cl.start_time::text AS start_time,
            cl.end_time::text AS end_time, c.name AS dojo
       FROM classes cl JOIN centres c ON c.id = cl.centre_id
      ORDER BY c.name, cl.name, cl.day_of_week`);
  return rows;
}
async function getClass(id) {
  const { rows } = await db.query(
    'SELECT id, name, day_of_week, start_time::text AS start_time, end_time::text AS end_time FROM classes WHERE id = $1', [id]);
  return rows[0] || null;
}
async function listChanges() {
  const { rows } = await db.query(
    `SELECT x.id, x.class_id, x.original_date::text AS original_date, x.status,
            x.new_date::text AS new_date, x.new_start_time::text AS new_start_time,
            x.new_end_time::text AS new_end_time, x.reason,
            cl.name AS class_type, c.name AS dojo
       FROM class_schedule_changes x JOIN classes cl ON cl.id = x.class_id
       JOIN centres c ON c.id = cl.centre_id
      ORDER BY x.original_date DESC, x.id DESC LIMIT 100`);
  return rows;
}
async function saveChange(c) {
  const { rows } = await db.query(
    `INSERT INTO class_schedule_changes
       (class_id, original_date, status, new_date, new_start_time, new_end_time, reason)
     VALUES ($1,$2::date,$3,$4::date,$5::time,$6::time,$7)
     ON CONFLICT (class_id, original_date) DO UPDATE SET
       status = EXCLUDED.status, new_date = EXCLUDED.new_date,
       new_start_time = EXCLUDED.new_start_time, new_end_time = EXCLUDED.new_end_time,
       reason = EXCLUDED.reason
     RETURNING id, class_id, original_date::text AS original_date, status,
       new_date::text AS new_date, new_start_time::text AS new_start_time,
       new_end_time::text AS new_end_time, reason`,
    [c.class_id, c.original_date, c.status, c.new_date,
      c.new_start_time, c.new_end_time, c.reason]);
  return rows[0];
}
async function removeChange(id) {
  const { rows } = await db.query('DELETE FROM class_schedule_changes WHERE id = $1 RETURNING id', [id]);
  return Boolean(rows.length);
}
module.exports = { listOptions, getClass, listChanges, saveChange, removeChange };
