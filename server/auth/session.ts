import type { FastifyReply, FastifyRequest } from "fastify";
import type { UserPublic } from "../../shared/types";
import { getOrCreateTeacherSettings } from "../db/teacherSettings";
import { config } from "../lib/config";
import { ApiError } from "../lib/errors";
import { resolveIdSession, type IdUser } from "./idClient";

export function toPublicUser(
  idUser: IdUser,
  settings: { currency: UserPublic["currency"]; timezone: string; defaultRateCents: number },
): UserPublic {
  return {
    id: idUser.id,
    email: idUser.email,
    name: idUser.name,
    avatarUrl: idUser.avatarUrl ? `${config.idPublicUrl}${idUser.avatarUrl}` : null,
    theme: idUser.theme,
    currency: settings.currency,
    timezone: settings.timezone,
    defaultRateCents: settings.defaultRateCents,
    createdAt: idUser.createdAt,
  };
}

export async function requireUser(
  request: FastifyRequest,
  reply?: FastifyReply,
  opts?: { browserTimezone?: string },
): Promise<UserPublic> {
  const resolved = await resolveIdSession(request.headers.cookie);
  if (!resolved) throw new ApiError("unauthenticated");
  if (resolved.setCookie && reply) {
    reply.header("set-cookie", resolved.setCookie);
  }
  const settings = await getOrCreateTeacherSettings(resolved.user.id, undefined, opts?.browserTimezone);
  return toPublicUser(resolved.user, settings);
}
