import type { Claim } from "../types";
import { SYSTEM_PROMPT } from "./index";
import { validateClaims } from "./validate";

/**
 * OpenAI Responses API, one strict function tool, forced with tool_choice (docs checked 4 Dec 2026:
 * developers.openai.com/api/docs/guides/function-calling). The model sees only the user's text.
 */
export const OPENAI_TOOL = {
  type: "function",
  name: "record_claims",
  description: "Record the checkable onchain claims found in the promotion text. Extract only; never judge.",
  strict: true,
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["claims"],
    properties: {
      claims: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["type", "operator", "value", "unit", "authority", "span"],
          properties: {
            type: { type: "string", enum: ["liquidity_locked", "dev_holding", "authority_revoked", "holder_count", "top10_share", "other"] },
            operator: { type: ["string", "null"], enum: [">=", "<=", "=", "is", null] },
            value: { type: ["number", "null"] },
            unit: { type: ["string", "null"], enum: ["pct", "count", "bool", null] },
            authority: { type: ["string", "null"], enum: ["mint", "freeze", "both", null] },
            span: { type: "string", description: "Exact words copied verbatim from the input" },
          },
        },
      },
    },
  },
} as const;

export async function extractWithOpenAI(text: string, o: { apiKey: string; model: string; fetcher?: typeof fetch; timeoutMs?: number }): Promise<Claim[]> {
  const f = o.fetcher ?? fetch;
  const run = async () => {
    const res = await f("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${o.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: o.model,
        instructions: SYSTEM_PROMPT,
        input: `<promotion>\n${text}\n</promotion>`,
        tools: [OPENAI_TOOL],
        tool_choice: { type: "function", name: "record_claims" },
        store: false,
      }),
      signal: AbortSignal.timeout(o.timeoutMs ?? 8000),
    });
    if (res.status !== 200) throw new Error(`OPENAI_HTTP_${res.status}`);
    const j = (await res.json()) as { output?: { type?: string; name?: string; arguments?: string }[] };
    const call = j.output?.find((x) => x.type === "function_call" && x.name === "record_claims");
    if (!call?.arguments) throw new Error("NO_TOOL_CALL");
    return validateClaims(JSON.parse(call.arguments), text).claims;
  };
  try { return await run(); } catch { /* one retry per P0-02 */ }
  return run();
}
