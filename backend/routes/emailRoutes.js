// EMAIL LOG - ROUTES.   Mounted at /api/emails   (admin login required)
// Used by: frontend/admin/email-log.html
const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const emailLogController = require('../controllers/emailLogController');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

router.get('/', emailLogController.listEmails);           // every email, newest first (filters: kind, status, search)
router.get('/settings', emailLogController.getSettings);  // current EMAIL_MODE / redirect
router.post('/test', emailLogController.sendTest);        // send a test email
router.get('/:id', emailLogController.getEmail);          // one email with its HTML

module.exports = router;