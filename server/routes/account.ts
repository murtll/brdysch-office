import type { FastifyInstance } from "fastify";
import { MAX_MONEY_CENTS } from "../../shared/constants";
import { isValidTimeZone } from "../../shared/schedule";
import type { CurrencyCode, Theme } from "../../shared/types";
import { resolveIdSession, updateIdTheme } from "../auth/idClient";
import { requireUser, toPublicUser } from "../auth/session";
import {
  deleteTeacherData,
  updateTeacherCurrency,
  updateTeacherDefaultRate,
  updateTeacherTimezone,
} from "../db/teacherSettings";
import { ApiError } from "../lib/errors";
import { CurrencyBody, DefaultRateBody, ThemeBody, TimezoneBody, USER_ID_PARAM } from "./schemas";

export async function accountRoutes(app: FastifyInstance): Promise<void> {
  app.patch("/account/theme", { schema: { body: ThemeBody } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const theme = (request.body as { theme: Theme }).theme;
    const idUser = await updateIdTheme(user.id, theme);
    return {
      user: toPublicUser(idUser, {
        currency: user.currency,
        timezone: user.timezone,
        defaultRateCents: user.defaultRateCents,
      }),
    };
  });

  app.patch("/account/currency", { schema: { body: CurrencyBody } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const currency = (request.body as { currency: CurrencyCode }).currency;
    const settings = await updateTeacherCurrency(user.id, currency);
    const resolved = await resolveIdSession(request.headers.cookie);
    if (!resolved) throw new ApiError("unauthenticated");
    return { user: toPublicUser(resolved.user, settings) };
  });

  app.patch("/account/timezone", { schema: { body: TimezoneBody } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const timezone = (request.body as { timezone: string }).timezone.trim();
    if (!isValidTimeZone(timezone)) throw new ApiError("validation_error", "Invalid timezone");
    const settings = await updateTeacherTimezone(user.id, timezone);
    const resolved = await resolveIdSession(request.headers.cookie);
    if (!resolved) throw new ApiError("unauthenticated");
    return { user: toPublicUser(resolved.user, settings) };
  });

  app.patch("/account/default-rate", { schema: { body: DefaultRateBody } }, async (request, reply) => {
    const user = await requireUser(request, reply);
    const raw = (request.body as { defaultRateCents: number }).defaultRateCents;
    const defaultRateCents = Math.round(raw);
    if (!Number.isInteger(defaultRateCents) || defaultRateCents < 0 || defaultRateCents > MAX_MONEY_CENTS) {
      throw new ApiError("validation_error", "Default hourly rate is out of range");
    }
    const settings = await updateTeacherDefaultRate(user.id, defaultRateCents);
    const resolved = await resolveIdSession(request.headers.cookie);
    if (!resolved) throw new ApiError("unauthenticated");
    return { user: toPublicUser(resolved.user, settings) };
  });
}

export async function internalRoutes(app: FastifyInstance): Promise<void> {
  app.delete("/internal/users/:userId", { schema: { params: USER_ID_PARAM } }, async (request, reply) => {
    const { userId } = request.params as { userId: string };
    await deleteTeacherData(userId);
    return reply.code(204).send();
  });
}
