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
    expect(me.json().user.email).toBe("teacher1@example.com");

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
});
