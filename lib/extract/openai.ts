import type { Claim } from "../types";
import { CLAIM_PROPS, SYSTEM_PROMPT } from "./index";
import { guardClaims } from "./guard";
import { validateClaims } from "./validate";

/**
 * OpenAI Responses API, one strict function tool, forced with tool_choice (docs checked 4 Dec 2026:
 * developers.openai.com/api/docs/guides/function-calling). The model sees only the user's text.
 */
// Strict mode: every property required, optional ones nullable (developers.openai.com function-calling guide).
const nullable = (p: Record<string, unknown>) => ({ ...p, type: Array.isArray(p.type) ? p.type : [p.type, "null"], ...(p.enum ? { enum: [...(p.enum as unknown[]).filter((x) => x !== null), null] } : {}) });
export const OPENAI_TOOL = {
  type: "function",
  name: "record_claims",
  description: "Record every factual claim found in the promotion text. Extract only; never judge.",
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
          required: Object.keys(CLAIM_PROPS),
          properties: {
            ...CLAIM_PROPS,
            operator: nullable(CLAIM_PROPS.operator), value: nullable(CLAIM_PROPS.value), unit: nullable(CLAIM_PROPS.unit),
            authority: nullable(CLAIM_PROPS.authority), subject: nullable(CLAIM_PROPS.subject),
          },
        },
      },
    },
  },
} as const;

export async function extractWithOpenAI(text: string, o: { apiKey: string; model: string; fetcher?: typeof fetch; timeoutMs?: number; token?: string | null }): Promise<Claim[]> {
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
    return guardClaims(text, validateClaims(JSON.parse(call.arguments), text).claims, o.token ?? null);
  };
  try { return await run(); } catch { /* one retry per P0-02 */ }
  return run();
}
