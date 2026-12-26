-- Two-sided platform: link student records to brdysch-id users and add teacher referral/student invites.

ALTER TABLE students ADD COLUMN IF NOT EXISTS student_user_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_students_teacher_user
  ON students (teacher_id, student_user_id)
  WHERE student_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_students_student_user
  ON students (student_user_id)
  WHERE student_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS teacher_invites (
  id TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL,
  student_id TEXT REFERENCES students(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  display_token TEXT,
  expires_at BIGINT,
  max_uses INTEGER,
  uses INTEGER NOT NULL DEFAULT 0,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_teacher_invites_teacher ON teacher_invites (teacher_id);
CREATE INDEX IF NOT EXISTS idx_teacher_invites_student ON teacher_invites (student_id);
