// Applies versioned migrations (lib/db/migrations.ts) before `next build`. Prints no connection details.
// Uses Node's built-in TypeScript type stripping to import the single source of truth for migrations.
import { neon } from "@neondatabase/serverless";
import { runMigrations } from "../lib/db/migrations.ts";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) { console.log("migrate: no DATABASE_URL, skipping"); process.exit(0); }
const sql = neon(url);
const db = {
  query: async (text, params = []) => sql.query(text, params),
  tx: async (stmts) => { await sql.transaction(stmts.map((s) => sql.query(s.text, s.params ?? []))); },
};
const applied = await runMigrations(db, (s) => console.log(`migrate: ${s}`));
console.log(`migrate: ${applied.length ? `applied ${applied.join(", ")}` : "up to date"}`);
