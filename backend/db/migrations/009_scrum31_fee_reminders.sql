-- SCRUM-31 automated payment reminders: one row per reminder sent for a fee.
-- The UNIQUE (fee_id, sent_on) rule is what stops the same fee being reminded twice on the same day:
-- a reminder run first CLAIMS (fee, today) here, and only the run that gets the claim sends the email.
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS fee_reminders (
  id           SERIAL PRIMARY KEY,
  fee_id       INTEGER NOT NULL REFERENCES fees(id) ON DELETE CASCADE,
  stage        TEXT NOT NULL CHECK (stage IN ('due_soon', 'overdue', 'still_overdue')),
  sent_on      DATE NOT NULL,                                    -- Singapore date of the reminder
  balance      NUMERIC(10, 2) NOT NULL,                          -- what was still owed when it was sent
  email_log_id INTEGER REFERENCES email_log(id) ON DELETE SET NULL,
  source       TEXT NOT NULL DEFAULT 'daily',                    -- 'daily' (automatic) or 'manual' (Run now button)
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (fee_id, sent_on)
);

CREATE INDEX IF NOT EXISTS fee_reminders_fee ON fee_reminders (fee_id, sent_on DESC);