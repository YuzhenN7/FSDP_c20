'use strict';
const timetableModel = require('../models/studentTimetableModel');
const { parseDay, dateText, mondayOf } = require('../utils/timetableBuilder');

async function getTimetable(req, res, next) {
  try {
    const input = req.query.week;
    const d = input ? parseDay(input) : new Date();
    if (!d) return res.status(400).json({ error: 'Week must be a valid YYYY-MM-DD date.' });
    const week = dateText(mondayOf(d));
    const type = String(req.query.type || '').trim();
    if (type.length > 120) return res.status(400).json({ error: 'Invalid class type filter.' });
    const result = await timetableModel.getTimetable(req.student.id, week, type);
    if (!result) return res.status(404).json({ error: 'Student record not found.' });
    res.json(result);
  } catch (err) { next(err); }
}
module.exports = { getTimetable };
