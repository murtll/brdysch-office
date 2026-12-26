import { db, type Db } from "./index";

export interface TeacherInviteRecord {
  id: string;
  teacherId: string;
  studentId: string | null;
  tokenHash: string;
  displayToken: string | null;
  expiresAt: number | null;
  maxUses: number | null;
  uses: number;
  revoked: boolean;
  createdAt: number;
}

interface InviteRow {
  id: string;
  teacher_id: string;
  student_id: string | null;
  token_hash: string;
  display_token: string | null;
  expires_at: string | number | null;
  max_uses: string | number | null;
  uses: string | number;
  revoked: boolean | number;
  created_at: string | number;
}

function rowToInvite(row: InviteRow): TeacherInviteRecord {
  return {
    id: row.id,
    teacherId: row.teacher_id,
    studentId: row.student_id,
    tokenHash: row.token_hash,
    displayToken: row.display_token,
    expiresAt: row.expires_at === null ? null : Number(row.expires_at),
    maxUses: row.max_uses === null ? null : Number(row.max_uses),
    uses: Number(row.uses),
    revoked: row.revoked === true || Number(row.revoked) === 1,
    createdAt: Number(row.created_at),
  };
}

export async function insertInvite(input: TeacherInviteRecord, conn: Db = db): Promise<void> {
  await conn
    .insertInto("teacher_invites")
    .values({
      id: input.id,
      teacher_id: input.teacherId,
      student_id: input.studentId,
      token_hash: input.tokenHash,
      display_token: input.displayToken,
      expires_at: input.expiresAt,
      max_uses: input.maxUses,
      uses: input.uses,
      revoked: input.revoked,
      created_at: input.createdAt,
    })
    .execute();
}

export async function findInviteByTokenHash(tokenHash: string, conn: Db = db): Promise<TeacherInviteRecord | null> {
  const row = await conn
    .selectFrom("teacher_invites")
    .selectAll()
    .where("token_hash", "=", tokenHash)
    .executeTakeFirst();
  return row ? rowToInvite(row as InviteRow) : null;
}

export async function findActiveGeneralInvite(teacherId: string, conn: Db = db): Promise<TeacherInviteRecord | null> {
  const row = await conn
    .selectFrom("teacher_invites")
    .selectAll()
    .where("teacher_id", "=", teacherId)
    .where("student_id", "is", null)
    .where("revoked", "=", false)
    .where("display_token", "is not", null)
    .orderBy("created_at", "desc")
    .executeTakeFirst();
  return row ? rowToInvite(row as InviteRow) : null;
}

export async function revokeGeneralInvites(teacherId: string, conn: Db = db): Promise<void> {
  await conn
    .updateTable("teacher_invites")
    .set({ revoked: true, display_token: null })
    .where("teacher_id", "=", teacherId)
    .where("student_id", "is", null)
    .where("revoked", "=", false)
    .execute();
}

export async function revokeStudentInvites(studentId: string, conn: Db = db): Promise<void> {
  await conn
    .updateTable("teacher_invites")
    .set({ revoked: true, display_token: null })
    .where("student_id", "=", studentId)
    .where("revoked", "=", false)
    .execute();
}

export async function consumeInviteUse(id: string, maxUses: number | null, conn: Db = db): Promise<void> {
  await conn
    .updateTable("teacher_invites")
    .set({
      uses: (eb) => eb("uses", "+", 1),
      ...(maxUses !== null
        ? {
            revoked: (eb) =>
              eb
                .case()
                .when(eb("uses", "+", 1), ">=", maxUses)
                .then(true)
                .else(eb.ref("revoked"))
                .end(),
          }
        : {}),
    })
    .where("id", "=", id)
    .execute();
}
