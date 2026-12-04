import { describe, expect, it } from "vitest";
import canonicalize from "canonicalize";
import { createHash } from "node:crypto";
import { verifyReceipt } from "@/lib/verify";
import { GENESIS, MEMO_PROGRAM } from "@/lib/signers";

const ID = "01M90QV41MJSZSJRRWD9W2XQ8V";
const SIGNER = "CaHWV4JwH9FagADmWDaAZYEhf8u6hwmYBsw6jgtwW55m";
const card = { v: 2, checkId: ID, seal: { network: "devnet", signer: SIGNER, memoVersion: "v2" }, claims: [{ verdict: "supported" }] };
const hash = createHash("sha256").update(canonicalize(card)!).digest("hex");

function rpc(o: { genesis?: string; err?: unknown; memo?: string; program?: string; signer?: string; status?: string | null; missing?: boolean; noMeta?: boolean; noStatus?: boolean; statusErr?: unknown } = {}) {
  return async (method: string) => {
    if (method === "getGenesisHash") return o.genesis ?? GENESIS.devnet;
    if (method === "getSignatureStatuses") return { value: [o.noStatus ? null : { confirmationStatus: o.status === undefined ? "finalized" : o.status, err: o.statusErr ?? null }] };
    if (o.missing) return null;
    return {
      ...(o.noMeta ? {} : { meta: { err: o.err === undefined ? null : o.err } }),
      transaction: { message: {
        accountKeys: [{ pubkey: o.signer ?? SIGNER, signer: true }],
        instructions: [{ programId: o.program ?? MEMO_PROGRAM, parsed: o.memo ?? `vett:v2:${ID}:${hash}` }],
      } },
    };
  };
}
const v = (o: Parameters<typeof rpc>[0] = {}, c: unknown = card) => verifyReceipt({ checkId: ID, card: c, signature: "SIG", network: "devnet", rpc: rpc(o), sealedAt: "2026-12-05T00:00:00Z" });

describe("strict receipt verification (A-15)", () => {
  it("all checks pass → finalized", async () => { const r = await v(); expect(r.status).toBe("finalized"); expect(r.steps.every((s) => s.ok)).toBe(true); });
  it("confirmed but not finalized → confirmed", async () => { expect((await v({ status: "confirmed" })).status).toBe("confirmed"); });
  it("tampered card → mismatch at 'hash committed'", async () => {
    const r = await v({}, { ...card, claims: [{ verdict: "contradicted" }] });
    expect(r.status).toBe("mismatch"); expect(r.steps.at(-1)!.name).toBe("hash committed");
  });
  it("failed transaction → mismatch even with a matching memo", async () => { expect((await v({ err: { InstructionError: [0, "x"] } })).status).toBe("mismatch"); });
  it("untrusted signer → mismatch", async () => { const r = await v({ signer: "J3k4T9XHhhAGrZ64ukcya19FApC8jf8xaTWwYJfjTR4p" }); expect(r.status).toBe("mismatch"); expect(r.steps.at(-1)!.name).toBe("trusted signer"); });
  it("wrong network (mainnet genesis for a devnet receipt) → mismatch", async () => { expect((await v({ genesis: GENESIS["mainnet-beta"] })).status).toBe("mismatch"); });
  it("memo from a different program → mismatch", async () => { expect((await v({ program: "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo" })).status).toBe("mismatch"); });
  it("memo for another check id → mismatch", async () => { expect((await v({ memo: `vett:v2:01AAAAAAAAAAAAAAAAAAAAAAAA:${hash}` })).status).toBe("mismatch"); });
  it("v1 memo for a v2 card → mismatch", async () => { expect((await v({ memo: `vett:v1:${ID}:${hash}` })).status).toBe("mismatch"); });
  it("transaction not found → unavailable (not mismatch)", async () => { expect((await v({ missing: true })).status).toBe("unavailable"); });
  it("signer valid but different from the one bound in the card → mismatch", async () => {
    const other = { ...card, seal: { ...card.seal, signer: "J3k4T9XHhhAGrZ64ukcya19FApC8jf8xaTWwYJfjTR4p" } };
    const h2 = createHash("sha256").update(canonicalize(other)!).digest("hex");
    const r = await verifyReceipt({ checkId: ID, card: other, signature: "S", network: "devnet", rpc: rpc({ memo: `vett:v2:${ID}:${h2}` }) });
    expect(r.status).toBe("mismatch"); expect(r.steps.at(-1)!.name).toBe("signer bound in card");
  });
  it("fail closed: missing metadata → unavailable", async () => { expect((await v({ noMeta: true })).status).toBe("unavailable"); });
  it("fail closed: commitment unknown / not returned / processed only / status error → unavailable", async () => {
    expect((await v({ status: null })).status).toBe("unavailable");
    expect((await v({ noStatus: true })).status).toBe("unavailable");
    expect((await v({ status: "processed" })).status).toBe("unavailable");
    expect((await v({ statusErr: { InstructionError: [0, "x"] } })).status).toBe("unavailable");
  });
  it("fail closed: v2 card without a seal never verifies", async () => {
    const noSeal = { v: 2, checkId: ID, claims: [] }; const h = createHash("sha256").update(canonicalize(noSeal)!).digest("hex");
    const r = await verifyReceipt({ checkId: ID, card: noSeal, signature: "S", network: "devnet", rpc: rpc({ memo: `vett:v2:${ID}:${h}` }) });
    expect(r.status).toBe("mismatch"); expect(r.steps.at(-1)!.name).toBe("signer bound in card");
  });
  it("v1 cards (no seal) still verify with a v1 memo", async () => {
    const v1 = { v: 1, checkId: ID, claims: [] }; const h1 = createHash("sha256").update(canonicalize(v1)!).digest("hex");
    expect((await verifyReceipt({ checkId: ID, card: v1, signature: "S", network: "devnet", rpc: rpc({ memo: `vett:v1:${ID}:${h1}` }) })).status).toBe("finalized");
  });
});
