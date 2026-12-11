// INSTRUCTORS - MODEL (SCRUM-16): weekly availability and instructor logins.
//
// Availability = weekly windows when an instructor can teach, e.g. Tuesday 18:00-22:00.
// An instructor is AVAILABLE for a class when one window on the class's day covers the whole class.
// A CONFLICT = a class the instructor already teaches that none of their windows covers
// (shown to the admin as a warning; it happens when availability is changed after the class was scheduled).
const db = require('../config/db');

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hhmm = (t) => String(t).slice(0, 5);   // '18:00:00' -> '18:00'

// Does one of these windows cover the whole class? (times as 'HH:MM' or 'HH:MM:SS')
function covers(slots, day, start, end) {
  return slots.some((s) => s.day_of_week === day && hhmm(s.start_time) <= hhmm(start) && hhmm(s.end_time) >= hhmm(end));
}

// The classes of this instructor that the given windows do NOT cover
function uncoveredClasses(classes, slots) {
  return classes.filter((c) => c.day_of_week && c.start_time && !covers(slots, c.day_of_week, c.start_time, c.end_time));
}

async function getSlots(instructorId, q = db.query) {
  const { rows } = await q(
    `SELECT id, day_of_week, to_char(start_time, 'HH24:MI') AS start_time, to_char(end_time, 'HH24:MI') AS end_time, updated_at
     FROM instructor_availability WHERE instructor_id = $1
     ORDER BY array_position(ARRAY['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'], day_of_week), start_time`,
    [instructorId]
  );
  return rows;
}

// Every class this instructor teaches (at any centre)
async function getClasses(instructorId) {
  const { rows } = await db.query(
    `SELECT cl.id, cl.name, cl.day_of_week, to_char(cl.start_time, 'HH24:MI') AS start_time,
            to_char(cl.end_time, 'HH24:MI') AS end_time, c.name AS centre, v.name AS venue
     FROM classes cl
     JOIN centres c ON c.id = cl.centre_id
     LEFT JOIN venues v ON v.id = cl.venue_id
     WHERE cl.instructor_id = $1
     ORDER BY array_position(ARRAY['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'], cl.day_of_week), cl.start_time`,
    [instructorId]
  );
  return rows;
}

// One instructor with centre and login (undefined if not found)
async function getInstructor(id) {
  const { rows } = await db.query(
    `SELECT i.id, i.name, i.email, i.centre_id, c.name AS centre, i.user_id, u.email AS login_email
     FROM instructors i
     LEFT JOIN centres c ON c.id = i.centre_id
     LEFT JOIN users u ON u.id = i.user_id
     WHERE i.id = $1`,
    [id]
  );
  return rows[0];
}

// The instructor record of a logged-in instructor user (undefined if none)
async function getByUserId(userId) {
  const { rows } = await db.query('SELECT id FROM instructors WHERE user_id = $1', [userId]);
  return rows[0] ? getInstructor(rows[0].id) : undefined;
}

// One instructor with their windows, classes and conflicts
async function getDetail(id) {
  const instructor = await getInstructor(id);
  if (!instructor) return undefined;
  const slots = await getSlots(id);
  const classes = await getClasses(id);
  return { ...instructor, has_login: !!instructor.user_id, slots, classes, conflicts: uncoveredClasses(classes, slots) };
}

// Every instructor with windows, classes and conflicts (admin's availability tab and class form)
async function listAll() {
  const { rows: people } = await db.query(
    `SELECT i.id, i.name, i.email, i.centre_id, c.name AS centre, i.user_id, u.email AS login_email
     FROM instructors i
     LEFT JOIN centres c ON c.id = i.centre_id
     LEFT JOIN users u ON u.id = i.user_id
     ORDER BY i.name`
  );
  const { rows: slots } = await db.query(
    `SELECT instructor_id, day_of_week, to_char(start_time, 'HH24:MI') AS start_time, to_char(end_time, 'HH24:MI') AS end_time
     FROM instructor_availability
     ORDER BY array_position(ARRAY['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'], day_of_week), start_time`
  );
  const { rows: classes } = await db.query(
    `SELECT cl.id, cl.instructor_id, cl.name, cl.day_of_week, to_char(cl.start_time, 'HH24:MI') AS start_time,
            to_char(cl.end_time, 'HH24:MI') AS end_time, c.name AS centre
     FROM classes cl JOIN centres c ON c.id = cl.centre_id
     WHERE cl.instructor_id IS NOT NULL`
  );
  return people.map((p) => {
    const mySlots = slots.filter((s) => s.instructor_id === p.id).map(({ instructor_id, ...s }) => s);
    const myClasses = classes.filter((c) => c.instructor_id === p.id).map(({ instructor_id, ...c }) => c);
    return { ...p, has_login: !!p.user_id, slots: mySlots, classes: myClasses, conflicts: uncoveredClasses(myClasses, mySlots) };
  });
}

// Replace ALL windows of an instructor with `slots` [{ day_of_week, start_time, end_time }]
async function replaceSlots(instructorId, slots, userId) {
  return db.transaction(async (q) => {
    await q('DELETE FROM instructor_availability WHERE instructor_id = $1', [instructorId]);
    for (const s of slots) {
      await q(
        `INSERT INTO instructor_availability (instructor_id, day_of_week, start_time, end_time, updated_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [instructorId, s.day_of_week, s.start_time, s.end_time, userId]
      );
    }
  });
}

// Is this instructor free to teach at this day and time?
async function isAvailable(instructorId, day, start, end) {
  return covers(await getSlots(instructorId), day, start, end);
}

// Create a login (role 'instructor') and link it to the instructor. Returns false if the email is taken.
async function createLogin(instructorId, name, email, passwordHash) {
  return db.transaction(async (q) => {
    const taken = await q('SELECT 1 FROM users WHERE LOWER(email) = LOWER($1)', [email]);
    if (taken.rows.length) return false;
    const user = await q(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'instructor') RETURNING id`,
      [name, email, passwordHash]
    );
    await q('UPDATE instructors SET user_id = $2 WHERE id = $1', [instructorId, user.rows[0].id]);
    return true;
  });
}

// After sample data is loaded (local database / db:reload): starting availability from current classes,
// and the demo login instructor@shinjukai.test / Instructor123!  (same steps as migration 010)
async function seedStarterData() {
  await db.query(
    `INSERT INTO instructor_availability (instructor_id, day_of_week, start_time, end_time)
     SELECT DISTINCT cl.instructor_id, cl.day_of_week, cl.start_time, cl.end_time
     FROM classes cl
     WHERE cl.instructor_id IS NOT NULL
       AND cl.day_of_week IN ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')
       AND cl.start_time IS NOT NULL AND cl.end_time > cl.start_time
       AND NOT EXISTS (SELECT 1 FROM instructor_availability)`
  );
  await db.query(
    `INSERT INTO users (name, email, password_hash, role)
     SELECT (SELECT name FROM instructors ORDER BY id LIMIT 1), 'instructor@shinjukai.test', '$2a$10$Fdl/BdLGIY.t6uc1j8yahuAzRv7d8c4fDOHpN0C1b41dYiFPCeH/2', 'instructor'
     WHERE EXISTS (SELECT 1 FROM instructors)
     ON CONFLICT (email) DO NOTHING`
  );
  await db.query(
    `UPDATE instructors SET user_id = u.id
     FROM users u
     WHERE u.email = 'instructor@shinjukai.test' AND u.role = 'instructor'
       AND instructors.id = (SELECT MIN(id) FROM instructors)
       AND NOT EXISTS (SELECT 1 FROM instructors WHERE user_id IS NOT NULL)`
  );
}

module.exports = {
  DAYS, covers, uncoveredClasses,
  getSlots, getClasses, getInstructor, getByUserId, getDetail, listAll,
  replaceSlots, isAvailable, createLogin, seedStarterData,
};
