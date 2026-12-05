import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseInput } from "@/lib/input";
import { parseCommand, renderCard, secretOk } from "@/lib/telegram";
import { segments } from "@/lib/highlight";

const T = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
describe("T-01 input validation (P0-01)", () => {
  it("valid input parses (default visibility public)", () => { expect(parseInput({ text: "LP burned, dev holds 0%, renounced", tokenAddress: T })).toMatchObject({ ok: true, token: T, visibility: "public" }); });
  it("blank address -> first base58 match in text", () => { expect(parseInput({ text: `Buy ${T} now, LP burned, dev 0%` })).toMatchObject({ ok: true, token: T }); });
  it("no address anywhere -> INVALID_ADDRESS", () => { expect(parseInput({ text: "LP burned, dev holds 0%, renounced ok" })).toEqual({ ok: false, error: "INVALID_ADDRESS" }); });
  it("bad address -> INVALID_ADDRESS", () => { expect(parseInput({ text: "LP burned, dev holds 0%, renounced", tokenAddress: "0xabc" })).toEqual({ ok: false, error: "INVALID_ADDRESS" }); });
  it("Base58-looking but not a 32-byte key -> INVALID_ADDRESS", () => { expect(parseInput({ text: "LP burned, dev holds 0%, renounced", tokenAddress: "1111111111111111111111111111111111111111111" }).ok).toBe(false); });
  it("two different addresses in the text -> AMBIGUOUS_TOKEN with both", () => {
    const r = parseInput({ text: `${T} and 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU both moon, LP burned` });
    expect(r).toEqual({ ok: false, error: "AMBIGUOUS_TOKEN", candidates: [T, "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU"] });
  });
  it("explicit address conflicting with the text needs confirmation", () => {
    const text = "Buy 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU now, LP burned";
    expect(parseInput({ text, tokenAddress: T })).toMatchObject({ ok: false, error: "AMBIGUOUS_TOKEN" });
    expect(parseInput({ text, tokenAddress: T, confirmToken: true })).toMatchObject({ ok: true, token: T });
  });
  it("text length bounds", () => {
    expect(parseInput({ text: "short", tokenAddress: T })).toEqual({ ok: false, error: "TEXT_LENGTH" });
    expect(parseInput({ text: "x".repeat(4001), tokenAddress: T })).toEqual({ ok: false, error: "TEXT_LENGTH" });
    expect(parseInput({ text: "x".repeat(4000), tokenAddress: T }).ok).toBe(true);
  });
});
describe("T-08 highlighting is slicing, not HTML", () => {
  it("XSS payload stays text", () => {
    const t = "<script>alert(1)</script> LP burned";
    const s = segments(t, ["LP burned"]);
    expect(s.map((x) => x.text).join("")).toBe(t);
    expect(s.find((x) => x.claim === 0)?.text).toBe("LP burned");
  });
  it("overlapping spans don't double-highlight", () => {
    const s = segments("dev holds 0%", ["dev holds 0%", "holds 0%"]);
    expect(s.filter((x) => x.claim !== null)).toHaveLength(1);
  });
});
describe("Telegram helpers (T-13 unit parts)", () => {
  it("secret compare", () => { expect(secretOk("abc", "abc")).toBe(true); expect(secretOk("abd", "abc")).toBe(false); expect(secretOk(null, "abc")).toBe(false); expect(secretOk("x", "")).toBe(false); });
  it("reply text wins; address from args", () => {
    expect(parseCommand({ text: `/check ${T}`, reply_to_message: { text: "LP burned, dev 0%" } })).toEqual({ text: "LP burned, dev 0%", token: T });
    expect(parseCommand({ text: "/check@vettbot" })).toBeNull();
  });
  it("an address or link with no promotion text is an address-only request, not a usage error", () => {
    expect(parseCommand({ text: `/check ${T}` })).toMatchObject({ addressOnly: true, addresses: [T] });
    expect(parseCommand({ text: `/check https://pump.fun/coin/${T}` })).toMatchObject({ addressOnly: true, addresses: [T] });
    expect(parseCommand({ text: "/check", reply_to_message: { text: `CA: ${T}` } })).toMatchObject({ addressOnly: true, addresses: [T] });
    expect(parseCommand({ text: `/check ${T} LP burned, dev holds 0%` })).toEqual({ text: "LP burned, dev holds 0%", token: T });
    expect(parseCommand({ text: "/check https://example.com/nothing" })).toBeNull();
    expect(parseCommand({ text: "/check" })).toBeNull();
  });
  it("card has attribution, link, <=8 lines of claims and no promoter data", () => {
    const claims = Array.from({ length: 10 }, (_, i) => ({ type: "holder_count", span: `claim ${i}`, operator: null, value: null, verdict: "cant_verify" as const, actual: null, rule: "R-HOLD", reason: "STALE_OR_UNDATED", explanation: "", evidence: [] }));
    const out = renderCard({ id: "X", claims } as never, "https://v.example");
    expect(out).toContain("On-chain data powered by Coingecko API");
    expect(out).toContain("https://v.example/c/X");
    expect(out).toContain("+2 more claims");
    expect(out.split("\n").filter((l) => l.startsWith("?")).length).toBe(8);
    expect(out).not.toMatch(/scam|rug/i);
  });
});
