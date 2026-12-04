import { NextResponse } from "next/server";
import { ensureReceipt } from "@/lib/check";
import { hashIp, limited } from "@/lib/ratelimit";
import { clientIp, overBudget } from "@/lib/security";
import { deps, store } from "@/lib/services";

export const maxDuration = 60;
const ID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/**
 * Explicit, rate-limited receipt retry / reconcile. Safe to call repeatedly: the store lease admits one sender, a stored
 * signature is checked on chain before resending, and broadcasts per check are capped (lib/check.ts).
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (await limited(store(), `receipt-ip:${hashIp(clientIp(req))}`, 10)) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  if (await overBudget(store(), "receipts")) return NextResponse.json({ error: "BUDGET" }, { status: 503 });
  const result = await ensureReceipt(id, deps());
  const r = await store().getReceipt(id);
  return NextResponse.json({ result, receipt: r ? { status: r.status, signature: r.signature, network: r.network } : null });
}
