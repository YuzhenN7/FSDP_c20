-- Email log: one row for EVERY email the system tries to send (receipts, grading applications,
-- promotion emails for SCRUM-23, payment reminders for SCRUM-31).
-- Safe to run more than once. Adds a table only; nothing existing is changed.

CREATE TABLE IF NOT EXISTS email_log (
  id         SERIAL PRIMARY KEY,
  kind       TEXT NOT NULL,              -- 'receipt', 'grading_application', 'promotion', 'fee_reminder', 'test'
  to_email   TEXT NOT NULL,              -- who the email is meant for
  sent_to    TEXT NOT NULL,              -- where it actually went (different when EMAIL_REDIRECT_TO is set)
  student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
  ref_type   TEXT,                       -- what the email is about, e.g. 'fee', 'grading', 'grading_application'
  ref_id     INTEGER,                    -- the id of that row
  subject    TEXT NOT NULL,
  html       TEXT NOT NULL,              -- the full email, so the admin can preview it
  mode       TEXT NOT NULL,              -- 'console', 'smtp' or 'brevo' (EMAIL_MODE when it was sent)
  status     TEXT NOT NULL CHECK (status IN ('sent', 'simulated', 'failed')),
  error      TEXT,                       -- why it failed (only for 'failed')
  sent_on    DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Singapore')::date),  -- Singapore date, used by SCRUM-31 to avoid double reminders
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS email_log_newest  ON email_log (created_at DESC);
CREATE INDEX IF NOT EXISTS email_log_student ON email_log (student_id);