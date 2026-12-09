// PROMOTION EMAILS (SCRUM-23): congratulate each student whose promotion was just logged.
//
// Called by controllers/gradingController.js right AFTER the results are saved. It runs in the
// background, so the admin does not wait for emails, and it never throws: the promotion has already
// been saved, and a failed email is recorded on the Email log page instead.
const promotionModel = require('../models/promotionModel');
const { sendPromotionEmail } = require('./emailService');

async function sendNow(promotionIds) {
  const promotions = await promotionModel.getForEmails(promotionIds);
  for (const p of promotions) {
    await sendPromotionEmail(p);   // logs 'sent' / 'simulated' / 'failed' itself
  }
  return promotions.length;
}

// Fire-and-forget: starts sending and returns straight away.
function sendPromotionEmails(promotionIds) {
  if (!promotionIds || promotionIds.length === 0) return;
  setImmediate(() => {
    sendNow(promotionIds).catch((err) => {
      console.error('[promotion emails] could not send:', err.message);
    });
  });
}

module.exports = { sendPromotionEmails, sendNow };