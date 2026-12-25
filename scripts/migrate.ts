import { applyMigrations, closeDb } from "../server/db/index";

try {
  await applyMigrations();
  console.log("Migrations applied.");
} finally {
  await closeDb();
}
