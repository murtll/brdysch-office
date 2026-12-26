import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/session";
import { getTeacherDetailForStudent, listTeachersForStudent } from "../services/teachers";
import { ID_PARAM } from "./schemas";

export async function teacherRoutes(app: FastifyInstance): Promise<void> {
  app.get("/teachers", async (request, reply) => {
    const user = await requireUser(request, reply);
    return { teachers: await listTeachersForStudent(user.id) };
  });

  app.get("/teachers/:id", { schema: { params: ID_PARAM } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const { id } = request.params as { id: string };
    return getTeacherDetailForStudent(user.id, id);
  });
}
