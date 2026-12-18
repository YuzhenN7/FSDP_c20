-- SCRUM-9: audit trail and concurrency protection for manual retries of failed emails.
-- Depends on email_log from 007_scrum31_email_log.sql.
-- We keep the original failed log and make a NEW email_log row for each retry.
CREATE TABLE IF NOT EXISTS email_retry_attempts (
  id SERIAL PRIMARY KEY,
  original_email_id INTEGER NOT NULL REFERENCES email_log(id) ON DELETE CASCADE,
  retry_email_log_id INTEGER REFERENCES email_log(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'simulated', 'failed')),
  error TEXT,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- Only one retry may be in progress for an original email, and after a successful
-- retry the original email cannot accidentally be sent again via the Retry button.
CREATE UNIQUE INDEX IF NOT EXISTS scrum9_one_active_retry
  ON email_retry_attempts (original_email_id)
  WHERE status IN ('pending', 'sent', 'simulated');

CREATE INDEX IF NOT EXISTS scrum9_retry_history
  ON email_retry_attempts (original_email_id, attempted_at DESC);
