// INSTRUCTORS - CONTROLLER (SCRUM-16): availability (admin and the instructor themself) and instructor logins.
const bcrypt = require('bcryptjs');
const instructorModel = require('../models/instructorModel');

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;   // "18:00"

// Checks the windows sent by the page. Returns { slots } or { error }.
function cleanSlots(input) {
  if (!Array.isArray(input)) return { error: 'Send the availability as a list of days and times.' };
  if (input.length > 50) return { error: 'Too many time windows.' };
  const slots = [];
  for (const raw of input) {
    const day = raw && raw.day_of_week;
    const start = String((raw && raw.start_time) || '').slice(0, 5);
    const end = String((raw && raw.end_time) || '').slice(0, 5);
    if (!instructorModel.DAYS.includes(day)) return { error: 'Choose a day for every row.' };
    if (!TIME.test(start) || !TIME.test(end)) return { error: `Enter a start and end time for ${day}.` };
    if (end <= start) return { error: `${day}: the end time must be after the start time.` };
    slots.push({ day_of_week: day, start_time: start, end_time: end });
  }
  // two windows on the same day must not overlap (keeps the list clear)
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i];
      const b = slots[j];
      if (a.day_of_week === b.day_of_week && a.start_time < b.end_time && b.start_time < a.end_time) {
        return { error: `${a.day_of_week} ${a.start_time}-${a.end_time} overlaps ${b.start_time}-${b.end_time}. Combine them into one window.` };
      }
    }
  }
  return { slots };
}

// '12' -> 12;  anything else -> null
const idParam = (value) => (/^[1-9]\d*$/.test(String(value)) ? Number(value) : null);

const describe = (c) => `"${c.name}" at ${c.centre} (${c.day_of_week} ${c.start_time} - ${c.end_time})`;

// Shared by the admin and the instructor: check, warn about conflicts, then save.
// A change that leaves a scheduled class uncovered needs { confirm: true } (the page shows a warning first).
async function saveAvailability(req, res, instructorId) {
  const { slots, error } = cleanSlots(req.body.slots);
  if (error) return res.status(400).json({ error });

  const classes = await instructorModel.getClasses(instructorId);
  const conflicts = instructorModel.uncoveredClasses(classes, slots);
  if (conflicts.length && req.body.confirm !== true) {
    return res.status(409).json({
      error: `This change conflicts with ${conflicts.length} scheduled class${conflicts.length === 1 ? '' : 'es'}: `
        + conflicts.map(describe).join('; ') + '.',
      conflicts,
      needs_confirm: true,
    });
  }

  await instructorModel.replaceSlots(instructorId, slots, req.user.id);
  res.json(await instructorModel.getDetail(instructorId));
}

// ---------- Admin ----------

// GET /api/instructors  -> every instructor with availability, classes, conflicts and login
async function listInstructors(req, res) {
  res.json(await instructorModel.listAll());
}

// GET /api/instructors/:id
async function getInstructor(req, res) {
  const id = idParam(req.params.id);
  const detail = id && (await instructorModel.getDetail(id));
  if (!detail) return res.status(404).json({ error: 'Instructor not found.' });
  res.json(detail);
}

// PUT /api/instructors/:id/availability  { slots: [{ day_of_week, start_time, end_time }], confirm }
async function setAvailability(req, res) {
  const id = idParam(req.params.id);
  if (!id || !(await instructorModel.getInstructor(id))) return res.status(404).json({ error: 'Instructor not found.' });
  return saveAvailability(req, res, id);
}

// POST /api/instructors/:id/login  { email, password }  -> lets this instructor log in
async function createLogin(req, res) {
  const id = idParam(req.params.id);
  const instructor = id && (await instructorModel.getInstructor(id));
  if (!instructor) return res.status(404).json({ error: 'Instructor not found.' });
  if (instructor.user_id) return res.status(409).json({ error: `${instructor.name} already has a login (${instructor.login_email}).` });

  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (password.length < 8) return res.status(400).json({ error: 'The password must be at least 8 characters.' });

  const ok = await instructorModel.createLogin(id, instructor.name, email, await bcrypt.hash(password, 10));
  if (!ok) return res.status(409).json({ error: 'That email is already used by another account.' });
  res.status(201).json(await instructorModel.getDetail(id));
}

// ---------- The logged-in instructor (only their OWN record) ----------

async function loadMe(req, res, next) {
  const me = await instructorModel.getByUserId(req.user.id);
  if (!me) return res.status(404).json({ error: 'This login is not linked to an instructor. Contact headquarters.' });
  req.instructor = me;
  next();
}

// GET /api/instructors/me
async function getMe(req, res) {
  res.json(await instructorModel.getDetail(req.instructor.id));
}

// PUT /api/instructors/me/availability  { slots, confirm }
async function setMyAvailability(req, res) {
  return saveAvailability(req, res, req.instructor.id);
}

module.exports = {
  cleanSlots,
  listInstructors, getInstructor, setAvailability, createLogin,
  loadMe, getMe, setMyAvailability,
};
