// Applies ./drizzle migrations to DATABASE_URL. The embedded database migrates itself at startup.
import { existsSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
if (!process.env.DATABASE_URL) {
  console.log("DATABASE_URL is empty: the embedded database migrates itself when the app starts.");
  process.exit(0);
}
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
await sql.end();
console.log("Migrations applied.");
