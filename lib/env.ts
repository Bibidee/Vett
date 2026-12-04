/** Server-only config. Never import from a client component (INV-06). */
import "server-only";
import { RULESET_VERSION } from "./rules/registry";
export const env = {
  get cgKey() { return process.env.CG_PRO_API_KEY ?? ""; },
  get llmKey() { return process.env.LLM_API_KEY ?? ""; },
  get openaiKey() { return process.env.OPENAI_API_KEY ?? ""; },
  get llmModel() { return process.env.LLM_MODEL || (process.env.OPENAI_API_KEY ? "gpt-5.4-mini" : "claude-haiku-5-5"); },
  get databaseUrl() { return process.env.DATABASE_URL ?? ""; },
  get network() { return process.env.SOLANA_NETWORK || "mainnet-beta"; },
  /** Token data (mint / freeze authority) always comes from mainnet, whatever network receipts use. */
  get dataRpcUrl() { return process.env.SOLANA_DATA_RPC_URL || "https://api.mainnet-beta.solana.com"; },
  /** RPC for writing receipts, following SOLANA_NETWORK. */
  get rpcUrl() { return process.env.SOLANA_RPC_URL || (this.network === "devnet" ? "https://api.devnet.solana.com" : "https://api.mainnet-beta.solana.com"); },
  get receiptKey() { return process.env.RECEIPT_SECRET_KEY ?? ""; },
  get tgToken() { return process.env.TELEGRAM_BOT_TOKEN ?? ""; },
  get tgSecret() { return process.env.TELEGRAM_WEBHOOK_SECRET ?? ""; },
  /** Bound to code (lib/rules/registry.ts); RULES_VERSION in the environment is ignored on purpose (AUDIT A-16). */
  get rulesVersion() { return RULESET_VERSION; },
  /** PUBLIC_BASE_URL, else Vercel's own system URLs (production domain or this deployment). */
  get baseUrl() {
    if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, "");
    const host = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_URL;
    return host ? `https://${host}` : "";
  },
  /** Admin header secret for labelling founder tests and importing collected promotions. */
  get adminSecret() { return process.env.ADMIN_SECRET ?? ""; },
  get ipSalt() { return process.env.IP_HASH_SALT ?? ""; },
};
