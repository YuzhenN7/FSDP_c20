-- SCRUM-16 Manage instructor availability, plus instructor logins.
-- Safe to run more than once.

-- ---------- 1. Instructors can log in ----------
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'student', 'instructor'));

-- the login account of an instructor (null = no login yet; the admin creates one on the Classes page)
ALTER TABLE instructors ADD COLUMN IF NOT EXISTS user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL;

-- ---------- 2. Weekly availability ----------
-- One row = one window when the instructor can teach, e.g. Tuesday 18:00-22:00. An instructor can have many.
CREATE TABLE IF NOT EXISTS instructor_availability (
  id            SERIAL PRIMARY KEY,
  instructor_id INTEGER NOT NULL REFERENCES instructors(id) ON DELETE CASCADE,
  day_of_week   TEXT NOT NULL CHECK (day_of_week IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')),
  start_time    TIME NOT NULL,
  end_time      TIME NOT NULL,
  updated_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,   -- admin or the instructor themself
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS instructor_availability_who ON instructor_availability (instructor_id, day_of_week);

-- ---------- 3. Starting availability (only the very first time, while the table is empty) ----------
-- Each instructor is marked available for the classes they already teach, so no existing class
-- suddenly shows as a conflict. Instructors with no classes start with "not set".
INSERT INTO instructor_availability (instructor_id, day_of_week, start_time, end_time)
SELECT DISTINCT cl.instructor_id, cl.day_of_week, cl.start_time, cl.end_time
FROM classes cl
WHERE cl.instructor_id IS NOT NULL
  AND cl.day_of_week IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')
  AND cl.start_time IS NOT NULL AND cl.end_time > cl.start_time
  AND NOT EXISTS (SELECT 1 FROM instructor_availability);

-- ---------- 4. A demo instructor login for testing ----------
-- instructor@shinjukai.test / Instructor123!  linked to the first instructor, if no instructor has a login yet.
-- (The same steps also run after sample data is loaded: models/instructorModel.js seedStarterData.)
INSERT INTO users (name, email, password_hash, role)
SELECT (SELECT name FROM instructors ORDER BY id LIMIT 1), 'instructor@shinjukai.test', '$2a$10$Fdl/BdLGIY.t6uc1j8yahuAzRv7d8c4fDOHpN0C1b41dYiFPCeH/2', 'instructor'
WHERE EXISTS (SELECT 1 FROM instructors)
ON CONFLICT (email) DO NOTHING;

UPDATE instructors SET user_id = u.id
FROM users u
WHERE u.email = 'instructor@shinjukai.test' AND u.role = 'instructor'
  AND instructors.id = (SELECT MIN(id) FROM instructors)
  AND NOT EXISTS (SELECT 1 FROM instructors WHERE user_id IS NOT NULL);
