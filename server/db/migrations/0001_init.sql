-- Baseline schema for Brdysch Office (teacher cabinet: students, balances, schedule, ledger).

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  email_verified_at BIGINT,
  theme TEXT NOT NULL DEFAULT 'light',
  currency TEXT NOT NULL DEFAULT 'RUB',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  created_at BIGINT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));

CREATE TABLE IF NOT EXISTS email_change_codes (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  new_email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_verification_codes (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX IF NOT EXISTS idx_user_identities_user ON user_identities (user_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT 'blue',
  default_rate_cents BIGINT NOT NULL DEFAULT 0,
  balance_cents BIGINT NOT NULL DEFAULT 0,
  archived_at BIGINT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_students_teacher ON students (teacher_id);

CREATE TABLE IF NOT EXISTS lesson_series (
  id TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  start_at BIGINT NOT NULL,
  duration_min INTEGER NOT NULL,
  price_cents BIGINT NOT NULL,
  timezone TEXT NOT NULL,
  recurrence_kind TEXT NOT NULL CHECK (recurrence_kind IN ('none', 'daily', 'weekly', 'biweekly', 'monthly')),
  recurrence_weekdays JSONB NOT NULL DEFAULT '[]'::jsonb,
  recurrence_until BIGINT,
  recurrence_count INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lesson_series_teacher ON lesson_series (teacher_id);
CREATE INDEX IF NOT EXISTS idx_lesson_series_student ON lesson_series (student_id);

CREATE TABLE IF NOT EXISTS lesson_occurrences (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL REFERENCES lesson_series(id) ON DELETE CASCADE,
  teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  override_start_at BIGINT,
  override_duration_min INTEGER,
  override_price_cents BIGINT,
  override_title TEXT,
  override_notes TEXT,
  charged_cents BIGINT NOT NULL DEFAULT 0,
  charged_at BIGINT,
  updated_at BIGINT NOT NULL,
  UNIQUE (series_id, original_date)
);
CREATE INDEX IF NOT EXISTS idx_lesson_occurrences_teacher ON lesson_occurrences (teacher_id);

CREATE TABLE IF NOT EXISTS balance_transactions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  teacher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('topup', 'adjustment', 'lesson_charge', 'lesson_refund')),
  amount_cents BIGINT NOT NULL,
  balance_after_cents BIGINT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  series_id TEXT REFERENCES lesson_series(id) ON DELETE SET NULL,
  occurrence_date TEXT,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_balance_transactions_student ON balance_transactions (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_balance_transactions_teacher ON balance_transactions (teacher_id, created_at DESC);
