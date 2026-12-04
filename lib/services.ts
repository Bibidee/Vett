import "server-only";
import { env } from "./env";
import { neonDb, type Db } from "./db/sql";
import { runMigrations } from "./db/migrations";
import { sqlStore } from "./db/store-sql";
import { extractClaims, makeClient } from "./extract";
import { extractByPatterns } from "./extract/patterns";
import { extractWithOpenAI } from "./extract/openai";
import type { Claim } from "./types";
import { collectEvidence } from "./evidence";
import { memoSender, type MemoSender } from "./receipt";
import type { CheckDeps } from "./check";
import type { Store } from "./store";

const g = globalThis as unknown as { __vettStore?: Store; __vettSender?: MemoSender | null };

/** Local dev without DATABASE_URL: a migrated in-memory Postgres (PGlite). Never used in production. */
async function devDb(): Promise<Db> {
  const name = "@electric-sql/pglite"; // runtime-only import: keeps PGlite out of production bundles
  const { PGlite } = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ name)) as { PGlite: new () => never };
  const { pgliteDb } = await import("./db/sql");
  const db = pgliteDb(new PGlite());
  await runMigrations(db);
  return db;
}

/** Postgres (Neon) in every deployment; methods await lazy initialisation. */
export const store = (): Store => {
  if (g.__vettStore) return g.__vettStore;
  if (!env.databaseUrl && process.env.NODE_ENV === "production") throw new Error("DATABASE_URL missing");
  const ready: Promise<Store> = env.databaseUrl ? Promise.resolve(sqlStore(neonDb(env.databaseUrl))) : devDb().then(sqlStore);
  g.__vettStore = new Proxy({} as Store, { get: (_t, k) => (...a: unknown[]) => ready.then((s) => (s as unknown as Record<string, (...x: unknown[]) => unknown>)[k as string](...a)) });
  return g.__vettStore;
};

/** Receipt sender, or null when no key is configured. */
export const sender = (): MemoSender | null => {
  if (g.__vettSender !== undefined) return g.__vettSender;
  try { g.__vettSender = env.receiptKey ? memoSender({ rpcUrl: env.rpcUrl, secret: env.receiptKey }) : null; } catch { g.__vettSender = null; }
  return g.__vettSender;
};

export function deps(): CheckDeps {
  return {
    store: store(), rulesVersion: env.rulesVersion, network: env.network,
    extract: (text, token) => extract(text, token),
    collect: (token) => collectEvidence(token, { cg: { key: env.cgKey, timeoutMs: 5000 }, rpcUrl: env.dataRpcUrl }),
    sender: sender(),
  };
}

/**
 * OPENAI_API_KEY -> OpenAI; else LLM_API_KEY -> Anthropic; else patterns. If the LLM fails after its retry,
 * the free pattern extractor is used, and the card's `extractor` field says so.
 */
async function extract(text: string, token: string): Promise<{ claims: Claim[]; extractor: string }> {
  const llm = env.openaiKey
    ? { name: `openai:${env.llmModel}`, run: () => extractWithOpenAI(text, { apiKey: env.openaiKey, model: env.llmModel, token }) }
    : env.llmKey ? { name: `anthropic:${env.llmModel}`, run: () => extractClaims(text, { client: makeClient(env.llmKey), model: env.llmModel, token }) } : null;
  if (llm) {
    try { return { claims: await llm.run(), extractor: llm.name }; }
    catch (e) { console.error(JSON.stringify({ stage: "extract", level: "warn", fallback: "patterns", err: e instanceof Error ? e.message : "unknown" })); }
  }
  return { claims: extractByPatterns(text, token), extractor: "patterns:v2" };
}
