-- SCRUM-20: per-date cancellations and reschedules of recurring classes.
-- Safe addition: no existing class, term, student, or attendance rows are changed.
CREATE TABLE IF NOT EXISTS class_schedule_changes (
  id SERIAL PRIMARY KEY,
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  original_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('cancelled', 'rescheduled')),
  new_date DATE,
  new_start_time TIME,
  new_end_time TIME,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (class_id, original_date),
  CONSTRAINT class_change_valid_fields CHECK (
    (status = 'cancelled' AND new_date IS NULL AND new_start_time IS NULL AND new_end_time IS NULL)
    OR
    (status = 'rescheduled' AND new_date IS NOT NULL
      AND ((new_start_time IS NULL AND new_end_time IS NULL)
        OR (new_start_time IS NOT NULL AND new_end_time IS NOT NULL AND new_end_time > new_start_time)))
  )
);
CREATE INDEX IF NOT EXISTS idx_class_changes_original ON class_schedule_changes(original_date);
CREATE INDEX IF NOT EXISTS idx_class_changes_new ON class_schedule_changes(new_date);
