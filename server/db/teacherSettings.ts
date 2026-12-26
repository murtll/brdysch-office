import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE } from "../../shared/constants";
import { isValidTimeZone } from "../../shared/schedule";
import type { CurrencyCode } from "../../shared/types";
import { db, withTransaction, type Db } from "./index";

export interface TeacherSettings {
  userId: string;
  currency: CurrencyCode;
  timezone: string;
  timezoneSet: boolean;
  defaultRateCents: number;
  updatedAt: number;
}

function rowToSettings(row: {
  user_id: string;
  currency: CurrencyCode;
  timezone: string;
  timezone_set: boolean;
  default_rate_cents: number | string;
  updated_at: number | string;
}): TeacherSettings {
  return {
    userId: row.user_id,
    currency: row.currency,
    timezone: row.timezone,
    timezoneSet: Boolean(row.timezone_set),
    defaultRateCents: Number(row.default_rate_cents),
    updatedAt: Number(row.updated_at),
  };
}

export async function getOrCreateTeacherSettings(
  userId: string,
  conn: Db = db,
  browserTimezone?: string,
): Promise<TeacherSettings> {
  const validBrowserTz = browserTimezone && isValidTimeZone(browserTimezone) ? browserTimezone.trim() : null;

  const existing = await conn
    .selectFrom("teacher_settings")
    .selectAll()
    .where("user_id", "=", userId)
    .executeTakeFirst();

  if (existing) {
    if (!existing.timezone_set && validBrowserTz) {
      const now = Date.now();
      const updated = await conn
        .updateTable("teacher_settings")
        .set({ timezone: validBrowserTz, timezone_set: true, updated_at: now })
        .where("user_id", "=", userId)
        .returningAll()
        .executeTakeFirst();
      if (updated) return rowToSettings(updated);
    }
    return rowToSettings(existing);
  }

  const now = Date.now();
  await conn
    .insertInto("teacher_settings")
    .values({
      user_id: userId,
      currency: DEFAULT_CURRENCY,
      timezone: validBrowserTz ?? DEFAULT_TIMEZONE,
      timezone_set: validBrowserTz !== null,
      default_rate_cents: 0,
      updated_at: now,
    })
    .onConflict((oc) => oc.column("user_id").doNothing())
    .execute();

  const row = await conn
    .selectFrom("teacher_settings")
    .selectAll()
    .where("user_id", "=", userId)
    .executeTakeFirstOrThrow();
  return rowToSettings(row);
}

export async function updateTeacherCurrency(
  userId: string,
  currency: CurrencyCode,
  conn: Db = db,
): Promise<TeacherSettings> {
  await getOrCreateTeacherSettings(userId, conn);
  const now = Date.now();
  await conn
    .updateTable("teacher_settings")
    .set({ currency, updated_at: now })
    .where("user_id", "=", userId)
    .execute();
  return getOrCreateTeacherSettings(userId, conn);
}

export async function updateTeacherTimezone(
  userId: string,
  timezone: string,
  conn: Db = db,
): Promise<TeacherSettings> {
  await getOrCreateTeacherSettings(userId, conn);
  const now = Date.now();
  await conn
    .updateTable("teacher_settings")
    .set({ timezone, timezone_set: true, updated_at: now })
    .where("user_id", "=", userId)
    .execute();
  return getOrCreateTeacherSettings(userId, conn);
}

export async function updateTeacherDefaultRate(
  userId: string,
  defaultRateCents: number,
  conn: Db = db,
): Promise<TeacherSettings> {
  await getOrCreateTeacherSettings(userId, conn);
  const now = Date.now();
  await conn
    .updateTable("teacher_settings")
    .set({ default_rate_cents: defaultRateCents, updated_at: now })
    .where("user_id", "=", userId)
    .execute();
  return getOrCreateTeacherSettings(userId, conn);
}

export async function deleteTeacherData(userId: string): Promise<void> {
  await withTransaction(async (trx) => {
    await trx.deleteFrom("balance_transactions").where("teacher_id", "=", userId).execute();
    await trx.deleteFrom("lesson_occurrences").where("teacher_id", "=", userId).execute();
    await trx.deleteFrom("lesson_series").where("teacher_id", "=", userId).execute();
    await trx.deleteFrom("students").where("teacher_id", "=", userId).execute();
    await trx.deleteFrom("teacher_invites").where("teacher_id", "=", userId).execute();
    await trx
      .updateTable("students")
      .set({ student_user_id: null })
      .where("student_user_id", "=", userId)
      .execute();
    await trx.deleteFrom("teacher_settings").where("user_id", "=", userId).execute();
  });
}
