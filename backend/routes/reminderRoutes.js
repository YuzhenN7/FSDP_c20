// PAYMENT REMINDERS - ROUTES (SCRUM-31).   Mounted at /api/reminders
// Used by: frontend/admin/reminders.html, and .github/workflows/daily-reminders.yml (the /cron URL)
const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const reminderController = require('../controllers/reminderController');

const router = express.Router();

// Daily run from GitHub Actions: protected by the X-Cron-Secret header, not a login (must stay above router.use)
router.post('/cron', reminderController.cron);

router.use(requireAuth, requireRole('admin'));
router.get('/preview', reminderController.preview);   // who would be reminded now (sends nothing)
router.post('/run', reminderController.runNow);        // "Send reminders now"
router.get('/recent', reminderController.recent);      // latest reminders sent

module.exports = router;