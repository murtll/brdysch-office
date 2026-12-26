import type { BalanceTransaction, CalendarLesson, TeacherRelation } from "@shared/types";
import { api } from "./client";

export async function listTeachers(): Promise<TeacherRelation[]> {
  const res = await api.get<{ teachers: TeacherRelation[] }>("/teachers");
  return res.teachers;
}

export async function getTeacherDetail(studentRecordId: string): Promise<{
  teacher: TeacherRelation;
  transactions: BalanceTransaction[];
  lessons: CalendarLesson[];
}> {
  return api.get<{
    teacher: TeacherRelation;
    transactions: BalanceTransaction[];
    lessons: CalendarLesson[];
  }>(`/teachers/${encodeURIComponent(studentRecordId)}`);
}
