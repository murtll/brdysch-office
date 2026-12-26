import type { FastifyInstance } from "fastify";
import { Type } from "@fastify/type-provider-typebox";
import { requireUser } from "../auth/session";
import { config } from "../lib/config";
import {
  acceptInvite,
  getOrCreateReferralInvite,
  previewInvite,
  rotateReferralInvite,
} from "../services/invites";

const TOKEN_PARAM = Type.Object({ token: Type.String({ minLength: 1, maxLength: 128 }) });

export async function inviteRoutes(app: FastifyInstance): Promise<void> {
  app.get("/invites/referral", async (request, reply) => {
    const user = await requireUser(request, reply);
    return { invite: await getOrCreateReferralInvite(user.id) };
  });

  app.post("/invites/referral/rotate", async (request, reply) => {
    const user = await requireUser(request, reply);
    return { invite: await rotateReferralInvite(user.id) };
  });

  app.get("/invites/:token", { schema: { params: TOKEN_PARAM } }, async (request) => {
    const { token } = request.params as { token: string };
    return { preview: await previewInvite(token, config.idPublicUrl) };
  });

  app.post("/invites/:token/accept", { schema: { params: TOKEN_PARAM } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const { token } = request.params as { token: string };
    return acceptInvite(user, token);
  });
}
