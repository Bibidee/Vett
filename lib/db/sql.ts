import { neon } from "@neondatabase/serverless";
import type { Db } from "./migrations";

export type { Db };

export function neonDb(url: string): Db {
  const sql = neon(url);
  return {
    query: async <T,>(text: string, params: unknown[] = []) => (await sql.query(text, params)) as T[],
    tx: async (stmts) => { await sql.transaction(stmts.map((s) => sql.query(s.text, s.params ?? []))); },
  };
}

/** PGlite adapter (tests only). Typed loosely so the production bundle never imports PGlite. */
export function pgliteDb(pg: { query: (t: string, p?: unknown[]) => Promise<{ rows: unknown[] }>; transaction: (fn: (tx: { query: (t: string, p?: unknown[]) => Promise<unknown> }) => Promise<void>) => Promise<unknown> }): Db {
  return {
    query: async <T,>(text: string, params: unknown[] = []) => (await pg.query(text, params)).rows as T[],
    tx: async (stmts) => { await pg.transaction(async (t) => { for (const s of stmts) await t.query(s.text, s.params ?? []); }); },
  };
}
