import { MAX_MONEY_CENTS, STUDENT_COLORS } from "../../shared/constants";
import { expandSeriesOccurrences } from "../../shared/schedule";
import type { BalanceTransaction, CalendarLesson, Student, StudentColor } from "../../shared/types";
import { withTransaction } from "../db/index";
import { listOccurrencesByTeacher, listSeriesByTeacher } from "../db/schedule";
import {
  adjustStudentBalanceRaw,
  deleteStudent,
  findStudentById,
  insertStudent,
  listStudentsByTeacher,
  updateStudent,
} from "../db/students";
import { getOrCreateTeacherSettings } from "../db/teacherSettings";
import { insertTransaction, listStudentTransactions } from "../db/transactions";
import { ApiError } from "../lib/errors";
import { newId } from "../lib/ids";
import { settlePastLessonsForTeacher } from "./settlement";

const DAY_MS = 24 * 60 * 60 * 1000;

function assertColor(color: string): StudentColor {
  if ((STUDENT_COLORS as readonly string[]).includes(color)) return color as StudentColor;
  throw new ApiError("validation_error", "Invalid student color");
}

function assertNonNegMoney(cents: number, field: string): number {
  if (!Number.isInteger(cents) || cents < 0 || cents > MAX_MONEY_CENTS) {
    throw new ApiError("validation_error", `${field} is out of range`);
  }
  return cents;
}

export async function listStudents(
  teacherId: string,
  opts: { includeArchived?: boolean } = {},
): Promise<Student[]> {
  await settlePastLessonsForTeacher(teacherId);
  return listStudentsByTeacher(teacherId, opts);
}

export async function getStudentDetail(
  teacherId: string,
  studentId: string,
): Promise<{
  student: Student;
  transactions: BalanceTransaction[];
  lessons: CalendarLesson[];
}> {
  await settlePastLessonsForTeacher(teacherId);
  const student = await findStudentById(studentId, teacherId);
  if (!student) throw new ApiError("not_found", "Student not found");

  const [transactions, seriesList, allOccurrences] = await Promise.all([
    listStudentTransactions(studentId, teacherId, 200),
    listSeriesByTeacher(teacherId, studentId),
    listOccurrencesByTeacher(teacherId),
  ]);

  const occBySeries = new Map<string, typeof allOccurrences>();
  for (const occ of allOccurrences) {
    const arr = occBySeries.get(occ.seriesId);
    if (arr) arr.push(occ);
    else occBySeries.set(occ.seriesId, [occ]);
  }

  const now = Date.now();
  const rangeStart = now - 30 * DAY_MS;
  const rangeEnd = now + 60 * DAY_MS;
  const lessons: CalendarLesson[] = [];
  for (const series of seriesList) {
    lessons.push(
      ...expandSeriesOccurrences(series, student, occBySeries.get(series.id) ?? [], rangeStart, rangeEnd),
    );
  }
  lessons.sort((a, b) => a.startAt - b.startAt);

  return { student, transactions, lessons };
}

export async function createStudent(
  teacherId: string,
  input: {
    name: string;
    contact?: string;
    notes?: string;
    color?: string;
    defaultRateCents?: number;
    initialBalanceCents?: number;
  },
): Promise<Student> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80) {
    throw new ApiError("validation_error", "Student name must be 1 to 80 characters");
  }
  const contact = (input.contact ?? "").trim().slice(0, 120);
  const notes = (input.notes ?? "").trim().slice(0, 2000);
  const color = assertColor(input.color ?? "blue");
  const rawRate = input.defaultRateCents !== undefined
    ? input.defaultRateCents
    : (await getOrCreateTeacherSettings(teacherId)).defaultRateCents;
  const defaultRateCents = assertNonNegMoney(Math.round(rawRate), "Default rate");
  const initialBalanceCents = Math.round(input.initialBalanceCents ?? 0);
  if (!Number.isInteger(initialBalanceCents) || Math.abs(initialBalanceCents) > MAX_MONEY_CENTS) {
    throw new ApiError("validation_error", "Initial balance is out of range");
  }

  const now = Date.now();
  return withTransaction(async (trx) => {
    const student = await insertStudent(
      {
        id: newId(),
        teacherId,
        name,
        contact,
        notes,
        color,
        defaultRateCents,
        balanceCents: initialBalanceCents,
        now,
      },
      trx,
    );
    if (initialBalanceCents !== 0) {
      await insertTransaction(
        {
          id: newId(),
          studentId: student.id,
          teacherId,
          kind: initialBalanceCents > 0 ? "topup" : "adjustment",
          amountCents: initialBalanceCents,
          balanceAfterCents: initialBalanceCents,
          note: "Initial balance",
          createdAt: now,
        },
        trx,
      );
    }
    return student;
  });
}

export async function editStudent(
  teacherId: string,
  studentId: string,
  input: {
    name?: string;
    contact?: string;
    notes?: string;
    color?: string;
    defaultRateCents?: number;
    archived?: boolean;
  },
): Promise<Student> {
  const patch: Parameters<typeof updateStudent>[2] = { now: Date.now() };
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 80) {
      throw new ApiError("validation_error", "Student name must be 1 to 80 characters");
    }
    patch.name = name;
  }
  if (input.contact !== undefined) patch.contact = input.contact.trim().slice(0, 120);
  if (input.notes !== undefined) patch.notes = input.notes.trim().slice(0, 2000);
  if (input.color !== undefined) patch.color = assertColor(input.color);
  if (input.defaultRateCents !== undefined) {
    patch.defaultRateCents = assertNonNegMoney(Math.round(input.defaultRateCents), "Default rate");
  }
  if (input.archived !== undefined) {
    patch.archivedAt = input.archived ? Date.now() : null;
  }

  const updated = await updateStudent(studentId, teacherId, patch);
  if (!updated) throw new ApiError("not_found", "Student not found");
  return updated;
}

export async function topUpStudentBalance(
  teacherId: string,
  studentId: string,
  amountCents: number,
  note = "",
): Promise<{ student: Student; transaction: BalanceTransaction }> {
  const rounded = Math.round(amountCents);
  if (!Number.isInteger(rounded) || rounded <= 0 || rounded > MAX_MONEY_CENTS) {
    throw new ApiError("validation_error", "Top-up amount must be greater than zero");
  }
  const cleanNote = note.trim().slice(0, 200) || "Manual top-up";
  const now = Date.now();

  return withTransaction(async (trx) => {
    const newBalance = await adjustStudentBalanceRaw(studentId, teacherId, rounded, now, trx);
    if (newBalance === null) throw new ApiError("not_found", "Student not found");
    const transaction = await insertTransaction(
      {
        id: newId(),
        studentId,
        teacherId,
        kind: "topup",
        amountCents: rounded,
        balanceAfterCents: newBalance,
        note: cleanNote,
        createdAt: now,
      },
      trx,
    );
    const student = await findStudentById(studentId, teacherId, trx);
    if (!student) throw new ApiError("not_found", "Student not found");
    return { student, transaction };
  });
}

export async function adjustStudentBalance(
  teacherId: string,
  studentId: string,
  deltaCents: number,
  note = "",
): Promise<{ student: Student; transaction: BalanceTransaction }> {
  const rounded = Math.round(deltaCents);
  if (!Number.isInteger(rounded) || rounded === 0 || Math.abs(rounded) > MAX_MONEY_CENTS) {
    throw new ApiError("validation_error", "Adjustment amount must be non-zero");
  }
  const cleanNote = note.trim().slice(0, 200) || "Balance adjustment";
  const now = Date.now();

  return withTransaction(async (trx) => {
    const newBalance = await adjustStudentBalanceRaw(studentId, teacherId, rounded, now, trx);
    if (newBalance === null) throw new ApiError("not_found", "Student not found");
    const transaction = await insertTransaction(
      {
        id: newId(),
        studentId,
        teacherId,
        kind: "adjustment",
        amountCents: rounded,
        balanceAfterCents: newBalance,
        note: cleanNote,
        createdAt: now,
      },
      trx,
    );
    const student = await findStudentById(studentId, teacherId, trx);
    if (!student) throw new ApiError("not_found", "Student not found");
    return { student, transaction };
  });
}

export async function removeStudent(teacherId: string, studentId: string): Promise<void> {
  const removed = await deleteStudent(studentId, teacherId);
  if (!removed) throw new ApiError("not_found", "Student not found");
}
