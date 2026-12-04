import "server-only";
import { env } from "./env";
import { pgStore } from "./db/pg";
import { extractClaims, makeClient } from "./extract";
import { extractByPatterns } from "./extract/patterns";
import { collectEvidence } from "./evidence";
import { sendMemo } from "./receipt";
import type { CheckDeps } from "./check";
import type { Store } from "./store";

let _store: Store | null = null;
export const store = (): Store => (_store ??= pgStore(env.databaseUrl));

export function deps(): CheckDeps {
  return {
    store: store(), rulesVersion: env.rulesVersion, network: env.network,
    // No LLM key -> deterministic pattern extractor (free). With a key -> forced-tool LLM extraction.
    extract: env.llmKey ? (text) => extractClaims(text, { client: makeClient(env.llmKey), model: env.llmModel }) : async (text) => extractByPatterns(text),
    collect: (token) => collectEvidence(token, { cg: { key: env.cgKey, timeoutMs: 5000 }, rpcUrl: env.rpcUrl }),
    sendMemo: (memo) => sendMemo(memo, { rpcUrl: env.rpcUrl, secret: env.receiptKey }),
  };
}
