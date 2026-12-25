import { sql } from "kysely";
import { findDueOccurrences } from "../../shared/schedule";
import { withTransaction, type Db } from "../db/index";
import { listOccurrencesByTeacher, listSeriesByTeacher, upsertOccurrence } from "../db/schedule";
import { adjustStudentBalanceRaw, listStudentsByTeacher } from "../db/students";
import { insertTransaction } from "../db/transactions";
import { newId } from "../lib/ids";

/**
 * Settles all passed, uncharged lesson occurrences for `teacherId` up to `nowMs`.
 * Serialized per teacher via transaction-scoped PostgreSQL advisory lock so concurrent
 * requests never double-charge a lesson.
 */
export async function settlePastLessonsForTeacher(
  teacherId: string,
  nowMs = Date.now(),
  existingTrx?: Db,
): Promise<{ settledCount: number }> {
  const run = async (trx: Db): Promise<{ settledCount: number }> => {
    await sql`SELECT pg_advisory_xact_lock(hashtext(${`settle:${teacherId}`}))`.execute(trx);

    const [seriesList, occurrences, students] = await Promise.all([
      listSeriesByTeacher(teacherId, undefined, trx),
      listOccurrencesByTeacher(teacherId, trx),
      listStudentsByTeacher(teacherId, { includeArchived: true }, trx),
    ]);

    if (seriesList.length === 0) return { settledCount: 0 };

    const studentMap = new Map(students.map((s) => [s.id, s]));
    const occBySeries = new Map<string, typeof occurrences>();
    for (const occ of occurrences) {
      const arr = occBySeries.get(occ.seriesId);
      if (arr) arr.push(occ);
      else occBySeries.set(occ.seriesId, [occ]);
    }

    let settledCount = 0;

    for (const series of seriesList) {
      const seriesOccurrences = occBySeries.get(series.id) ?? [];
      const due = findDueOccurrences(series, seriesOccurrences, nowMs);
      if (due.length === 0) continue;

      const student = studentMap.get(series.studentId);
      if (!student) continue;

      for (const item of due) {
        const ov = item.override;
        await upsertOccurrence(
          {
            id: ov?.id ?? newId(),
            seriesId: series.id,
            teacherId,
            originalDate: item.originalDate,
            status: "completed",
            overrideStartAt: ov?.overrideStartAt ?? null,
            overrideDurationMin: ov?.overrideDurationMin ?? null,
            overridePriceCents: ov?.overridePriceCents ?? null,
            overrideTitle: ov?.overrideTitle ?? null,
            overrideNotes: ov?.overrideNotes ?? null,
            chargedCents: item.priceCents,
            chargedAt: nowMs,
            now: nowMs,
          },
          trx,
        );

        if (item.priceCents > 0) {
          const newBalance = await adjustStudentBalanceRaw(student.id, teacherId, -item.priceCents, nowMs, trx);
          if (newBalance !== null) {
            student.balanceCents = newBalance;
            const lessonLabel = ov?.overrideTitle ?? (series.title || "Lesson");
            await insertTransaction(
              {
                id: newId(),
                studentId: student.id,
                teacherId,
                kind: "lesson_charge",
                amountCents: -item.priceCents,
                balanceAfterCents: newBalance,
                note: `${lessonLabel} (${item.originalDate})`,
                seriesId: series.id,
                occurrenceDate: item.originalDate,
                createdAt: nowMs,
              },
              trx,
            );
          }
        }
        settledCount++;
      }
    }

    return { settledCount };
  };

  if (existingTrx) return run(existingTrx);
  return withTransaction(run);
}
