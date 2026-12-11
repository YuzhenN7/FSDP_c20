// INSTRUCTORS - ROUTES (SCRUM-16).   Mounted at /api/instructors   (login required)
// Used by: frontend/admin/classes.html (Instructor availability tab, class form)
//          frontend/instructor/availability.html (the instructor's own page)
const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const c = require('../controllers/instructorController');

const router = express.Router();
router.use(requireAuth);

// The logged-in instructor: can only see and change their OWN availability (these must come before /:id)
router.get('/me', requireRole('instructor'), c.loadMe, c.getMe);
router.put('/me/availability', requireRole('instructor'), c.loadMe, c.setMyAvailability);

// Admin
router.get('/', requireRole('admin'), c.listInstructors);                    // all instructors + availability + conflicts
router.get('/:id', requireRole('admin'), c.getInstructor);
router.put('/:id/availability', requireRole('admin'), c.setAvailability);    // set days and times (warns on conflicts)
router.post('/:id/login', requireRole('admin'), c.createLogin);              // give the instructor a login

module.exports = router;
