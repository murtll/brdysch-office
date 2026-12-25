import { applyMigrations, closeDb, query } from "../server/db/index";

try {
  await query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await applyMigrations();
  console.log("Database reset complete.");
} finally {
  await closeDb();
}
