-- Delegate user identity, sessions and auth to brdysch-id.
-- Keep per-teacher office preferences locally in `teacher_settings`.

CREATE TABLE IF NOT EXISTS teacher_settings (
  user_id TEXT PRIMARY KEY,
  currency TEXT NOT NULL DEFAULT 'RUB',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  updated_at BIGINT NOT NULL
);

DO $$
BEGIN
  IF to_regclass('users') IS NOT NULL THEN
    INSERT INTO teacher_settings (user_id, currency, timezone, updated_at)
    SELECT id, currency, timezone, created_at FROM users
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
END $$;

ALTER TABLE students DROP CONSTRAINT IF EXISTS students_teacher_id_fkey;
ALTER TABLE lesson_series DROP CONSTRAINT IF EXISTS lesson_series_teacher_id_fkey;
ALTER TABLE lesson_occurrences DROP CONSTRAINT IF EXISTS lesson_occurrences_teacher_id_fkey;
ALTER TABLE balance_transactions DROP CONSTRAINT IF EXISTS balance_transactions_teacher_id_fkey;

DROP TABLE IF EXISTS email_change_codes CASCADE;
DROP TABLE IF EXISTS email_verification_codes CASCADE;
DROP TABLE IF EXISTS user_identities CASCADE;
DROP TABLE IF EXISTS sessions CASCADE;
DROP TABLE IF EXISTS users CASCADE;
