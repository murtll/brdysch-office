import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { TypeBoxValidatorCompiler, type TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import type { ApiErrorCode } from "../shared/types";
import { applyMigrations } from "./db/index";
import { CLIENT_DIST_DIR, config, isProduction } from "./lib/config";
import { ApiError } from "./lib/errors";
import { accountRoutes, internalRoutes } from "./routes/account";
import { authRoutes } from "./routes/auth";
import { scheduleRoutes } from "./routes/schedule";
import { inviteRoutes } from "./routes/invites";
import { studentRoutes } from "./routes/students";
import { teacherRoutes } from "./routes/teachers";

const JSON_BODY_LIMIT = 4 * 1024 * 1024;

function csrfGuard(request: FastifyRequest): void {
  if (request.url.startsWith("/internal/")) return;
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") return;

  const origin = request.headers.origin;
  if (origin !== undefined) {
    const host = request.headers.host;
    const allowed = host === undefined ? [] : [`http://${host}`, `https://${host}`];
    if (!allowed.includes(origin)) throw new ApiError("forbidden", "Cross-origin request rejected");
  }

  const contentLength = Number(request.headers["content-length"] ?? 0);
  const hasBody = contentLength > 0 || request.headers["transfer-encoding"] !== undefined;
  if (!hasBody) return;

  const contentType = (request.headers["content-type"] ?? "").toLowerCase();
  if (!contentType.startsWith("application/json")) {
    throw new ApiError("unsupported_media_type", "Expected a JSON body");
  }
}

export async function buildApp(): Promise<FastifyInstance> {
  await applyMigrations();

  const app = Fastify({
    logger: config.nodeEnv === "test" ? false : { level: "info" },
    bodyLimit: JSON_BODY_LIMIT,
  })
    .withTypeProvider<TypeBoxTypeProvider>()
    .setValidatorCompiler(TypeBoxValidatorCompiler);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      return reply.code(error.status).send({ error: { code: error.code, message: error.message } });
    }
    const candidate = error as { statusCode?: unknown; code?: unknown; message?: string };
    const status = typeof candidate.statusCode === "number" ? candidate.statusCode : 500;
    const message = error instanceof Error ? error.message : "Request failed";
    if (status < 500) {
      const code: ApiErrorCode = status === 415 ? "unsupported_media_type" : "validation_error";
      return reply.code(status).send({ error: { code, message } });
    }
    request.log.error(error);
    return reply.code(500).send({ error: { code: "internal_error", message: "Something went wrong" } });
  });

  await app.register(cookie);

  const clientDist = isProduction && existsSync(join(CLIENT_DIST_DIR, "index.html")) ? CLIENT_DIST_DIR : null;
  if (clientDist !== null) {
    await app.register(fastifyStatic, { root: clientDist, prefix: "/", decorateReply: false, wildcard: false });
  }
  const indexHtml = clientDist === null ? null : readFileSync(join(clientDist, "index.html"), "utf8");

  app.addHook("onRequest", async (request) => csrfGuard(request));

  app.setNotFoundHandler((request, reply) => {
    const wantsDocument = request.method === "GET" || request.method === "HEAD";
    const reserved = request.url.startsWith("/api") || request.url.startsWith("/internal");
    if (wantsDocument && !reserved && indexHtml !== null) {
      return reply.type("text/html; charset=utf-8").send(indexHtml);
    }
    return reply.code(404).send({ error: { code: "not_found", message: "Not found" } });
  });

  app.get("/api/health", async () => ({ ok: true }));

  await app.register(
    async (api) => {
      await api.register(authRoutes);
      await api.register(accountRoutes);
      await api.register(studentRoutes);
      await api.register(teacherRoutes);
      await api.register(inviteRoutes);
      await api.register(scheduleRoutes);
    },
    { prefix: "/api" },
  );

  await app.register(internalRoutes);

  return app;
}
