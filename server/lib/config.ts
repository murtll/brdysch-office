import { resolve } from "node:path";

function readInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

const nodeEnv = process.env.NODE_ENV?.trim() || "development";
const databaseUrl = process.env.DATABASE_URL?.trim() || "postgres://postgres:postgres@localhost:5432/brdysch_office";

export const config = {
  port: readInt("PORT", 3000),
  databaseUrl,
  database: {
    poolMax: readInt("DATABASE_POOL_MAX", 10),
    statementTimeoutMs: readInt("DATABASE_STATEMENT_TIMEOUT_MS", 10_000),
    idleInTransactionTimeoutMs: readInt("DATABASE_IDLE_TX_TIMEOUT_MS", 30_000),
    slowQueryMs: readInt("DATABASE_SLOW_QUERY_MS", 200),
  },
  idServiceUrl:
    process.env.ID_SERVICE_URL?.trim().replace(/\/+$/, "") || "http://localhost:3002",
  idPublicUrl:
    process.env.ID_PUBLIC_URL?.trim().replace(/\/+$/, "") ||
    (nodeEnv === "production" ? "https://id.brdysch.online" : "http://localhost:5175"),
  boardsPublicUrl:
    process.env.BOARDS_PUBLIC_URL?.trim().replace(/\/+$/, "") ||
    (nodeEnv === "production" ? "https://brdysch.online" : "http://localhost:5173"),
  cardsPublicUrl:
    process.env.CARDS_PUBLIC_URL?.trim().replace(/\/+$/, "") ||
    (nodeEnv === "production" ? "https://cards.brdysch.online" : "http://localhost:5176"),
  nodeEnv,
} as const;

export const isProduction = config.nodeEnv === "production";
export const CLIENT_DIST_DIR = resolve(process.cwd(), "dist/client");
