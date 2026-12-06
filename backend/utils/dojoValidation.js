'use strict';

const REGIONS = ['', 'Central', 'North', 'South', 'East', 'West'];
const CONDITIONS = ['Open', 'Under renovation', 'Temporarily closed'];

function positiveId(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function dojoInput(body) {
  const name = String(body?.name ?? '').trim();
  const address = String(body?.address ?? '').trim();
  const region = String(body?.region ?? '').trim();
  const condition = String(body?.condition ?? 'Open').trim();
  if (!name || name.length > 120) return { error: 'Enter a dojo name (up to 120 characters).' };
  if (address.length > 300) return { error: 'The address must be 300 characters or fewer.' };
  if (!REGIONS.includes(region)) return { error: 'Choose a valid region.' };
  if (!CONDITIONS.includes(condition)) return { error: 'Choose a valid dojo condition.' };
  return { name, address: address || null, region: region || null, condition };
}

function venueInput(body) {
  const name = String(body?.name ?? '').trim();
  if (!name || name.length > 120) return { error: 'Enter a venue name (up to 120 characters).' };
  return { name };
}

function statusInput(body) {
  return typeof body?.is_active === 'boolean'
    ? { is_active: body.is_active }
    : { error: 'Status must be true or false.' };
}

module.exports = { positiveId, dojoInput, venueInput, statusInput };
