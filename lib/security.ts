import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "./env";
import type { Store } from "./store";

/** Client IP as set by Vercel's edge (it overwrites forwarding headers, so clients cannot spoof them). */
export function clientIp(req: Request): string {
  const h = req.headers;
  return (h.get("x-vercel-forwarded-for") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
}

/** Reads a JSON body with a hard size cap (A-20). Returns null for oversized or invalid bodies. */
export async function readJson(req: Request, maxBytes = 16_384): Promise<{ ok: true; body: unknown } | { ok: false; status: 400 | 413 }> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) return { ok: false, status: 413 };
  const text = await req.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) return { ok: false, status: 413 };
  try { return { ok: true, body: JSON.parse(text) }; } catch { return { ok: false, status: 400 }; }
}

/** Constant-time secret comparison (hash first so lengths never leak). */
export function secretEq(got: string | null | undefined, want: string): boolean {
  if (!got || !want) return false;
  const a = createHash("sha256").update(got).digest(), b = createHash("sha256").update(want).digest();
  return timingSafeEqual(a, b);
}
export const isAdmin = (req: Request) => secretEq(req.headers.get("x-vett-admin"), env.adminSecret);

/** Global daily spend ceilings (spec: 503 BUDGET). Counters live in rate_limits under a per-day bucket. */
export const BUDGETS = {
  checks: () => Number(process.env.DAILY_CHECK_BUDGET || 500),
  llm: () => Number(process.env.DAILY_LLM_BUDGET || 1000),
  receipts: () => Number(process.env.DAILY_RECEIPT_BUDGET || 300),
  /** Wallet views and case files (read-only, unsealed): about 2 and 6 Coingecko calls each. */
  scans: () => Number(process.env.DAILY_SCAN_BUDGET || 4000),
};
export async function overBudget(store: Store, name: keyof typeof BUDGETS): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  return (await store.hit(`budget:${name}:${day}`, 26 * 3600)) > BUDGETS[name]();
}
