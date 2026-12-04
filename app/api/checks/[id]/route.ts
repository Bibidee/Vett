import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { store } from "@/lib/services";
import { publicCheck } from "@/lib/view";

const ID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/**
 * API-02. Read-only: viewing or polling a card never sends a transaction (A-17). Receipt retries go through
 * POST /api/checks/{id}/receipt, which is rate-limited and budgeted.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const c = await store().getCheck(id);
  if (!c) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (new URL(req.url).searchParams.get("canonical") === "1") {
    if (!c.card || !c.cardHash) return NextResponse.json({ error: "NOT_READY" }, { status: 409 });
    return NextResponse.json({ card: c.card, cardHash: c.cardHash }, { headers: { "cache-control": "public, max-age=31536000, immutable" } });
  }
  const r = await store().getReceipt(id);
  return NextResponse.json(publicCheck(c, r, env.network), { headers: { "cache-control": "no-store", ...(c.promotion.visibility === "unlisted" ? { "x-robots-tag": "noindex" } : {}) } });
}
