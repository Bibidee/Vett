"use client";
import canonicalize from "canonicalize";
import { useState } from "react";

const RPC: Record<string, string> = { "mainnet-beta": "https://api.mainnet-beta.solana.com", devnet: "https://api.devnet.solana.com" };
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** J-03: fetch the public card, hash it in this browser, read the memo from Solana over public RPC, compare character by character. */
export function VerifyButton({ id, signature, network, expected }: { id: string; signature: string; network: string; expected: string }) {
  const [s, setS] = useState<{ kind: "idle" | "busy" | "match" | "mismatch" | "error"; computed?: string; onchain?: string; shown?: number; msg?: string }>({ kind: "idle" });
  async function verify() {
    setS({ kind: "busy" });
    try {
      const { card } = await (await fetch(`/api/checks/${id}?canonical=1`, { cache: "no-store" })).json();
      const canon = canonicalize(card); if (!canon) throw new Error("Could not canonicalise the card");
      const computed = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canon)));
      const j = await (await fetch(RPC[network] ?? RPC["mainnet-beta"], { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 0 }] }) })).json();
      const memo: string | undefined = j?.result?.transaction?.message?.instructions?.find((i: { program?: string }) => i.program === "spl-memo")?.parsed;
      if (!memo) throw new Error("No memo found in that transaction");
      const onchain = memo.split(":").pop() ?? "";
      const kind = memo === `vett:v1:${id}:${computed}` ? "match" : "mismatch";
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setS({ kind, computed, onchain, shown: 64 });
      for (let k = 0; k <= 64; k += 2) { setS({ kind: "busy", computed, onchain, shown: k }); await new Promise((r) => setTimeout(r, 14)); }
      setS({ kind, computed, onchain, shown: 64 });
    } catch (e) { setS({ kind: "error", msg: e instanceof Error ? e.message : "Verification failed" }); }
  }
  const row = (label: string, str?: string) => str ? (
    <div><span className="lbl">{label}</span><div className="hash">{str.split("").map((ch, i) => <span key={i} className={`c ${i < (s.shown ?? 0) ? (ch === (label.startsWith("Computed") ? s.onchain : s.computed)?.[i] ? "ok" : "bad") : ""}`}>{ch}</span>)}</div></div>
  ) : null;
  return (
    <>
      <button className="btn sm primary" onClick={verify} disabled={s.kind === "busy"}>{s.kind === "busy" ? "Verifying…" : "Verify receipt in my browser"}</button>
      <div aria-live="polite" role="status" className="verify-result" style={{ flexBasis: "100%", display: "grid", gap: 10 }}>
        {row("Computed in your browser", s.computed)}{row("Read from Solana", s.onchain)}
        {s.kind === "match" && <p style={{ margin: 0 }}><strong className="ok">✓ Match.</strong> The card you see is exactly the card that was sealed{expected ? "" : ""}.</p>}
        {s.kind === "mismatch" && <p style={{ margin: 0 }}><strong className="bad">× Mismatch.</strong> This card differs from the one sealed on Solana.</p>}
        {s.kind === "error" && <p style={{ margin: 0 }}><strong className="bad">{s.msg}</strong></p>}
      </div>
    </>
  );
}
