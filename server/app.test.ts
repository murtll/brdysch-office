import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { createTestSchema, type TestSchema } from "./db/testHelpers";

const mockUsers = new Map<
  string,
  { id: string; email: string; name: string; avatarUrl: null; theme: "light" | "dark"; createdAt: number }
>();

vi.mock("./auth/idClient", () => ({
  resolveIdSession: async (cookieHeader: string | undefined) => {
    if (!cookieHeader) return null;
    const match = /sid=([^;]+)/.exec(cookieHeader);
    const token = match?.[1];
    if (!token) return null;
    const user = mockUsers.get(token);
    return user ? { user } : null;
  },
  logoutIdSession: async () => "sid=; Path=/; Max-Age=0",
  fetchIdUser: async (userId: string) => {
    for (const u of mockUsers.values()) {
      if (u.id === userId) return u;
    }
    return null;
  },
  fetchIdUsersBatch: async (ids: readonly string[]) => {
    const map = new Map();
    for (const u of mockUsers.values()) {
      if (ids.includes(u.id)) map.set(u.id, u);
    }
    return map;
  },
  updateIdTheme: async (userId: string, theme: "light" | "dark") => {
    for (const u of mockUsers.values()) {
      if (u.id === userId) {
        u.theme = theme;
        return u;
      }
    }
    throw new Error("not found");
  },
}));

let testSchema: TestSchema;
let app: FastifyInstance;
let closeDb: () => Promise<void>;

beforeAll(async () => {
  testSchema = await createTestSchema("office_app");
  const [{ buildApp }, dbMod] = await Promise.all([import("./app"), import("./db/index")]);
  closeDb = dbMod.closeDb;
  app = await buildApp();
});

afterAll(async () => {
  await app?.close();
  await closeDb?.();
  await testSchema?.cleanup();
});

function createVerifiedTeacher(email: string, name = "Teacher"): { cookie: string; userId: string } {
  const id = `usr-${mockUsers.size + 1}`;
  const token = `tok-${mockUsers.size + 1}`;
  mockUsers.set(token, { id, email, name, avatarUrl: null, theme: "light", createdAt: Date.now() });
  return { cookie: `sid=${token}`, userId: id };
}

describe("Brdysch Office API", () => {
  it("requires authentication via brdysch-id and updates office preferences", async () => {
    const unauth = await app.inject({ method: "GET", url: "/api/students" });
    expect(unauth.statusCode).toBe(401);

    const { cookie } = createVerifiedTeacher("teacher1@example.com", "Irina");

    const me = await app.inject({ method: "GET", url: "/api/auth/me", headers: { cookie } });
    expect(me.statusCode).toBe(200);
    const cfg = await app.inject({ method: "GET", url: "/api/config" });
    expect(cfg.statusCode).toBe(200);
    expect(cfg.json()).toMatchObject({
      idUrl: expect.any(String),
      boardsUrl: expect.any(String),
      cardsUrl: expect.any(String),
    });

    expect(me.json()).toMatchObject({
      user: { email: "teacher1@example.com" },
      idUrl: expect.any(String),
      boardsUrl: expect.any(String),
      cardsUrl: expect.any(String),
    });

    const themeRes = await app.inject({
      method: "PATCH",
      url: "/api/account/theme",
      headers: { cookie },
      payload: { theme: "dark" },
    });
    expect(themeRes.statusCode).toBe(200);
    expect(themeRes.json().user.theme).toBe("dark");

    const currRes = await app.inject({
      method: "PATCH",
      url: "/api/account/currency",
      headers: { cookie },
      payload: { currency: "USD" },
    });
    expect(currRes.statusCode).toBe(200);
    expect(currRes.json().user.currency).toBe("USD");
  });

  it("manages students, manual top-ups, adjustments, and ledger", async () => {
    const { cookie } = createVerifiedTeacher("teacher2@example.com");

    const createRes = await app.inject({
      method: "POST",
      url: "/api/students",
      headers: { cookie },
      payload: {
        name: "Pavel",
        contact: "@pavel",
        color: "emerald",
        defaultRateCents: 1500_00,
        initialBalanceCents: 3000_00,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const studentId = createRes.json().student.id as string;
    expect(createRes.json().student.balanceCents).toBe(3000_00);

    const topupRes = await app.inject({
      method: "POST",
      url: `/api/students/${studentId}/topup`,
      headers: { cookie },
      payload: { amountCents: 4500_00, note: "Bank transfer" },
    });
    expect(topupRes.statusCode).toBe(200);
    expect(topupRes.json().student.balanceCents).toBe(7500_00);

    const adjRes = await app.inject({
      method: "POST",
      url: `/api/students/${studentId}/adjust`,
      headers: { cookie },
      payload: { deltaCents: -500_00, note: "Discount correction" },
    });
    expect(adjRes.statusCode).toBe(200);
    expect(adjRes.json().student.balanceCents).toBe(7000_00);

    const detailRes = await app.inject({
      method: "GET",
      url: `/api/students/${studentId}`,
      headers: { cookie },
    });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json().transactions).toHaveLength(3);
  });

  it("handles recurring schedule, auto-charging passed lessons idempotently, rescheduling, and refunds", async () => {
    const { cookie } = createVerifiedTeacher("teacher3@example.com");

    const stuRes = await app.inject({
      method: "POST",
      url: "/api/students",
      headers: { cookie },
      payload: {
        name: "Masha",
        defaultRateCents: 2000_00,
        initialBalanceCents: 5000_00,
      },
    });
    const studentId = stuRes.json().student.id as string;

    const now = Date.now();
    const DAY = 24 * 60 * 60 * 1000;
    const eightDaysAgo = now - 8 * DAY;
    const startWeekday = new Date(eightDaysAgo).getUTCDay();

    const seriesRes = await app.inject({
      method: "POST",
      url: "/api/schedule/lessons",
      headers: { cookie },
      payload: {
        studentId,
        title: "English",
        startAt: eightDaysAgo,
        durationMin: 60,
        priceCents: 2000_00,
        timezone: "UTC",
        recurrenceKind: "weekly",
        recurrenceWeekdays: [startWeekday],
      },
    });
    expect(seriesRes.statusCode).toBe(201);
    const seriesId = seriesRes.json().series.id as string;

    const stuAfter = await app.inject({ method: "GET", url: `/api/students/${studentId}`, headers: { cookie } });
    expect(stuAfter.json().student.balanceCents).toBe(1000_00);

    const settleAgain = await app.inject({ method: "POST", url: "/api/schedule/settle", headers: { cookie } });
    expect(settleAgain.statusCode).toBe(200);
    expect(settleAgain.json().settledCount).toBe(0);

    const scheduleRes = await app.inject({
      method: "GET",
      url: `/api/schedule?from=${now - 10 * DAY}&to=${now + 10 * DAY}`,
      headers: { cookie },
    });
    expect(scheduleRes.statusCode).toBe(200);
    const lessons = scheduleRes.json().lessons as Array<{
      seriesId: string;
      originalDate: string;
      status: string;
      startAt: number;
      priceCents: number;
    }>;
    expect(lessons).toHaveLength(3);
    expect(lessons[0]?.status).toBe("completed");
    expect(lessons[1]?.status).toBe("completed");
    expect(lessons[2]?.status).toBe("scheduled");

    const secondDate = lessons[1]!.originalDate;
    const cancelRes = await app.inject({
      method: "DELETE",
      url: `/api/schedule/lessons/${seriesId}/${secondDate}?scope=single`,
      headers: { cookie },
    });
    expect(cancelRes.statusCode).toBe(204);

    const stuAfterCancel = await app.inject({ method: "GET", url: `/api/students/${studentId}`, headers: { cookie } });
    expect(stuAfterCancel.json().student.balanceCents).toBe(3000_00);

    const third = lessons[2]!;
    const reschedRes = await app.inject({
      method: "PATCH",
      url: `/api/schedule/lessons/${seriesId}/${third.originalDate}`,
      headers: { cookie },
      payload: {
        scope: "single",
        startAt: third.startAt + 2 * DAY,
        priceCents: 2500_00,
      },
    });
    expect(reschedRes.statusCode).toBe(200);

    const scheduleAfterResched = await app.inject({
      method: "GET",
      url: `/api/schedule?from=${now - 10 * DAY}&to=${now + 14 * DAY}`,
      headers: { cookie },
    });
    const updatedLessons = scheduleAfterResched.json().lessons as typeof lessons;
    const moved = updatedLessons.find((l) => l.originalDate === third.originalDate);
    expect(moved?.priceCents).toBe(2500_00);
    expect(moved?.startAt).toBe(third.startAt + 2 * DAY);

    const splitRes = await app.inject({
      method: "PATCH",
      url: `/api/schedule/lessons/${seriesId}/${third.originalDate}`,
      headers: { cookie },
      payload: {
        scope: "following",
        priceCents: 3000_00,
      },
    });
    expect(splitRes.statusCode).toBe(200);
    expect(splitRes.json().seriesId).not.toBe(seriesId);

    const scheduleAfterSplit = await app.inject({
      method: "GET",
      url: `/api/schedule?from=${now - 10 * DAY}&to=${now + 14 * DAY}`,
      headers: { cookie },
    });
    const splitLessons = scheduleAfterSplit.json().lessons as typeof lessons;
    const firstAfter = splitLessons.find((l) => l.originalDate === lessons[0]!.originalDate);
    expect(firstAfter?.priceCents).toBe(2000_00);
    expect(firstAfter?.status).toBe("completed");
  });

  it("isolates data strictly per teacher and deletes teacher data on internal account-deletion webhook", async () => {
    const t1 = createVerifiedTeacher("iso1@example.com");
    const t2 = createVerifiedTeacher("iso2@example.com");

    const s1 = await app.inject({
      method: "POST",
      url: "/api/students",
      headers: { cookie: t1.cookie },
      payload: { name: "Secret Student" },
    });
    const studentId = s1.json().student.id as string;

    const stolen = await app.inject({
      method: "GET",
      url: `/api/students/${studentId}`,
      headers: { cookie: t2.cookie },
    });
    expect(stolen.statusCode).toBe(404);

    const del = await app.inject({ method: "DELETE", url: `/internal/users/${t1.userId}` });
    expect(del.statusCode).toBe(204);

    const listAfter = await app.inject({ method: "GET", url: "/api/students", headers: { cookie: t1.cookie } });
    expect(listAfter.json().students).toHaveLength(0);
  });

  it("reschedules recurring lessons without duplicating occurrences across single, following, and all scopes", async () => {
    const { cookie } = createVerifiedTeacher("dragtest@example.com");
    const stuRes = await app.inject({
      method: "POST",
      url: "/api/students",
      headers: { cookie },
      payload: { name: "Bob", defaultRateCents: 1000_00 },
    });
    const studentId = stuRes.json().student.id as string;

    const DAY = 24 * 60 * 60 * 1000;
    const mon1 = Date.UTC(2027, 0, 4, 10, 0, 0);
    const mon2 = mon1 + 7 * DAY;
    const createRes = await app.inject({
      method: "POST",
      url: "/api/schedule/lessons",
      headers: { cookie },
      payload: {
        studentId,
        title: "Math",
        startAt: mon1,
        durationMin: 60,
        priceCents: 1000_00,
        timezone: "UTC",
        recurrenceKind: "weekly",
        recurrenceWeekdays: [1],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const seriesId = createRes.json().series.id as string;

    const satBeforeMon2 = mon2 - 2 * DAY;
    const moveFollowing = await app.inject({
      method: "PATCH",
      url: `/api/schedule/lessons/${seriesId}/2027-01-11`,
      headers: { cookie },
      payload: { scope: "following", startAt: satBeforeMon2 },
    });
    expect(moveFollowing.statusCode).toBe(200);
    const newSeriesId = moveFollowing.json().seriesId as string;

    const sched1 = await app.inject({
      method: "GET",
      url: `/api/schedule?from=${mon1 - DAY}&to=${mon1 + 21 * DAY}`,
      headers: { cookie },
    });
    const list1 = sched1.json().lessons as Array<{ startAt: number }>;
    expect(list1.map((l) => new Date(l.startAt).toISOString().slice(0, 10))).toEqual([
      "2027-01-04",
      "2027-01-09",
      "2027-01-16",
      "2027-01-23",
    ]);

    const wed = satBeforeMon2 + 4 * DAY;
    const moveAll = await app.inject({
      method: "PATCH",
      url: `/api/schedule/lessons/${newSeriesId}/2027-01-09`,
      headers: { cookie },
      payload: { scope: "all", startAt: wed },
    });
    expect(moveAll.statusCode).toBe(200);

    const sched2 = await app.inject({
      method: "GET",
      url: `/api/schedule?from=${mon1 - DAY}&to=${mon1 + 21 * DAY}`,
      headers: { cookie },
    });
    const list2 = sched2.json().lessons as Array<{ startAt: number }>;
    expect(list2.map((l) => new Date(l.startAt).toISOString().slice(0, 10))).toEqual([
      "2027-01-04",
      "2027-01-13",
      "2027-01-20",
    ]);
  });

  it("supports two-sided teacher/student referral invites, shared schedule, and read-only student access", async () => {
    const teacher = createVerifiedTeacher("two-teacher@example.com", "Prof. Elena");
    const student = createVerifiedTeacher("two-student@example.com", "Ivan Student");
    const third = createVerifiedTeacher("two-third@example.com", "Mentor Igor");

    // Set teacher currency to USD
    await app.inject({
      method: "PATCH",
      url: "/api/account/currency",
      headers: { cookie: teacher.cookie },
      payload: { currency: "USD" },
    });

    // 1. Teacher gets referral link, rotates it (old link becomes revoked)
    const ref1 = await app.inject({ method: "GET", url: "/api/invites/referral", headers: { cookie: teacher.cookie } });
    expect(ref1.statusCode).toBe(200);
    const oldToken = (ref1.json().invite.url as string).split("/invite/")[1]!;

    const rotated = await app.inject({ method: "POST", url: "/api/invites/referral/rotate", headers: { cookie: teacher.cookie } });
    expect(rotated.statusCode).toBe(200);
    const token = (rotated.json().invite.url as string).split("/invite/")[1]!;
    expect(token).not.toBe(oldToken);

    const oldPreview = await app.inject({ method: "GET", url: `/api/invites/${oldToken}` });
    expect(oldPreview.statusCode).toBe(410);

    // 2. Public preview works without auth
    const preview = await app.inject({ method: "GET", url: `/api/invites/${token}` });
    expect(preview.statusCode).toBe(200);
    expect(preview.json().preview.teacherName).toBe("Prof. Elena");

    // 3. Teacher cannot accept own referral link
    const selfJoin = await app.inject({
      method: "POST",
      url: `/api/invites/${token}/accept`,
      headers: { cookie: teacher.cookie },
    });
    expect(selfJoin.statusCode).toBe(409);

    // 4. Student accepts invite
    const join = await app.inject({
      method: "POST",
      url: `/api/invites/${token}/accept`,
      headers: { cookie: student.cookie },
    });
    expect(join.statusCode).toBe(200);
    const studentRecordId = join.json().studentRecordId as string;
    expect(join.json().alreadyLinked).toBe(false);

    // Teacher sees linked student & sets balance + schedules a lesson + private notes
    await app.inject({
      method: "PATCH",
      url: `/api/students/${studentRecordId}`,
      headers: { cookie: teacher.cookie },
      payload: { notes: "Private teacher note", defaultRateCents: 3000 },
    });
    await app.inject({
      method: "POST",
      url: `/api/students/${studentRecordId}/topup`,
      headers: { cookie: teacher.cookie },
      payload: { amountCents: 6000, note: "Prepayment" },
    });

    const startAt = Date.now() + 2 * 24 * 60 * 60 * 1000;
    const lessonRes = await app.inject({
      method: "POST",
      url: "/api/schedule/lessons",
      headers: { cookie: teacher.cookie },
      payload: {
        studentId: studentRecordId,
        title: "Speaking Club",
        startAt,
        durationMin: 60,
        priceCents: 3000,
        timezone: "UTC",
        recurrenceKind: "none",
      },
    });
    expect(lessonRes.statusCode).toBe(201);
    const seriesId = lessonRes.json().series.id as string;
    const dateKey = new Date(startAt).toISOString().slice(0, 10);

    // 5. Student sees teacher & balance in /api/teachers and /api/teachers/:id (without teacher private notes)
    const teachersRes = await app.inject({ method: "GET", url: "/api/teachers", headers: { cookie: student.cookie } });
    expect(teachersRes.statusCode).toBe(200);
    expect(teachersRes.json().teachers).toHaveLength(1);
    expect(teachersRes.json().teachers[0]).toMatchObject({
      teacherName: "Prof. Elena",
      currency: "USD",
      balanceCents: 6000,
    });

    const detailRes = await app.inject({
      method: "GET",
      url: `/api/teachers/${studentRecordId}`,
      headers: { cookie: student.cookie },
    });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json().teacher.notes).toBeUndefined();
    expect(detailRes.json().transactions).toHaveLength(1);
    expect(detailRes.json().lessons).toHaveLength(1);

    // 6. Student sees lesson in /api/schedule as viewerRole="student", and CANNOT edit/delete/topup it
    const stuSched = await app.inject({
      method: "GET",
      url: `/api/schedule?from=${startAt - 86_400_000}&to=${startAt + 86_400_000}`,
      headers: { cookie: student.cookie },
    });
    expect(stuSched.statusCode).toBe(200);
    expect(stuSched.json().lessons).toHaveLength(1);
    expect(stuSched.json().lessons[0]).toMatchObject({
      viewerRole: "student",
      teacherName: "Prof. Elena",
      currency: "USD",
      title: "Speaking Club",
    });

    const forbiddenEdit = await app.inject({
      method: "PATCH",
      url: `/api/schedule/lessons/${seriesId}/${dateKey}`,
      headers: { cookie: student.cookie },
      payload: { scope: "single", priceCents: 0 },
    });
    expect(forbiddenEdit.statusCode).toBe(404);

    const forbiddenTopup = await app.inject({
      method: "POST",
      url: `/api/students/${studentRecordId}/topup`,
      headers: { cookie: student.cookie },
      payload: { amountCents: 99999 },
    });
    expect(forbiddenTopup.statusCode).toBe(404);

    // 7. Same person (student) can ALSO be a teacher to someone else (third) and see both in one schedule
    const myManualStu = await app.inject({
      method: "POST",
      url: "/api/students",
      headers: { cookie: student.cookie },
      payload: { name: "Igor Pupil", defaultRateCents: 1000_00, initialBalanceCents: 2000_00 },
    });
    const manualId = myManualStu.json().student.id as string;

    const targetedInvite = await app.inject({
      method: "POST",
      url: `/api/students/${manualId}/invite`,
      headers: { cookie: student.cookie },
    });
    expect(targetedInvite.statusCode).toBe(200);
    const targetedToken = (targetedInvite.json().url as string).split("/invite/")[1]!;

    const thirdJoin = await app.inject({
      method: "POST",
      url: `/api/invites/${targetedToken}/accept`,
      headers: { cookie: third.cookie },
    });
    expect(thirdJoin.statusCode).toBe(200);
    expect(thirdJoin.json().studentRecordId).toBe(manualId);

    // Create a teaching lesson for "student" user as well
    await app.inject({
      method: "POST",
      url: "/api/schedule/lessons",
      headers: { cookie: student.cookie },
      payload: {
        studentId: manualId,
        title: "Teaching Igor",
        startAt: startAt + 2 * 3600_000,
        durationMin: 60,
        priceCents: 1000_00,
        timezone: "UTC",
        recurrenceKind: "none",
      },
    });

    const combinedSched = await app.inject({
      method: "GET",
      url: `/api/schedule?from=${startAt - 86_400_000}&to=${startAt + 86_400_000}`,
      headers: { cookie: student.cookie },
    });
    expect(combinedSched.statusCode).toBe(200);
    const roles = (combinedSched.json().lessons as Array<{ viewerRole: string }>).map((l) => l.viewerRole);
    expect(roles).toEqual(["student", "teacher"]);
  });

  it("matches an existing manual student by contact email only for the inviting teacher and keeps balances per-teacher", async () => {
    const teacherA = createVerifiedTeacher("match-a@example.com", "Teacher A");
    const teacherB = createVerifiedTeacher("match-b@example.com", "Teacher B");
    const pupil = createVerifiedTeacher("Pupil.Match@example.com", "Pupil");

    // Both teachers manually create a student card with the pupil email in `contact`
    const stuARes = await app.inject({
      method: "POST",
      url: "/api/students",
      headers: { cookie: teacherA.cookie },
      payload: {
        name: "Pupil (Teacher A card)",
        contact: "  pupil.match@EXAMPLE.com ",
        defaultRateCents: 1200_00,
        initialBalanceCents: 4500_00,
      },
    });
    const stuAId = stuARes.json().student.id as string;

    const stuBRes = await app.inject({
      method: "POST",
      url: "/api/students",
      headers: { cookie: teacherB.cookie },
      payload: {
        name: "Pupil (Teacher B card)",
        contact: "pupil.match@example.com",
        defaultRateCents: 2000_00,
        initialBalanceCents: 9900_00,
      },
    });
    const stuBId = stuBRes.json().student.id as string;

    // Teacher A schedules a lesson for their manual student card
    const startA = Date.now() + 3600_000;
    await app.inject({
      method: "POST",
      url: "/api/schedule/lessons",
      headers: { cookie: teacherA.cookie },
      payload: {
        studentId: stuAId,
        title: "Pre-existing Lesson A",
        startAt: startA,
        durationMin: 60,
        priceCents: 1200_00,
        timezone: "UTC",
        recurrenceKind: "none",
      },
    });

    // Teacher B also schedules a lesson for their manual student card
    await app.inject({
      method: "POST",
      url: "/api/schedule/lessons",
      headers: { cookie: teacherB.cookie },
      payload: {
        studentId: stuBId,
        title: "Pre-existing Lesson B",
        startAt: startA + 7200_000,
        durationMin: 60,
        priceCents: 2000_00,
        timezone: "UTC",
        recurrenceKind: "none",
      },
    });

    // Pupil accepts ONLY Teacher A general referral link
    const refA = await app.inject({ method: "GET", url: "/api/invites/referral", headers: { cookie: teacherA.cookie } });
    const tokenA = (refA.json().invite.url as string).split("/invite/")[1]!;

    const acceptA = await app.inject({
      method: "POST",
      url: `/api/invites/${tokenA}/accept`,
      headers: { cookie: pupil.cookie },
    });
    expect(acceptA.statusCode).toBe(200);
    expect(acceptA.json().studentRecordId).toBe(stuAId);
    expect(acceptA.json().alreadyLinked).toBe(false);

    // Teacher A still has only 1 student (matched, not duplicated!)
    const listA = await app.inject({ method: "GET", url: "/api/students", headers: { cookie: teacherA.cookie } });
    expect(listA.json().students).toHaveLength(1);
    expect(listA.json().students[0].studentUserId).toBe(pupil.userId);

    // Pupil sees ONLY Teacher A (balance 4500_00 and Lesson A), NOT Teacher B
    const teachers1 = await app.inject({ method: "GET", url: "/api/teachers", headers: { cookie: pupil.cookie } });
    expect(teachers1.json().teachers).toHaveLength(1);
    expect(teachers1.json().teachers[0]).toMatchObject({
      studentRecordId: stuAId,
      balanceCents: 4500_00,
    });

    const sched1 = await app.inject({
      method: "GET",
      url: `/api/schedule?from=${startA - 3600_000}&to=${startA + 10 * 3600_000}`,
      headers: { cookie: pupil.cookie },
    });
    expect(sched1.json().lessons.map((l: { title: string }) => l.title)).toEqual(["Pre-existing Lesson A"]);

    // Teacher B card is still unlinked
    const detailB = await app.inject({ method: "GET", url: `/api/students/${stuBId}`, headers: { cookie: teacherB.cookie } });
    expect(detailB.json().student.studentUserId).toBeNull();

    // Now Pupil also accepts Teacher B referral link -> matches stuBId with separate balance 9900_00
    const refB = await app.inject({ method: "GET", url: "/api/invites/referral", headers: { cookie: teacherB.cookie } });
    const tokenB = (refB.json().invite.url as string).split("/invite/")[1]!;
    const acceptB = await app.inject({
      method: "POST",
      url: `/api/invites/${tokenB}/accept`,
      headers: { cookie: pupil.cookie },
    });
    expect(acceptB.statusCode).toBe(200);
    expect(acceptB.json().studentRecordId).toBe(stuBId);

    const teachers2 = await app.inject({ method: "GET", url: "/api/teachers", headers: { cookie: pupil.cookie } });
    expect(teachers2.json().teachers).toHaveLength(2);
    const balances = new Map(
      (teachers2.json().teachers as Array<{ studentRecordId: string; balanceCents: number }>).map((t) => [
        t.studentRecordId,
        t.balanceCents,
      ]),
    );
    expect(balances.get(stuAId)).toBe(4500_00);
    expect(balances.get(stuBId)).toBe(9900_00);
  });

  it("initializes timezone from browser query once and preserves explicit user timezone changes", async () => {
    const teacher = createVerifiedTeacher("tz-user@example.com", "TZ Teacher");

    // First /auth/me with browser tz sets it
    const me1 = await app.inject({
      method: "GET",
      url: "/api/auth/me?tz=Europe/Moscow",
      headers: { cookie: teacher.cookie },
    });
    expect(me1.statusCode).toBe(200);
    expect(me1.json().user.timezone).toBe("Europe/Moscow");

    // Explicit change to UTC is preserved even if another browser sends a different tz
    const tzPatch = await app.inject({
      method: "PATCH",
      url: "/api/account/timezone",
      headers: { cookie: teacher.cookie },
      payload: { timezone: "UTC" },
    });
    expect(tzPatch.statusCode).toBe(200);
    expect(tzPatch.json().user.timezone).toBe("UTC");

    const me2 = await app.inject({
      method: "GET",
      url: "/api/auth/me?tz=Asia/Tokyo",
      headers: { cookie: teacher.cookie },
    });
    expect(me2.statusCode).toBe(200);
    expect(me2.json().user.timezone).toBe("UTC");
  });

  it("supports 3-level hourly pricing: teacher default -> student default -> lesson price & duration scaling", async () => {
    const teacher = createVerifiedTeacher("rates-teacher@example.com", "Rates Teacher");
    const invitedStudent = createVerifiedTeacher("rates-student@example.com", "Invited Student");

    // Level 1: Teacher sets default hourly rate
    const rateRes = await app.inject({
      method: "PATCH",
      url: "/api/account/default-rate",
      headers: { cookie: teacher.cookie },
      payload: { defaultRateCents: 2000_00 },
    });
    expect(rateRes.statusCode).toBe(200);
    expect(rateRes.json().user.defaultRateCents).toBe(2000_00);

    // Manual student created without explicit rate inherits teacher default rate
    const manualRes = await app.inject({
      method: "POST",
      url: "/api/students",
      headers: { cookie: teacher.cookie },
      payload: { name: "Manual Pupil" },
    });
    expect(manualRes.statusCode).toBe(201);
    expect(manualRes.json().student.defaultRateCents).toBe(2000_00);

    // Invited student joining via referral link also inherits teacher default rate
    const refRes = await app.inject({ method: "GET", url: "/api/invites/referral", headers: { cookie: teacher.cookie } });
    const token = (refRes.json().invite.url as string).split("/invite/")[1]!;
    const joinRes = await app.inject({
      method: "POST",
      url: `/api/invites/${token}/accept`,
      headers: { cookie: invitedStudent.cookie },
    });
    expect(joinRes.statusCode).toBe(200);
    const invitedId = joinRes.json().studentRecordId as string;

    const invitedDetail = await app.inject({
      method: "GET",
      url: `/api/students/${invitedId}`,
      headers: { cookie: teacher.cookie },
    });
    expect(invitedDetail.json().student.defaultRateCents).toBe(2000_00);

    // Level 2: Teacher changes default rate for this specific student
    const stuPatch = await app.inject({
      method: "PATCH",
      url: `/api/students/${invitedId}`,
      headers: { cookie: teacher.cookie },
      payload: { defaultRateCents: 2500_00 },
    });
    expect(stuPatch.statusCode).toBe(200);
    expect(stuPatch.json().student.defaultRateCents).toBe(2500_00);

    // Level 3: Create lesson (60 min @ 2500/h) and verify duration change scales price proportionally
    const startAt = Date.now() + 3 * 24 * 60 * 60 * 1000;
    const dateKey = new Date(startAt).toISOString().slice(0, 10);
    const createLessonRes = await app.inject({
      method: "POST",
      url: "/api/schedule/lessons",
      headers: { cookie: teacher.cookie },
      payload: {
        studentId: invitedId,
        startAt,
        durationMin: 60,
        priceCents: 2500_00,
        timezone: "UTC",
        recurrenceKind: "none",
      },
    });
    expect(createLessonRes.statusCode).toBe(201);
    const seriesId = createLessonRes.json().series.id as string;

    // Resize duration 60 -> 90 min without explicit priceCents -> 3750_00
    const resize90 = await app.inject({
      method: "PATCH",
      url: `/api/schedule/lessons/${seriesId}/${dateKey}`,
      headers: { cookie: teacher.cookie },
      payload: { scope: "single", durationMin: 90 },
    });
    expect(resize90.statusCode).toBe(200);

    const sched90 = await app.inject({
      method: "GET",
      url: `/api/schedule?from=${startAt - 3600_000}&to=${startAt + 4 * 3600_000}`,
      headers: { cookie: teacher.cookie },
    });
    expect(sched90.json().lessons[0].priceCents).toBe(3750_00);
    expect(sched90.json().lessons[0].durationMin).toBe(90);

    // Resize 90 -> 45 min -> 1875_00
    await app.inject({
      method: "PATCH",
      url: `/api/schedule/lessons/${seriesId}/${dateKey}`,
      headers: { cookie: teacher.cookie },
      payload: { scope: "single", durationMin: 45 },
    });
    const sched45 = await app.inject({
      method: "GET",
      url: `/api/schedule?from=${startAt - 3600_000}&to=${startAt + 4 * 3600_000}`,
      headers: { cookie: teacher.cookie },
    });
    expect(sched45.json().lessons[0].priceCents).toBe(1875_00);

    // Explicit lesson price override wins
    await app.inject({
      method: "PATCH",
      url: `/api/schedule/lessons/${seriesId}/${dateKey}`,
      headers: { cookie: teacher.cookie },
      payload: { scope: "single", durationMin: 45, priceCents: 1200_00 },
    });
    const schedCustom = await app.inject({
      method: "GET",
      url: `/api/schedule?from=${startAt - 3600_000}&to=${startAt + 4 * 3600_000}`,
      headers: { cookie: teacher.cookie },
    });
    expect(schedCustom.json().lessons[0].priceCents).toBe(1200_00);
  });
});
