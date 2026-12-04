import { describe, expect, it } from "vitest";
import { validateClaims } from "@/lib/extract/validate";

const text = "LP burned, dev holds 0%, 5k holders, CEX listing soon";
describe("claim validation", () => {
  it("keeps verbatim spans, drops invented ones", () => {
    const r = validateClaims({ claims: [
      { type: "liquidity_locked", span: "LP burned", operator: ">=", value: 100, unit: "pct" },
      { type: "dev_holding", span: "dev owns nothing" },
    ] }, text);
    expect(r.claims.map((c) => c.span)).toEqual(["LP burned"]);
    expect(r.dropped).toBe(1);
  });
  it("unknown types become other", () => {
    expect(validateClaims({ claims: [{ type: "safe", span: "5k holders" }] }, text).claims[0].type).toBe("other");
  });
  it("caps at 12", () => {
    const claims = Array.from({ length: 20 }, () => ({ type: "other", span: "dev" }));
    expect(validateClaims({ claims }, text).claims.length).toBe(12);
  });
  it("bad shape throws SCHEMA_INVALID", () => { expect(() => validateClaims({ nope: 1 }, text)).toThrow("SCHEMA_INVALID"); });
  it("malformed claim is dropped, not fatal", () => {
    expect(validateClaims({ claims: [{ type: "holder_count", span: "5k holders", operator: "~~" }] }, text).claims).toHaveLength(0);
  });
});
