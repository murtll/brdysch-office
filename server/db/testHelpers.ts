import { Client } from "pg";

const DEFAULT_URL = "postgres://postgres:postgres@localhost:5432/brdysch_office";
const FALLBACK_URL = "postgres://postgres:postgres@localhost:5432/postgres";

function baseUrl(): string {
  return process.env["DATABASE_URL_TEST"]?.trim() || process.env["DATABASE_URL"]?.trim() || DEFAULT_URL;
}

async function connectAdmin(url: string): Promise<{ client: Client; effectiveUrl: string }> {
  const client = new Client({ connectionString: url });
  try {
    await client.connect();
    return { client, effectiveUrl: url };
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "3D000" && url !== FALLBACK_URL) {
      await client.end().catch(() => undefined);
      const fallback = new Client({ connectionString: FALLBACK_URL });
      await fallback.connect();
      return { client: fallback, effectiveUrl: FALLBACK_URL };
    }
    throw error;
  }
}

export interface TestSchema {
  schema: string;
  cleanup: () => Promise<void>;
}

export async function createTestSchema(prefix: string): Promise<TestSchema> {
  const schema = `${prefix}_${Math.random().toString(36).slice(2, 10)}`.replace(/[^a-z0-9_]/gi, "_").toLowerCase();
  const { client: admin, effectiveUrl } = await connectAdmin(baseUrl());
  await admin.query(`CREATE SCHEMA "${schema}"`);
  await admin.end();

  const scoped = new URL(effectiveUrl);
  scoped.searchParams.set("options", `-c search_path=${schema}`);
  process.env["DATABASE_URL"] = scoped.toString();
  process.env["DATABASE_URL_TEST"] = effectiveUrl;

  return {
    schema,
    cleanup: async () => {
      const drop = new Client({ connectionString: effectiveUrl });
      await drop.connect();
      await drop.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await drop.end();
    },
  };
}
