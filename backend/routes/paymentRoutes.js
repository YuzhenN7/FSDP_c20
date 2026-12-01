// PAYMENTS (admin view / payment tracking) - ROUTES: which URL goes to which controller function.   Mounted at /api/payments
// Used by: frontend/admin/payments.html   (admin login required)
const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const paymentController = require('../controllers/paymentController');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

router.get('/', paymentController.listPayments);   // list all payments, newest first

// SCRUM-28: the two tabs of the Payments page
router.get('/outstanding', paymentController.listOutstanding);    // unpaid + partly paid fees, with a total
router.get('/transactions', paymentController.listTransactions);  // every payment, void payments and failed attempts

// SCRUM-26: record a payment received outside the system
router.post('/manual', paymentController.recordManual);

// SCRUM-27: edit or void (never delete) a payment
router.put('/:id', paymentController.editPayment);
router.post('/:id/void', paymentController.voidPayment);

// details for one payment
router.get('/:id/proof', paymentController.getProof);
router.get('/:id/history', paymentController.getHistory);

// TODO: filters (by centre, date range, student) for payment tracking

module.exports = router;
