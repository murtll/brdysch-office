import { createHash, randomBytes } from "node:crypto";
import { STUDENT_COLORS } from "../../shared/constants";
import type { InvitePreview, ReferralInvite, UserPublic } from "../../shared/types";
import { fetchIdUser } from "../auth/idClient";
import { withTransaction } from "../db/index";
import {
  consumeInviteUse,
  findActiveGeneralInvite,
  findInviteByTokenHash,
  insertInvite,
  revokeGeneralInvites,
  revokeStudentInvites,
  type TeacherInviteRecord,
} from "../db/invites";
import {
  findStudentById,
  findStudentByTeacherAndUser,
  findUnlinkedStudentByEmailForTeacher,
  insertStudent,
  linkStudentUser,
  listStudentsByTeacher,
  updateStudent,
} from "../db/students";
import { getOrCreateTeacherSettings } from "../db/teacherSettings";
import { ApiError } from "../lib/errors";
import { newId } from "../lib/ids";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function isValidTokenFormat(token: string): boolean {
  return /^[A-Za-z0-9_-]{16,128}$/.test(token);
}

function assertUsableInvite(invite: TeacherInviteRecord | null): TeacherInviteRecord {
  if (!invite) throw new ApiError("invite_invalid");
  if (invite.revoked) throw new ApiError("invite_revoked");
  if (invite.expiresAt !== null && invite.expiresAt <= Date.now()) throw new ApiError("invite_expired");
  if (invite.maxUses !== null && invite.uses >= invite.maxUses) throw new ApiError("invite_exhausted");
  return invite;
}

export async function getOrCreateReferralInvite(teacherId: string): Promise<ReferralInvite> {
  const existing = await findActiveGeneralInvite(teacherId);
  if (existing && existing.displayToken && (existing.expiresAt === null || existing.expiresAt > Date.now())) {
    return {
      id: existing.id,
      url: `/invite/${existing.displayToken}`,
      uses: existing.uses,
      createdAt: existing.createdAt,
    };
  }
  return rotateReferralInvite(teacherId);
}

export async function rotateReferralInvite(teacherId: string): Promise<ReferralInvite> {
  const token = randomBytes(24).toString("base64url");
  const now = Date.now();
  const id = newId();
  await withTransaction(async (trx) => {
    await revokeGeneralInvites(teacherId, trx);
    await insertInvite(
      {
        id,
        teacherId,
        studentId: null,
        tokenHash: hashToken(token),
        displayToken: token,
        expiresAt: null,
        maxUses: null,
        uses: 0,
        revoked: false,
        createdAt: now,
      },
      trx,
    );
  });
  return { id, url: `/invite/${token}`, uses: 0, createdAt: now };
}

export async function createStudentInvite(teacherId: string, studentId: string): Promise<{ url: string }> {
  const student = await findStudentById(studentId, teacherId);
  if (!student) throw new ApiError("not_found", "Student not found");
  if (student.studentUserId !== null) {
    throw new ApiError("conflict", "This student is already linked to a Brdysch ID account");
  }
  const token = randomBytes(24).toString("base64url");
  const now = Date.now();
  await withTransaction(async (trx) => {
    await revokeStudentInvites(studentId, trx);
    await insertInvite(
      {
        id: newId(),
        teacherId,
        studentId,
        tokenHash: hashToken(token),
        displayToken: null,
        expiresAt: now + 14 * 24 * 60 * 60 * 1000,
        maxUses: 1,
        uses: 0,
        revoked: false,
        createdAt: now,
      },
      trx,
    );
  });
  return { url: `/invite/${token}` };
}

export async function previewInvite(token: string, idPublicUrl: string): Promise<InvitePreview> {
  if (!isValidTokenFormat(token)) throw new ApiError("invite_invalid");
  const invite = assertUsableInvite(await findInviteByTokenHash(hashToken(token)));
  const teacher = await fetchIdUser(invite.teacherId).catch(() => null);
  let studentName: string | null = null;
  if (invite.studentId !== null) {
    const stu = await findStudentById(invite.studentId, invite.teacherId);
    studentName = stu?.name ?? null;
  }
  return {
    teacherId: invite.teacherId,
    teacherName: teacher?.name ?? "Teacher",
    teacherAvatarUrl: teacher?.avatarUrl ? `${idPublicUrl}${teacher.avatarUrl}` : null,
    studentName,
    expiresAt: invite.expiresAt,
  };
}

export async function acceptInvite(
  user: Pick<UserPublic, "id" | "name" | "email">,
  token: string,
): Promise<{ studentRecordId: string; teacherId: string; alreadyLinked: boolean }> {
  if (!isValidTokenFormat(token)) throw new ApiError("invite_invalid");
  const rawHash = hashToken(token);

  return withTransaction(async (trx) => {
    const invite = assertUsableInvite(await findInviteByTokenHash(rawHash, trx));
    if (invite.teacherId === user.id) {
      throw new ApiError("conflict", "You cannot join as your own student");
    }

    const now = Date.now();

    if (invite.studentId !== null) {
      const target = await findStudentById(invite.studentId, invite.teacherId, trx);
      if (!target) throw new ApiError("invite_invalid");
      if (target.studentUserId === user.id) {
        return { studentRecordId: target.id, teacherId: invite.teacherId, alreadyLinked: true };
      }
      if (target.studentUserId !== null) {
        throw new ApiError("conflict", "This invite link was already claimed by another account");
      }
      const existingSameTeacher = await findStudentByTeacherAndUser(invite.teacherId, user.id, trx);
      if (existingSameTeacher) {
        throw new ApiError("already_member");
      }
      await linkStudentUser(target.id, invite.teacherId, user.id, now, trx);
      await consumeInviteUse(invite.id, invite.maxUses, trx);
      return { studentRecordId: target.id, teacherId: invite.teacherId, alreadyLinked: false };
    }

    const existing = await findStudentByTeacherAndUser(invite.teacherId, user.id, trx);
    if (existing) {
      if (existing.archivedAt !== null) {
        await updateStudent(existing.id, invite.teacherId, { archivedAt: null, now }, trx);
      }
      return { studentRecordId: existing.id, teacherId: invite.teacherId, alreadyLinked: true };
    }

    // Match an existing manual student card of THIS teacher by email in `contact`.
    const matchedByEmail = await findUnlinkedStudentByEmailForTeacher(invite.teacherId, user.email, trx);
    if (matchedByEmail) {
      await linkStudentUser(matchedByEmail.id, invite.teacherId, user.id, now, trx);
      if (matchedByEmail.archivedAt !== null) {
        await updateStudent(matchedByEmail.id, invite.teacherId, { archivedAt: null, now }, trx);
      }
      await consumeInviteUse(invite.id, invite.maxUses, trx);
      return { studentRecordId: matchedByEmail.id, teacherId: invite.teacherId, alreadyLinked: false };
    }

    const [teacherStudents, teacherSettings] = await Promise.all([
      listStudentsByTeacher(invite.teacherId, { includeArchived: true }, trx),
      getOrCreateTeacherSettings(invite.teacherId, trx),
    ]);
    const color = STUDENT_COLORS[teacherStudents.length % STUDENT_COLORS.length] ?? "blue";
    const created = await insertStudent(
      {
        id: newId(),
        teacherId: invite.teacherId,
        studentUserId: user.id,
        name: user.name,
        contact: user.email,
        notes: "",
        color,
        defaultRateCents: teacherSettings.defaultRateCents,
        balanceCents: 0,
        now,
      },
      trx,
    );
    await consumeInviteUse(invite.id, invite.maxUses, trx);
    return { studentRecordId: created.id, teacherId: invite.teacherId, alreadyLinked: false };
  });
}
