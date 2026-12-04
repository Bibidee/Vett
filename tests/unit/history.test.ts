import { describe, expect, it } from "vitest";
import { diffChecks } from "@/lib/history";
import type { Card } from "@/lib/card";

const cl = (span: string, verdict: string, actual: Record<string, unknown> | null = null, type = "holder_count") => ({ type, span, verdict, actual, operator: null, value: null, unit: null, authority: null, rule: "R", reason: "x", explanation: "", evidence: [] });
const card = (claims: ReturnType<typeof cl>[]) => ({ v: 2, checkId: "x", token: "T", pool: null, dex: null, rulesVersion: "2.0.0", extractor: "x", text: "t", checkedAt: "2026-12-04T00:00:00Z", claims }) as unknown as Card;

describe("Claim History diff (directive §9 states)", () => {
  it("classifies every transition", () => {
    const first = card([cl("5k holders", "supported", { holdersCount: 5200 }), cl("dev 0%", "contradicted", { d: 3 }, "dev_holding"), cl("top10", "supported", { t: 10 }, "top10_share"), cl("LP locked", "cant_verify", null, "liquidity_locked"), cl("gone", "supported", { x: 1 })]);
    const latest = card([cl("5k holders", "supported", { holdersCount: 5200 }), cl("dev 0%", "contradicted", { d: 5 }, "dev_holding"), cl("top10", "cant_verify", null, "top10_share"), cl("LP locked", "supported", { l: 99 }, "liquidity_locked"), cl("new", "supported", { x: 2 })]);
    const s = Object.fromEntries(diffChecks(first, latest).map((h) => [h.span, h.state]));
    expect(s).toEqual({ "5k holders": "unchanged", "dev 0%": "evidence_changed", top10: "now_unavailable", "LP locked": "now_verifiable", gone: "dropped_claim", new: "new_claim" });
  });
});
