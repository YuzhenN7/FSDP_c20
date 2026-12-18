-- SCRUM-7: Non-destructive status tracking for existing centres (dojos) and venues.
-- Run against a disposable database first. Existing rows remain active by default.
-- No DELETE/CASCADE is used by SCRUM-7 endpoints: linked student/class data is preserved.
ALTER TABLE centres ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;