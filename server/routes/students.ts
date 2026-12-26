import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/session";
import { createStudentInvite } from "../services/invites";
import {
  adjustStudentBalance,
  createStudent,
  editStudent,
  getStudentDetail,
  listStudents,
  removeStudent,
  topUpStudentBalance,
} from "../services/students";
import {
  AdjustBalanceBody,
  CreateStudentBody,
  ID_PARAM,
  TopUpBody,
  UpdateStudentBody,
} from "./schemas";

export async function studentRoutes(app: FastifyInstance): Promise<void> {
  app.get("/students", async (request, reply) => {
    const user = await requireUser(request, reply);
    const query = request.query as { includeArchived?: string };
    const includeArchived = query.includeArchived === "1" || query.includeArchived === "true";
    const students = await listStudents(user.id, { includeArchived });
    return { students };
  });

  app.post("/students", { schema: { body: CreateStudentBody } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const body = request.body as {
      name: string;
      contact?: string;
      notes?: string;
      color?: string;
      defaultRateCents?: number;
      initialBalanceCents?: number;
    };
    const student = await createStudent(user.id, body);
    return reply.code(201).send({ student });
  });

  app.get("/students/:id", { schema: { params: ID_PARAM } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const { id } = request.params as { id: string };
    return getStudentDetail(user.id, id);
  });

  app.patch("/students/:id", { schema: { params: ID_PARAM, body: UpdateStudentBody } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const { id } = request.params as { id: string };
    const body = request.body as {
      name?: string;
      contact?: string;
      notes?: string;
      color?: string;
      defaultRateCents?: number;
      archived?: boolean;
    };
    const student = await editStudent(user.id, id, body);
    return { student };
  });

  app.post("/students/:id/topup", { schema: { params: ID_PARAM, body: TopUpBody } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const { id } = request.params as { id: string };
    const body = request.body as { amountCents: number; note?: string };
    return topUpStudentBalance(user.id, id, body.amountCents, body.note);
  });

  app.post("/students/:id/adjust", { schema: { params: ID_PARAM, body: AdjustBalanceBody } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const { id } = request.params as { id: string };
    const body = request.body as { deltaCents: number; note?: string };
    return adjustStudentBalance(user.id, id, body.deltaCents, body.note);
  });

  app.post("/students/:id/invite", { schema: { params: ID_PARAM } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const { id } = request.params as { id: string };
    return createStudentInvite(user.id, id);
  });

  app.delete("/students/:id", { schema: { params: ID_PARAM } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const { id } = request.params as { id: string };
    await removeStudent(user.id, id);
    return reply.code(204).send();
  });
}
