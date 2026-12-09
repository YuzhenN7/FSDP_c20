// EMAIL LOG - MODEL: saves and reads the email_log table (every email the system tries to send).
const db = require('../config/db');

// Save one email attempt. Returns the new row's id.
async function insertLog(e) {
  const { rows } = await db.query(
    `INSERT INTO email_log (kind, to_email, sent_to, student_id, ref_type, ref_id, subject, html, mode, status, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING id`,
    [e.kind, e.toEmail, e.sentTo, e.studentId || null, e.refType || null, e.refId || null,
      e.subject, e.html, e.mode, e.status, e.error || null]
  );
  return rows[0].id;
}

// Newest first, with optional filters. search matches the address, subject or student name.
async function listLogs({ kind = null, status = null, search = null, limit = 200 } = {}) {
  const { rows } = await db.query(
    `SELECT l.id, l.kind, l.to_email, l.sent_to, l.subject, l.mode, l.status, l.error,
            l.ref_type, l.ref_id, l.created_at, u.name AS student
     FROM email_log l
     LEFT JOIN students s ON s.id = l.student_id
     LEFT JOIN users u ON u.id = s.user_id
     WHERE ($1::text IS NULL OR l.kind = $1)
       AND ($2::text IS NULL OR l.status = $2)
       AND ($3::text IS NULL OR l.to_email ILIKE '%' || $3 || '%'
                             OR l.subject  ILIKE '%' || $3 || '%'
                             OR u.name     ILIKE '%' || $3 || '%')
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT $4`,
    [kind, status, search, limit]
  );
  return rows;
}

// One email including its HTML (for the preview). undefined if not found.
async function getLog(id) {
  const { rows } = await db.query(
    `SELECT l.*, u.name AS student
     FROM email_log l
     LEFT JOIN students s ON s.id = l.student_id
     LEFT JOIN users u ON u.id = s.user_id
     WHERE l.id = $1`,
    [id]
  );
  return rows[0];
}

// The student should not see the "[for name@address] " test-redirect prefix
function cleanSubject(row) {
  return row && { ...row, subject: row.subject.replace(/^\[for [^\]]*\] /, '') };
}

// STUDENT PORTAL "Messages": the emails that reached ONE student (failed ones never reached them).
async function listForStudent(studentId) {
  const { rows } = await db.query(
    `SELECT id, kind, subject, created_at
     FROM email_log
     WHERE student_id = $1 AND status <> 'failed'
     ORDER BY created_at DESC, id DESC
     LIMIT 100`,
    [studentId]
  );
  return rows.map(cleanSubject);
}

// One message, only if it belongs to this student
async function getForStudent(studentId, id) {
  const { rows } = await db.query(
    `SELECT id, kind, subject, html, created_at
     FROM email_log
     WHERE id = $1 AND student_id = $2 AND status <> 'failed'`,
    [id, studentId]
  );
  return cleanSubject(rows[0]);
}

module.exports = { insertLog, listLogs, getLog, listForStudent, getForStudent };