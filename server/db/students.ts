import { sql } from "kysely";
import type { Student, StudentColor } from "../../shared/types";
import { db, type Db } from "./index";

export interface StudentRow {
  id: string;
  teacher_id: string;
  student_user_id: string | null;
  name: string;
  contact: string;
  notes: string;
  color: StudentColor;
  default_rate_cents: string | number;
  balance_cents: string | number;
  archived_at: string | number | null;
  created_at: string | number;
  updated_at: string | number;
}

export function rowToStudent(row: StudentRow): Student {
  return {
    id: row.id,
    teacherId: row.teacher_id,
    studentUserId: row.student_user_id,
    name: row.name,
    contact: row.contact,
    notes: row.notes,
    color: row.color,
    defaultRateCents: Number(row.default_rate_cents),
    balanceCents: Number(row.balance_cents),
    archivedAt: row.archived_at === null ? null : Number(row.archived_at),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export async function listStudentsByTeacher(
  teacherId: string,
  opts: { includeArchived?: boolean } = {},
  conn: Db = db,
): Promise<Student[]> {
  let q = conn.selectFrom("students").selectAll().where("teacher_id", "=", teacherId);
  if (!opts.includeArchived) {
    q = q.where("archived_at", "is", null);
  }
  const rows = await q.orderBy("archived_at", "asc").orderBy("name", "asc").execute();
  return rows.map((r) => rowToStudent(r as StudentRow));
}

export async function findStudentById(
  studentId: string,
  teacherId: string,
  conn: Db = db,
): Promise<Student | null> {
  const row = await conn
    .selectFrom("students")
    .selectAll()
    .where("id", "=", studentId)
    .where("teacher_id", "=", teacherId)
    .executeTakeFirst();
  return row ? rowToStudent(row as StudentRow) : null;
}

export async function insertStudent(
  input: {
    id: string;
    teacherId: string;
    studentUserId?: string | null;
    name: string;
    contact: string;
    notes: string;
    color: StudentColor;
    defaultRateCents: number;
    balanceCents: number;
    now: number;
  },
  conn: Db = db,
): Promise<Student> {
  await conn
    .insertInto("students")
    .values({
      id: input.id,
      teacher_id: input.teacherId,
      student_user_id: input.studentUserId ?? null,
      name: input.name,
      contact: input.contact,
      notes: input.notes,
      color: input.color,
      default_rate_cents: input.defaultRateCents,
      balance_cents: input.balanceCents,
      archived_at: null,
      created_at: input.now,
      updated_at: input.now,
    })
    .execute();
  return {
    id: input.id,
    teacherId: input.teacherId,
    studentUserId: input.studentUserId ?? null,
    name: input.name,
    contact: input.contact,
    notes: input.notes,
    color: input.color,
    defaultRateCents: input.defaultRateCents,
    balanceCents: input.balanceCents,
    archivedAt: null,
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export async function updateStudent(
  studentId: string,
  teacherId: string,
  patch: {
    name?: string;
    contact?: string;
    notes?: string;
    color?: StudentColor;
    defaultRateCents?: number;
    archivedAt?: number | null;
    now: number;
  },
  conn: Db = db,
): Promise<Student | null> {
  const updates: Record<string, unknown> = { updated_at: patch.now };
  if (patch.name !== undefined) updates["name"] = patch.name;
  if (patch.contact !== undefined) updates["contact"] = patch.contact;
  if (patch.notes !== undefined) updates["notes"] = patch.notes;
  if (patch.color !== undefined) updates["color"] = patch.color;
  if (patch.defaultRateCents !== undefined) updates["default_rate_cents"] = patch.defaultRateCents;
  if (patch.archivedAt !== undefined) updates["archived_at"] = patch.archivedAt;

  const row = await conn
    .updateTable("students")
    .set(updates)
    .where("id", "=", studentId)
    .where("teacher_id", "=", teacherId)
    .returningAll()
    .executeTakeFirst();
  return row ? rowToStudent(row as StudentRow) : null;
}

/** Atomically adjusts student's balance_cents and returns the new balance. */
export async function adjustStudentBalanceRaw(
  studentId: string,
  teacherId: string,
  deltaCents: number,
  now: number,
  conn: Db = db,
): Promise<number | null> {
  const row = await conn
    .updateTable("students")
    .set({
      balance_cents: (eb) => eb("balance_cents", "+", deltaCents),
      updated_at: now,
    })
    .where("id", "=", studentId)
    .where("teacher_id", "=", teacherId)
    .returning("balance_cents")
    .executeTakeFirst();
  return row ? Number(row.balance_cents) : null;
}

export async function deleteStudent(studentId: string, teacherId: string, conn: Db = db): Promise<boolean> {
  const res = await conn
    .deleteFrom("students")
    .where("id", "=", studentId)
    .where("teacher_id", "=", teacherId)
    .executeTakeFirst();
  return Number(res.numDeletedRows ?? 0) > 0;
}

export async function listStudentLinksByUser(studentUserId: string, conn: Db = db): Promise<Student[]> {
  const rows = await conn
    .selectFrom("students")
    .selectAll()
    .where("student_user_id", "=", studentUserId)
    .orderBy("archived_at", "asc")
    .orderBy("created_at", "desc")
    .execute();
  return rows.map((r) => rowToStudent(r as StudentRow));
}

export async function findStudentLinkForUser(
  studentRecordId: string,
  studentUserId: string,
  conn: Db = db,
): Promise<Student | null> {
  const row = await conn
    .selectFrom("students")
    .selectAll()
    .where("id", "=", studentRecordId)
    .where("student_user_id", "=", studentUserId)
    .executeTakeFirst();
  return row ? rowToStudent(row as StudentRow) : null;
}

export async function findStudentByTeacherAndUser(
  teacherId: string,
  studentUserId: string,
  conn: Db = db,
): Promise<Student | null> {
  const row = await conn
    .selectFrom("students")
    .selectAll()
    .where("teacher_id", "=", teacherId)
    .where("student_user_id", "=", studentUserId)
    .executeTakeFirst();
  return row ? rowToStudent(row as StudentRow) : null;
}

export async function linkStudentUser(
  studentId: string,
  teacherId: string,
  studentUserId: string,
  now: number,
  conn: Db = db,
): Promise<Student | null> {
  const row = await conn
    .updateTable("students")
    .set({ student_user_id: studentUserId, updated_at: now })
    .where("id", "=", studentId)
    .where("teacher_id", "=", teacherId)
    .returningAll()
    .executeTakeFirst();
  return row ? rowToStudent(row as StudentRow) : null;
}

export async function findUnlinkedStudentByEmailForTeacher(
  teacherId: string,
  email: string,
  conn: Db = db,
): Promise<Student | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) return null;
  const row = await conn
    .selectFrom("students")
    .selectAll()
    .where("teacher_id", "=", teacherId)
    .where("student_user_id", "is", null)
    .where(sql<boolean>`lower(btrim(contact)) = ${normalized}`)
    .orderBy(sql`archived_at IS NOT NULL`, "asc")
    .orderBy("updated_at", "desc")
    .executeTakeFirst();
  return row ? rowToStudent(row as StudentRow) : null;
}
