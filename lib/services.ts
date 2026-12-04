import "server-only";
import { env } from "./env";
import { pgStore } from "./db/pg";
import { extractClaims, makeClient } from "./extract";
import { extractByPatterns } from "./extract/patterns";
import { extractWithOpenAI } from "./extract/openai";
import type { Claim } from "./types";
import { collectEvidence } from "./evidence";
import { sendMemo } from "./receipt";
import type { CheckDeps } from "./check";
import type { Store } from "./store";

import { MemoryStore } from "./store";
const g = globalThis as unknown as { __vettStore?: Store };
/** Postgres in every deployment. Local dev without DATABASE_URL gets an in-memory store (never in production). */
export const store = (): Store => {
  if (g.__vettStore) return g.__vettStore;
  if (!env.databaseUrl && process.env.NODE_ENV !== "production") return (g.__vettStore = new MemoryStore());
  return (g.__vettStore = pgStore(env.databaseUrl));
};

export function deps(): CheckDeps {
  return {
    store: store(), rulesVersion: env.rulesVersion, network: env.network,
    extract: (text, token) => extract(text, token),
    collect: (token) => collectEvidence(token, { cg: { key: env.cgKey, timeoutMs: 5000 }, rpcUrl: env.dataRpcUrl }),
    sendMemo: (memo) => sendMemo(memo, { rpcUrl: env.rpcUrl, secret: env.receiptKey }),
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
