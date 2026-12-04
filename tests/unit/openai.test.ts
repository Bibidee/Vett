import { describe, expect, it } from "vitest";
import { extractWithOpenAI, OPENAI_TOOL } from "@/lib/extract/openai";

const text = "LP burned, dev holds 0%, 5k holders";
const reply = (args: unknown, status = 200) => new Response(JSON.stringify({ output: [{ type: "function_call", name: "record_claims", arguments: JSON.stringify(args) }] }), { status });

describe("OpenAI extractor (mocked transport)", () => {
  it("sends a forced strict tool and only the text; drops non-verbatim spans", async () => {
    let body: Record<string, unknown> = {};
    const f = (async (_u: string, init: RequestInit) => { body = JSON.parse(String(init.body)); return reply({ claims: [
      { type: "dev_holding", operator: "<=", value: 0, unit: "pct", authority: null, span: "dev holds 0%", negated: false, modality: "asserted", subject: "dev_wallet" },
      { type: "holder_count", operator: ">=", value: 5000, unit: "count", authority: null, span: "five thousand holders", negated: false, modality: "asserted", subject: null },
    ] }); }) as unknown as typeof fetch;
    const c = await extractWithOpenAI(text, { apiKey: "k", model: "m", fetcher: f });
    expect(c.map((x) => x.span)).toEqual(["dev holds 0%"]);
    expect(body.tool_choice).toEqual({ type: "function", name: "record_claims" });
    expect((body.tools as unknown[])).toHaveLength(1);
    expect(String(body.input)).toContain(text);
  });
  it("retries once then throws (caller falls back to patterns)", async () => {
    let n = 0;
    const f = (async () => { n++; return new Response("{}", { status: 500 }); }) as unknown as typeof fetch;
    await expect(extractWithOpenAI(text, { apiKey: "k", model: "m", fetcher: f })).rejects.toThrow("OPENAI_HTTP_500");
    expect(n).toBe(2);
  });
  it("strict schema: every property required, no extra properties", () => {
    const item = OPENAI_TOOL.parameters.properties.claims.items;
    expect([...item.required].sort()).toEqual(Object.keys(item.properties).sort());
    expect(item.additionalProperties).toBe(false);
  });
});

describe("guard over model output", () => {
  const run = (claims: unknown[], t = text) => extractWithOpenAI(t, { apiKey: "k", model: "m", fetcher: (async () => reply({ claims })) as unknown as typeof fetch });
  it("a value not written in the span is ambiguous (no 5k → 50,000)", async () => {
    const [c] = await run([{ type: "holder_count", operator: ">=", value: 50000, unit: "count", authority: null, span: "5k holders", negated: false, modality: "asserted", subject: null }]);
    expect(c.ambiguity).toMatch(/not written/);
  });
  it("the model cannot make a question assertive", async () => {
    const [c] = await run([{ type: "liquidity_burned", operator: "is", value: null, unit: "bool", authority: null, span: "LP burned", negated: false, modality: "asserted", subject: null }], "Is the LP burned?");
    expect(c.modality).toBe("question");
  });
  it("negation disagreement → ambiguous", async () => {
    const [c] = await run([{ type: "authority_revoked", operator: "is", value: null, unit: "bool", authority: "mint", span: "Mint authority not revoked", negated: false, modality: "asserted", subject: null }], "Mint authority not revoked");
    expect(c.ambiguity).toMatch(/negation/);
  });
  it("words override a wrong operator direction and flag it", async () => {
    const [c] = await run([{ type: "dev_holding", operator: "<=", value: 2, unit: "pct", authority: null, span: "Dev holds more than 2%", negated: false, modality: "asserted", subject: "dev_wallet" }], "Dev holds more than 2%");
    expect(c.operator).toBe(">"); expect(c.ambiguity).toMatch(/operator/);
  });
});
