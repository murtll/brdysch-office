import type { BalanceTransaction, TransactionKind } from "../../shared/types";
import { db, type Db } from "./index";

export interface TransactionRow {
  id: string;
  student_id: string;
  teacher_id: string;
  kind: TransactionKind;
  amount_cents: string | number;
  balance_after_cents: string | number;
  note: string;
  series_id: string | null;
  occurrence_date: string | null;
  created_at: string | number;
}

export function rowToTransaction(row: TransactionRow): BalanceTransaction {
  return {
    id: row.id,
    studentId: row.student_id,
    teacherId: row.teacher_id,
    kind: row.kind,
    amountCents: Number(row.amount_cents),
    balanceAfterCents: Number(row.balance_after_cents),
    note: row.note,
    seriesId: row.series_id,
    occurrenceDate: row.occurrence_date,
    createdAt: Number(row.created_at),
  };
}

export async function insertTransaction(
  input: {
    id: string;
    studentId: string;
    teacherId: string;
    kind: TransactionKind;
    amountCents: number;
    balanceAfterCents: number;
    note: string;
    seriesId?: string | null;
    occurrenceDate?: string | null;
    createdAt: number;
  },
  conn: Db = db,
): Promise<BalanceTransaction> {
  await conn
    .insertInto("balance_transactions")
    .values({
      id: input.id,
      student_id: input.studentId,
      teacher_id: input.teacherId,
      kind: input.kind,
      amount_cents: input.amountCents,
      balance_after_cents: input.balanceAfterCents,
      note: input.note,
      series_id: input.seriesId ?? null,
      occurrence_date: input.occurrenceDate ?? null,
      created_at: input.createdAt,
    })
    .execute();
  return {
    id: input.id,
    studentId: input.studentId,
    teacherId: input.teacherId,
    kind: input.kind,
    amountCents: input.amountCents,
    balanceAfterCents: input.balanceAfterCents,
    note: input.note,
    seriesId: input.seriesId ?? null,
    occurrenceDate: input.occurrenceDate ?? null,
    createdAt: input.createdAt,
  };
}

export async function listStudentTransactions(
  studentId: string,
  teacherId: string,
  limit = 100,
  conn: Db = db,
): Promise<BalanceTransaction[]> {
  const rows = await conn
    .selectFrom("balance_transactions")
    .selectAll()
    .where("student_id", "=", studentId)
    .where("teacher_id", "=", teacherId)
    .orderBy("created_at", "desc")
    .limit(limit)
    .execute();
  return rows.map((r) => rowToTransaction(r as TransactionRow));
}
