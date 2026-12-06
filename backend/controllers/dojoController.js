'use strict';
const model = require('../models/dojoModel');
const { positiveId, dojoInput, venueInput, statusInput } = require('../utils/dojoValidation');

const wrap = (fn) => (req, res, next) => Promise.resolve().then(() => fn(req, res)).catch(next);
const invalid = (res, message) => res.status(400).json({ error: message });
const notFound = (res, thing) => res.status(404).json({ error: `${thing} not found.` });
const conflict = (res, thing) => res.status(409).json({ error: `${thing} already exists.` });

const list = wrap(async (_req, res) => res.json(await model.listDojos()));
const get = wrap(async (req, res) => {
  const id = positiveId(req.params.id);
  if (!id) return invalid(res, 'Invalid dojo ID.');
  const dojo = await model.getDojoDetail(id);
  return dojo ? res.json(dojo) : notFound(res, 'Dojo');
});
const create = wrap(async (req, res) => {
  const input = dojoInput(req.body);
  if (input.error) return invalid(res, input.error);
  if (await model.duplicateDojo(input.name)) return conflict(res, 'Dojo name');
  return res.status(201).json(await model.createDojo(input));
});
const update = wrap(async (req, res) => {
  const id = positiveId(req.params.id);
  if (!id) return invalid(res, 'Invalid dojo ID.');
  const input = dojoInput(req.body);
  if (input.error) return invalid(res, input.error);
  if (!await model.getDojo(id)) return notFound(res, 'Dojo');
  if (await model.duplicateDojo(input.name, id)) return conflict(res, 'Dojo name');
  return res.json(await model.updateDojo(id, input));
});
const status = wrap(async (req, res) => {
  const id = positiveId(req.params.id);
  if (!id) return invalid(res, 'Invalid dojo ID.');
  const input = statusInput(req.body);
  if (input.error) return invalid(res, input.error);
  const result = await model.setDojoActive(id, input.is_active);
  return result ? res.json(result) : notFound(res, 'Dojo');
});
const createVenue = wrap(async (req, res) => {
  const id = positiveId(req.params.id);
  if (!id) return invalid(res, 'Invalid dojo ID.');
  const input = venueInput(req.body);
  if (input.error) return invalid(res, input.error);
  if (!await model.getDojo(id)) return notFound(res, 'Dojo');
  if (await model.duplicateVenue(id, input.name)) return conflict(res, 'Venue name at this dojo');
  return res.status(201).json(await model.createVenue(id, input.name));
});
const updateVenue = wrap(async (req, res) => {
  const id = positiveId(req.params.id), venueId = positiveId(req.params.venueId);
  if (!id || !venueId) return invalid(res, 'Invalid dojo or venue ID.');
  const input = venueInput(req.body);
  if (input.error) return invalid(res, input.error);
  if (!await model.getVenue(id, venueId)) return notFound(res, 'Venue');
  if (await model.duplicateVenue(id, input.name, venueId)) return conflict(res, 'Venue name at this dojo');
  return res.json(await model.updateVenue(id, venueId, input.name));
});
const venueStatus = wrap(async (req, res) => {
  const id = positiveId(req.params.id), venueId = positiveId(req.params.venueId);
  if (!id || !venueId) return invalid(res, 'Invalid dojo or venue ID.');
  const input = statusInput(req.body);
  if (input.error) return invalid(res, input.error);
  const result = await model.setVenueActive(id, venueId, input.is_active);
  return result ? res.json(result) : notFound(res, 'Venue');
});

module.exports = { list, get, create, update, status, createVenue, updateVenue, venueStatus };
