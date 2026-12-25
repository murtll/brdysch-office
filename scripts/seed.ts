import { closeDb, db } from "../server/db/index";
import { applyMigrations } from "../server/db/migrator";
import { getOrCreateTeacherSettings, updateTeacherCurrency, updateTeacherTimezone } from "../server/db/teacherSettings";
import { createLessonSeries } from "../server/services/schedule";
import { createStudent } from "../server/services/students";

const TEACHER_ID = process.env.SEED_TEACHER_ID?.trim() || "seed-teacher-1";

async function seed(): Promise<void> {
  await applyMigrations();

  await getOrCreateTeacherSettings(TEACHER_ID);
  await updateTeacherCurrency(TEACHER_ID, "RUB");
  await updateTeacherTimezone(TEACHER_ID, "Europe/Moscow");

  const existingStudents = await db.selectFrom("students").select("id").where("teacher_id", "=", TEACHER_ID).execute();
  if (existingStudents.length > 0) {
    console.log(`Seed teacher ${TEACHER_ID} already has ${existingStudents.length} students.`);
    return;
  }

  const alice = await createStudent(TEACHER_ID, {
    name: "Alisa Smirnova",
    contact: "@alisa_s",
    notes: "Preparing for IELTS (Speaking & Writing)",
    color: "blue",
    defaultRateCents: 2000_00,
    initialBalanceCents: 10000_00,
  });

  const max = await createStudent(TEACHER_ID, {
    name: "Maxim Volkov",
    contact: "+7 999 123-45-67",
    notes: "B1 Grammar & Conversation",
    color: "emerald",
    defaultRateCents: 1500_00,
    initialBalanceCents: 3000_00,
  });

  const daria = await createStudent(TEACHER_ID, {
    name: "Daria Kim",
    contact: "daria@example.com",
    notes: "Business English",
    color: "violet",
    defaultRateCents: 2500_00,
    initialBalanceCents: 0,
  });

  const now = new Date();
  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 11, 0, 0);
  const twoDaysAgo = todayStart - 2 * 24 * 60 * 60 * 1000;

  await createLessonSeries(TEACHER_ID, {
    studentId: alice.id,
    title: "IELTS Prep",
    startAt: twoDaysAgo,
    durationMin: 60,
    priceCents: 2000_00,
    timezone: "Europe/Moscow",
    recurrenceKind: "weekly",
    recurrenceWeekdays: [new Date(twoDaysAgo).getUTCDay(), (new Date(twoDaysAgo).getUTCDay() + 3) % 7],
  });

  await createLessonSeries(TEACHER_ID, {
    studentId: max.id,
    title: "Conversation",
    startAt: todayStart + 3 * 60 * 60 * 1000,
    durationMin: 60,
    priceCents: 1500_00,
    timezone: "Europe/Moscow",
    recurrenceKind: "weekly",
    recurrenceWeekdays: [new Date(todayStart).getUTCDay()],
  });

  await createLessonSeries(TEACHER_ID, {
    studentId: daria.id,
    title: "Trial / Business",
    startAt: todayStart + 24 * 60 * 60 * 1000,
    durationMin: 45,
    priceCents: 2500_00,
    timezone: "Europe/Moscow",
    recurrenceKind: "none",
  });

  console.log(`Seeded office data for teacher ${TEACHER_ID} with 3 students and lessons.`);
}

try {
  await seed();
} finally {
  await closeDb();
}
