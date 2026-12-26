import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE } from "../../shared/constants";
import type { CurrencyCode } from "../../shared/types";
import { db, withTransaction, type Db } from "./index";

export interface TeacherSettings {
  userId: string;
  currency: CurrencyCode;
  timezone: string;
  updatedAt: number;
}

export async function getOrCreateTeacherSettings(userId: string, conn: Db = db): Promise<TeacherSettings> {
  const existing = await conn
    .selectFrom("teacher_settings")
    .selectAll()
    .where("user_id", "=", userId)
    .executeTakeFirst();
  if (existing) {
    return {
      userId: existing.user_id,
      currency: existing.currency,
      timezone: existing.timezone,
      updatedAt: Number(existing.updated_at),
    };
  }
  const now = Date.now();
  await conn
    .insertInto("teacher_settings")
    .values({
      user_id: userId,
      currency: DEFAULT_CURRENCY,
      timezone: DEFAULT_TIMEZONE,
      updated_at: now,
    })
    .onConflict((oc) => oc.column("user_id").doNothing())
    .execute();
  const row = await conn
    .selectFrom("teacher_settings")
    .selectAll()
    .where("user_id", "=", userId)
    .executeTakeFirstOrThrow();
  return {
    userId: row.user_id,
    currency: row.currency,
    timezone: row.timezone,
    updatedAt: Number(row.updated_at),
  };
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
    .set({ timezone, updated_at: now })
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
