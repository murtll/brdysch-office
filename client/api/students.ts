import type { BalanceTransaction, CalendarLesson, Student, StudentColor } from "@shared/types";
import { api } from "./client";

export async function listStudents(includeArchived = false): Promise<Student[]> {
  const res = await api.get<{ students: Student[] }>(
    `/students${includeArchived ? "?includeArchived=1" : ""}`,
  );
  return res.students;
}

export async function getStudentDetail(id: string): Promise<{
  student: Student;
  transactions: BalanceTransaction[];
  lessons: CalendarLesson[];
}> {
  return api.get<{
    student: Student;
    transactions: BalanceTransaction[];
    lessons: CalendarLesson[];
  }>(`/students/${encodeURIComponent(id)}`);
}

export async function createStudent(input: {
  name: string;
  contact?: string;
  notes?: string;
  color?: StudentColor;
  defaultRateCents?: number;
  initialBalanceCents?: number;
}): Promise<Student> {
  const res = await api.post<{ student: Student }>("/students", input);
  return res.student;
}

export async function updateStudent(
  id: string,
  input: {
    name?: string;
    contact?: string;
    notes?: string;
    color?: StudentColor;
    defaultRateCents?: number;
    archived?: boolean;
  },
): Promise<Student> {
  const res = await api.patch<{ student: Student }>(`/students/${encodeURIComponent(id)}`, input);
  return res.student;
}

export async function topUpStudent(
  id: string,
  amountCents: number,
  note?: string,
): Promise<{ student: Student; transaction: BalanceTransaction }> {
  return api.post<{ student: Student; transaction: BalanceTransaction }>(
    `/students/${encodeURIComponent(id)}/topup`,
    { amountCents, note },
  );
}

export async function adjustStudentBalance(
  id: string,
  deltaCents: number,
  note?: string,
): Promise<{ student: Student; transaction: BalanceTransaction }> {
  return api.post<{ student: Student; transaction: BalanceTransaction }>(
    `/students/${encodeURIComponent(id)}/adjust`,
    { deltaCents, note },
  );
}

export async function deleteStudent(id: string): Promise<void> {
  await api.del(`/students/${encodeURIComponent(id)}`);
}

export async function createStudentInvite(id: string): Promise<{ url: string }> {
  return api.post<{ url: string }>(`/students/${encodeURIComponent(id)}/invite`);
}
