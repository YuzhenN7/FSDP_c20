'use strict';
// SCRUM-7: use existing centres, venues, instructors, students and classes tables.
const db = require('../config/db');

const DOJO_SELECT = `
  SELECT c.id, c.name, c.address, c.region, c.condition, c.is_active,
         (SELECT COUNT(*)::int FROM instructors i WHERE i.centre_id = c.id) AS instructor_count,
         (SELECT COUNT(*)::int FROM students s WHERE s.centre_id = c.id) AS student_count,
         (SELECT COUNT(*)::int FROM classes cl WHERE cl.centre_id = c.id) AS class_count
    FROM centres c`;

async function listDojos() {
  return (await db.query(`${DOJO_SELECT} ORDER BY c.name`)).rows;
}
async function getDojo(id) {
  return (await db.query(`${DOJO_SELECT} WHERE c.id = $1`, [id])).rows[0] || null;
}
async function duplicateDojo(name, excludeId = null) {
  return (await db.query(
    `SELECT id FROM centres WHERE LOWER(TRIM(name)) = LOWER($1) AND ($2::int IS NULL OR id <> $2) LIMIT 1`,
    [name, excludeId]
  )).rows[0] || null;
}
async function createDojo({ name, address, region, condition }) {
  const { rows } = await db.query(
    `INSERT INTO centres (name, address, region, condition, is_active)
     VALUES ($1, $2, $3, $4, TRUE) RETURNING id`, [name, address, region, condition]
  );
  return getDojo(rows[0].id);
}
async function updateDojo(id, { name, address, region, condition }) {
  const { rows } = await db.query(
    `UPDATE centres SET name=$2, address=$3, region=$4, condition=$5 WHERE id=$1 RETURNING id`,
    [id, name, address, region, condition]
  );
  return rows.length ? getDojo(id) : null;
}
async function setDojoActive(id, isActive) {
  const { rows } = await db.query('UPDATE centres SET is_active=$2 WHERE id=$1 RETURNING id', [id, isActive]);
  return rows.length ? getDojo(id) : null;
}
async function listInstructors(centreId) {
  return (await db.query(
    'SELECT id, name, email FROM instructors WHERE centre_id=$1 ORDER BY name', [centreId]
  )).rows;
}
async function listVenues(centreId) {
  return (await db.query(
    `SELECT v.id, v.centre_id, v.name, v.is_active,
            (SELECT COUNT(*)::int FROM classes cl WHERE cl.venue_id=v.id) AS class_count
       FROM venues v WHERE v.centre_id=$1 ORDER BY v.name`, [centreId]
  )).rows;
}
async function getVenue(centreId, venueId) {
  return (await db.query(
    `SELECT id, centre_id, name, is_active FROM venues WHERE centre_id=$1 AND id=$2`, [centreId, venueId]
  )).rows[0] || null;
}
async function duplicateVenue(centreId, name, excludeId = null) {
  return (await db.query(
    `SELECT id FROM venues WHERE centre_id=$1 AND LOWER(TRIM(name))=LOWER($2)
       AND ($3::int IS NULL OR id<>$3) LIMIT 1`, [centreId, name, excludeId]
  )).rows[0] || null;
}
async function createVenue(centreId, name) {
  const { rows } = await db.query(
    'INSERT INTO venues (centre_id, name, is_active) VALUES ($1, $2, TRUE) RETURNING id', [centreId, name]
  );
  return getVenue(centreId, rows[0].id);
}
async function updateVenue(centreId, venueId, name) {
  const { rows } = await db.query(
    'UPDATE venues SET name=$3 WHERE centre_id=$1 AND id=$2 RETURNING id', [centreId, venueId, name]
  );
  return rows.length ? getVenue(centreId, venueId) : null;
}
async function setVenueActive(centreId, venueId, isActive) {
  const { rows } = await db.query(
    'UPDATE venues SET is_active=$3 WHERE centre_id=$1 AND id=$2 RETURNING id',
    [centreId, venueId, isActive]
  );
  return rows.length ? getVenue(centreId, venueId) : null;
}
async function listWeeklyClasses(centreId) {
  return (await db.query(
    `SELECT cl.id, cl.name AS class_type, cl.day_of_week,
            cl.start_time, cl.end_time, v.name AS venue, i.name AS instructor
       FROM classes cl
       LEFT JOIN venues v ON v.id=cl.venue_id
       LEFT JOIN instructors i ON i.id=cl.instructor_id
      WHERE cl.centre_id=$1
      ORDER BY CASE cl.day_of_week
                 WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3
                 WHEN 'Thursday' THEN 4 WHEN 'Friday' THEN 5 WHEN 'Saturday' THEN 6
                 WHEN 'Sunday' THEN 7 ELSE 8 END, cl.start_time, cl.name`, [centreId]
  )).rows;
}
async function getDojoDetail(id) {
  const dojo = await getDojo(id);
  if (!dojo) return null;
  const [instructors, venues, weekly_classes] = await Promise.all([
    listInstructors(id), listVenues(id), listWeeklyClasses(id)
  ]);
  return { ...dojo, instructors, venues, weekly_classes };
}
module.exports = { listDojos, getDojo, getDojoDetail, duplicateDojo, createDojo, updateDojo,
  setDojoActive, getVenue, duplicateVenue, createVenue, updateVenue, setVenueActive };
