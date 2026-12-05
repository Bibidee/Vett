import { describe, expect, it } from "vitest";
import { extractByPatterns } from "@/lib/extract/patterns";
import { agesIn, numbersIn } from "@/lib/extract/analyze";
import { validateClaims } from "@/lib/extract/validate";
import { guardClaims } from "@/lib/extract/guard";

const T = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const one = (text: string, type: string) => extractByPatterns(text, T).filter((c) => c.type === type);

describe("number and age reading", () => {
  it("reads million / billion / b words", () => {
    expect(numbersIn("market cap 1 million")).toEqual([1_000_000]);
    expect(numbersIn("$2.5B mc")).toEqual([2_500_000_000]);
    expect(numbersIn("mcap 750k")).toEqual([750_000]);
  });
  it("reads ages in hours", () => {
    expect(agesIn("launched 2 days ago")).toEqual([48]);
    expect(agesIn("only an hour old")).toEqual([1]);
    expect(agesIn("30 minutes old")).toEqual([0.5]);
  });
});

describe("operators for market claims", () => {
  it("'=' from an extractor is read as approximate", async () => {
    const { normalize } = await import("@/lib/extract/normalize");
    expect(normalize({ type: "market_cap", operator: "=", value: 1_000_000, unit: null, authority: null, span: "market cap is $1M" }).operator).toBe("~");
    expect(normalize({ type: "token_age", operator: "=", value: 2, unit: null, authority: null, span: "launched 2 hours ago" }).operator).toBe("~");
  });
});

describe("market claims (patterns)", () => {
  it("market cap with words and amounts", () => {
    const [a] = one("Market cap is $1.5M already", "market_cap");
    expect(a).toMatchObject({ value: 1_500_000, unit: "usd", modality: "asserted" });
    expect(one("mcap 750k", "market_cap")[0].value).toBe(750_000);
    expect(one("$5M mc, 2k holders", "market_cap")[0].value).toBe(5_000_000);
    expect(one("FDV over 10 million", "market_cap")[0]).toMatchObject({ value: 10_000_000, operator: ">" });
  });
  it("a bare amount without a market-cap word is NOT a market cap claim", () => {
    expect(one("already at 1 million and we are left with this", "market_cap")).toHaveLength(0);
    expect(one("We have 1 million memes", "market_cap")).toHaveLength(0);
  });
  it("token age and graduation", () => {
    expect(one("launched 2 hours ago, fair launch", "token_age")[0]).toMatchObject({ value: 2, operator: "~", unit: "hours" });
    expect(one("only 3 days old", "token_age")[0].value).toBe(72);
    expect(one("It just graduated to PumpSwap", "graduated")[0]).toMatchObject({ operator: "is", modality: "asserted" });
    expect(one("will graduate soon", "graduated")[0]?.modality ?? "future").not.toBe("asserted");
    expect(one("has not graduated yet", "graduated")[0].negated).toBe(true);
  });
  it("the user's real sentence: another token's market cap is never decided for this token", () => {
    const text = "The other variant of p3N15 is already at 1 million and we are left with this, so I’m bidding this.";
    expect(one(text, "market_cap")).toHaveLength(0);
    const llm = validateClaims({ claims: [{ type: "market_cap", operator: "~", value: 1_000_000, span: "The other variant of p3N15 is already at 1 million" }] }, text).claims;
    const g = guardClaims(text, llm, T);
    expect(g[0].ambiguity).toMatch(/different token/);
  });
  it("an LLM age in the wrong units is flagged ambiguous, not trusted", () => {
    const text = "launched 2 days ago";
    const llm = validateClaims({ claims: [{ type: "token_age", operator: "~", value: 2, span: "launched 2 days ago" }] }, text).claims;
    expect(guardClaims(text, llm, T)[0].ambiguity).toMatch(/not written/);
    const good = validateClaims({ claims: [{ type: "token_age", operator: "~", value: 48, span: "launched 2 days ago" }] }, text).claims;
    expect(guardClaims(text, good, T)[0].ambiguity).toBeNull();
  });
});
