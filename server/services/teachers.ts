import { expandSeriesOccurrences } from "../../shared/schedule";
import type { BalanceTransaction, CalendarLesson, TeacherRelation } from "../../shared/types";
import { fetchIdUser, fetchIdUsersBatch } from "../auth/idClient";
import { listOccurrencesByTeacher, listSeriesByTeacher } from "../db/schedule";
import { findStudentLinkForUser, listStudentLinksByUser } from "../db/students";
import { getOrCreateTeacherSettings } from "../db/teacherSettings";
import { listStudentTransactions } from "../db/transactions";
import { config } from "../lib/config";
import { ApiError } from "../lib/errors";
import { settlePastLessonsForTeacher } from "./settlement";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function listTeachersForStudent(studentUserId: string): Promise<TeacherRelation[]> {
  const initialLinks = await listStudentLinksByUser(studentUserId);
  if (initialLinks.length === 0) return [];

  const uniqueTeacherIds = Array.from(new Set(initialLinks.map((l) => l.teacherId)));
  await Promise.all(uniqueTeacherIds.map((tid) => settlePastLessonsForTeacher(tid)));

  const [links, idUsers, settingsList] = await Promise.all([
    listStudentLinksByUser(studentUserId),
    fetchIdUsersBatch(uniqueTeacherIds).catch(() => new Map()),
    Promise.all(uniqueTeacherIds.map((tid) => getOrCreateTeacherSettings(tid))),
  ]);
  const settingsMap = new Map(settingsList.map((s) => [s.userId, s]));

  return links.map((link) => {
    const teacher = idUsers.get(link.teacherId);
    const settings = settingsMap.get(link.teacherId);
    return {
      studentRecordId: link.id,
      teacherId: link.teacherId,
      teacherName: teacher?.name ?? "Teacher",
      teacherEmail: teacher?.email ?? "",
      teacherAvatarUrl: teacher?.avatarUrl ? `${config.idPublicUrl}${teacher.avatarUrl}` : null,
      currency: settings?.currency ?? "RUB",
      color: link.color,
      defaultRateCents: link.defaultRateCents,
      balanceCents: link.balanceCents,
      archivedAt: link.archivedAt,
      createdAt: link.createdAt,
    };
  });
}

export async function getTeacherDetailForStudent(
  studentUserId: string,
  studentRecordId: string,
): Promise<{
  teacher: TeacherRelation;
  transactions: BalanceTransaction[];
  lessons: CalendarLesson[];
}> {
  const initial = await findStudentLinkForUser(studentRecordId, studentUserId);
  if (!initial) throw new ApiError("not_found", "Teacher relation not found");

  await settlePastLessonsForTeacher(initial.teacherId);

  const link = await findStudentLinkForUser(studentRecordId, studentUserId);
  if (!link) throw new ApiError("not_found", "Teacher relation not found");

  const [idTeacher, settings, transactions, seriesList, allOccurrences] = await Promise.all([
    fetchIdUser(link.teacherId).catch(() => null),
    getOrCreateTeacherSettings(link.teacherId),
    listStudentTransactions(link.id, link.teacherId, 200),
    listSeriesByTeacher(link.teacherId, link.id),
    listOccurrencesByTeacher(link.teacherId),
  ]);

  const teacherName = idTeacher?.name ?? "Teacher";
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
      ...expandSeriesOccurrences(
        series,
        link,
        occBySeries.get(series.id) ?? [],
        rangeStart,
        rangeEnd,
        { viewerRole: "student", teacherName, currency: settings.currency },
      ),
    );
  }
  lessons.sort((a, b) => a.startAt - b.startAt);

  return {
    teacher: {
      studentRecordId: link.id,
      teacherId: link.teacherId,
      teacherName,
      teacherEmail: idTeacher?.email ?? "",
      teacherAvatarUrl: idTeacher?.avatarUrl ? `${config.idPublicUrl}${idTeacher.avatarUrl}` : null,
      currency: settings.currency,
      color: link.color,
      defaultRateCents: link.defaultRateCents,
      balanceCents: link.balanceCents,
      archivedAt: link.archivedAt,
      createdAt: link.createdAt,
    },
    transactions,
    lessons,
  };
}
