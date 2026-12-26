-- Per-teacher default hourly rate and explicit timezone flag.

ALTER TABLE teacher_settings
  ADD COLUMN IF NOT EXISTS default_rate_cents BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS timezone_set BOOLEAN NOT NULL DEFAULT FALSE;
