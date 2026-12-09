-- Manual payments, voiding and partial payments (the "report + manual payment" work).
-- The code in models/paymentModel.js already uses these columns; this file creates them,
-- so a fresh database (or a teammate's) works too. SCRUM-31 reminders also need them
-- to work out how much each student still owes.
-- Safe to run more than once, and safe on a database where they were already added by hand.

-- ---------- fees: a fee can now be part-paid ----------
ALTER TABLE fees DROP CONSTRAINT IF EXISTS fees_status_check;
ALTER TABLE fees ADD CONSTRAINT fees_status_check
  CHECK (status IN ('unpaid', 'partial', 'paid', 'void'));

-- ---------- payments: manual (counter) payments and voiding ----------
ALTER TABLE payments ADD COLUMN IF NOT EXISTS status      TEXT NOT NULL DEFAULT 'valid';   -- 'valid' or 'void'
ALTER TABLE payments ADD COLUMN IF NOT EXISTS is_manual   BOOLEAN NOT NULL DEFAULT false;  -- recorded by the admin (not online)
ALTER TABLE payments ADD COLUMN IF NOT EXISTS recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS note        TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS proof_name  TEXT;                              -- uploaded receipt / screenshot
ALTER TABLE payments ADD COLUMN IF NOT EXISTS proof_type  TEXT;                              -- image/png, image/jpeg, image/webp
ALTER TABLE payments ADD COLUMN IF NOT EXISTS proof_data  TEXT;                              -- base64 image (max 2 MB)
ALTER TABLE payments ADD COLUMN IF NOT EXISTS voided_at   TIMESTAMPTZ;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS voided_by   INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS void_reason TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS updated_at  TIMESTAMPTZ;

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE payments ADD CONSTRAINT payments_status_check CHECK (status IN ('valid', 'void'));

-- ---------- every change to a payment (create / edit / void) ----------
CREATE TABLE IF NOT EXISTS payment_edits (
  id         SERIAL PRIMARY KEY,
  payment_id INTEGER NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  edited_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,                 -- 'create', 'edit', 'void'
  changes    JSONB NOT NULL DEFAULT '{}',   -- what changed, and the reason
  edited_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_edits_payment ON payment_edits (payment_id);

-- ---------- fix fee statuses saved before 'partial' existed ----------
-- An unpaid fee that already has valid payments (but not enough) is part-paid.
UPDATE fees f SET status = 'partial'
WHERE f.status = 'unpaid'
  AND EXISTS (SELECT 1 FROM payments p WHERE p.fee_id = f.id AND p.status = 'valid');
