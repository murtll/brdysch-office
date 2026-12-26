import type { FastifyInstance } from "fastify";
import type { EditScope } from "../../shared/types";
import { requireUser } from "../auth/session";
import { ApiError } from "../lib/errors";
import { createLessonSeries, deleteLesson, getSchedule, updateLesson } from "../services/schedule";
import { settlePastLessonsForTeacher } from "../services/settlement";
import { CreateLessonBody, SERIES_OCCURRENCE_PARAMS, UpdateLessonBody } from "./schemas";

export async function scheduleRoutes(app: FastifyInstance): Promise<void> {
  app.get("/schedule", async (request, reply) => {
    const user = await requireUser(request, reply);
    const query = request.query as { from?: string; to?: string; studentId?: string; teacherId?: string };
    const from = Number(query.from);
    const to = Number(query.to);
    if (!Number.isFinite(from) || !Number.isFinite(to)) {
      throw new ApiError("validation_error", "Query parameters 'from' and 'to' must be timestamps");
    }
    return getSchedule(user.id, from, to, {
      studentId: query.studentId || undefined,
      teacherId: query.teacherId || undefined,
      viewerName: user.name,
    });
  });

  app.post("/schedule/settle", async (request, reply) => {
    const user = await requireUser(request, reply);
    return settlePastLessonsForTeacher(user.id);
  });

  app.post("/schedule/lessons", { schema: { body: CreateLessonBody } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const series = await createLessonSeries(user.id, request.body as Parameters<typeof createLessonSeries>[1]);
    return reply.code(201).send({ series });
  });

  app.patch(
    "/schedule/lessons/:seriesId/:originalDate",
    { schema: { params: SERIES_OCCURRENCE_PARAMS, body: UpdateLessonBody } },
    async (request, reply) => {
      const user = await requireUser(request, reply);
      const { seriesId, originalDate } = request.params as { seriesId: string; originalDate: string };
      return updateLesson(user.id, seriesId, originalDate, request.body as Parameters<typeof updateLesson>[3]);
    },
  );

  app.delete(
    "/schedule/lessons/:seriesId/:originalDate",
    { schema: { params: SERIES_OCCURRENCE_PARAMS } },
    async (request, reply) => {
      const user = await requireUser(request, reply);
      const { seriesId, originalDate } = request.params as { seriesId: string; originalDate: string };
      const query = request.query as { scope?: string };
      const rawScope = query.scope ?? "single";
      if (rawScope !== "single" && rawScope !== "following" && rawScope !== "all") {
        throw new ApiError("validation_error", "Invalid delete scope");
      }
      await deleteLesson(user.id, seriesId, originalDate, rawScope as EditScope);
      return reply.code(204).send();
    },
  );
}
