'use strict';
// SCRUM-20 support
const model = require('../models/classChangeModel');
const { parseDay } = require('../utils/timetableBuilder');
const TIME = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const positiveId = v => Number.isSafeInteger(Number(v)) && Number(v) > 0;
async function options(req, res, next) { try { res.json(await model.listOptions()); } catch(err) {next(err);} }
async function list(req, res, next) { try { res.json(await model.listChanges()); } catch(err) {next(err);} }
async function save(req, res, next) {
  try {
    const c = req.body || {};
    const original = parseDay(c.original_date);
    if (!positiveId(c.class_id) || !original || !['cancelled','rescheduled'].includes(c.status)) {
      return res.status(400).json({error:'Choose a class, valid original date and status.'});
    }
    const cls = await model.getClass(Number(c.class_id));
    if (!cls) return res.status(404).json({error:'Class not found.'});
    const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    if (days[original.getUTCDay()] !== cls.day_of_week) {
      return res.status(400).json({error:'The original date must match the class weekday.'});
    }
    let newDate = null, start = null, end = null;
    if (c.status === 'rescheduled') {
      if (!parseDay(c.new_date)) return res.status(400).json({error:'Choose a valid new date.'});
      newDate = c.new_date;
      start = c.new_start_time || null;
      end = c.new_end_time || null;
      if ((start === null) !== (end === null) || (start && (!TIME.test(start) || !TIME.test(end) || start >= end))) {
        return res.status(400).json({error:'Enter both new times in order, or leave both blank to keep the class times.'});
      }
    }
    const reason = String(c.reason || '').trim();
    if (reason.length > 500) return res.status(400).json({error:'Reason must be 500 characters or fewer.'});
    const updated = await model.saveChange({class_id:Number(c.class_id), original_date:c.original_date,
      status:c.status, new_date:newDate, new_start_time:start, new_end_time:end, reason});
    res.status(201).json(updated);
  } catch(err) {next(err);}
}
async function remove(req, res, next) {
  try {
    if (!positiveId(req.params.id)) return res.status(400).json({error:'Invalid class change ID.'});
    if (!await model.removeChange(Number(req.params.id))) return res.status(404).json({error:'Class change not found.'});
    res.json({removed:true});
  } catch(err) {next(err);}
}
module.exports = {options,list,save,remove};
