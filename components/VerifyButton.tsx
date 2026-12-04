"use client";
import canonicalize from "canonicalize";
import { useState } from "react";

const RPC: Record<string, string> = { "mainnet-beta": "https://api.mainnet-beta.solana.com", devnet: "https://api.devnet.solana.com" };
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Recomputes sha256(JCS(card)) in the browser and compares it with the memo read from Solana via public RPC (J-03). */
export function VerifyButton({ id, signature, network }: { id: string; signature: string; network: string }) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "match" | "mismatch" | "error"; computed?: string; memo?: string; msg?: string }>({ kind: "idle" });
  async function verify() {
    setState({ kind: "busy" });
    try {
      const r = await fetch(`/api/checks/${id}?canonical=1`, { cache: "no-store" });
      const { card } = await r.json();
      const canon = canonicalize(card);
      if (!canon) throw new Error("canonicalize failed");
      const computed = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canon)));
      const rpc = await fetch(RPC[network] ?? RPC["mainnet-beta"], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }] }) });
      const j = await rpc.json();
      const ix = j?.result?.transaction?.message?.instructions?.find((i: { program?: string }) => i.program === "spl-memo");
      const memo: string | undefined = ix?.parsed;
      if (!memo) throw new Error("No memo found in that transaction");
      const expected = `vett:v1:${id}:${computed}`;
      setState({ kind: memo === expected ? "match" : "mismatch", computed, memo });
    } catch (e) { setState({ kind: "error", msg: e instanceof Error ? e.message : "Verification failed" }); }
  }
  return (
    <>
      <button className="btn sm" onClick={verify} disabled={state.kind === "busy"}>{state.kind === "busy" ? "Verifying…" : "Verify receipt"}</button>
      <div aria-live="polite" role="status" className="verify-result" style={{ flexBasis: "100%" }}>
        {state.kind === "match" && <p style={{ margin: 0 }}><strong className="ok">✓ Match.</strong> Your browser recomputed the hash and it equals the memo on Solana.</p>}
        {state.kind === "mismatch" && <p style={{ margin: 0 }}><strong className="bad">× Mismatch.</strong> The recomputed hash differs from the memo on Solana.</p>}
        {state.kind === "error" && <p style={{ margin: 0 }}><strong className="bad">{state.msg}</strong></p>}
        {(state.kind === "match" || state.kind === "mismatch") && <p className="hash" style={{ marginBottom: 0 }}>computed {state.computed}<br />on-chain {state.memo}</p>}
      </div>
    </>
  );
}
