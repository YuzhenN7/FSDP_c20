'use strict';
// Mount at /api/dojos in app.js. Separate route file avoids overwriting teammates' /api/centres or /api/classes.
const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const c = require('../controllers/dojoController');
const router = express.Router();
router.use(requireAuth, requireRole('admin'));
router.get('/', c.list);
router.post('/', c.create);
router.get('/:id', c.get);
router.put('/:id', c.update);
router.patch('/:id/status', c.status);
router.post('/:id/venues', c.createVenue);
router.put('/:id/venues/:venueId', c.updateVenue);
router.patch('/:id/venues/:venueId/status', c.venueStatus);
// Intentional: NO DELETE endpoints. Retain linked students, instructors and classes.
module.exports = router;
