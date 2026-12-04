import { NextResponse } from "next/server";
import { buildLedger } from "@/lib/ledger";
import { store } from "@/lib/services";

/** API-04: the Shill Ledger aggregate as JSON (public, no per-person data). */
export async function GET() {
  const l = buildLedger(await store().cards(2000));
  return NextResponse.json({ ...l, attribution: "Data by Coingecko API" }, { headers: { "cache-control": "public, max-age=60" } });
}
