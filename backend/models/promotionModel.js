// PROMOTIONS - MODEL: reads what the congratulation email needs (SCRUM-23).
// Rows in promotion_log are written by models/gradingModel.js when a pass is recorded.
const db = require('../config/db');

// Everything the email needs for the given promotion_log ids.
// Only promotions that moved the student UP (to_belt is higher than from_belt) are returned.
async function getForEmails(promotionIds) {
  if (!promotionIds || promotionIds.length === 0) return [];
  const { rows } = await db.query(
    `SELECT p.id AS promotion_id, p.student_id, p.changed_at,
            u.name AS student, u.email,
            fb.name AS from_belt, tb.name AS to_belt,
            COALESCE(g.graded_on, gs.session_date, p.changed_at::date)::text AS promoted_on,
            g.certificate_no, c.name AS centre
     FROM promotion_log p
     JOIN students s ON s.id = p.student_id
     JOIN users u ON u.id = s.user_id
     LEFT JOIN centres c ON c.id = s.centre_id
     LEFT JOIN belt_levels fb ON fb.id = p.from_belt_id
     JOIN belt_levels tb ON tb.id = p.to_belt_id
     LEFT JOIN gradings g ON g.id = p.grading_id
     LEFT JOIN grading_sessions gs ON gs.id = p.session_id
     WHERE p.id = ANY($1::int[])
       AND (fb.id IS NULL OR tb.sort_order > fb.sort_order)
     ORDER BY p.id`,
    [promotionIds]
  );
  return rows;
}

module.exports = { getForEmails };