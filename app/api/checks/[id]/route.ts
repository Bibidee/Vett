import { after, NextResponse } from "next/server";
import { ensureReceipt } from "@/lib/check";
import { env } from "@/lib/env";
import { deps, store } from "@/lib/services";
import { publicCheck } from "@/lib/view";

export const maxDuration = 60;

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const c = await store().getCheck(id);
  if (!c) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  if (new URL(req.url).searchParams.get("canonical") === "1") {
    if (!c.card || !c.cardHash) return NextResponse.json({ error: "NOT_READY" }, { status: 409 });
    return NextResponse.json({ card: c.card, cardHash: c.cardHash });
  }
  let r = await store().getReceipt(id);
  // Viewing retries a receipt that is not confirmed yet (P0-06).
  // Only when failed, or stuck for >90 s, so polling during the first send never double-sends.
  const stuck = Date.now() - Date.parse(c.createdAt) > 90_000;
  if (c.card && r?.status !== "confirmed" && (r?.attempts ?? 0) < 12 && (r?.status === "failed" || stuck)) {
    after(() => ensureReceipt(id, deps()));
  }
  r = r ?? null;
  return NextResponse.json(publicCheck(c, r, env.network), { headers: { "cache-control": "no-store" } });
}
