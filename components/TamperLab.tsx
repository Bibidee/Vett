"use client";
import { useEffect, useState } from "react";
import { browserRpc, verifyReceipt, type VerifyResult } from "@/lib/verify";

/**
 * "Break the receipt": load a real sealed card, let the visitor tamper with it the way a dishonest publisher would, and
 * run the real verifier (lib/verify.ts, same code as the CLI) in the browser to show which check catches it.
 */
type Card = { claims: { verdict: string; actual: Record<string, unknown> | null; span: string }[]; [k: string]: unknown };
type Tamper = { id: string; label: string; what: string; apply: (c: Card) => { card: Card; signature?: string; network?: string } };

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export function TamperLab({ id, signature, network, otherSignature }: { id: string; signature: string; network: string; otherSignature: string | null }) {
  const [card, setCard] = useState<Card | null>(null);
  const [active, setActive] = useState<string>("none");
  const [r, setR] = useState<VerifyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(0);

  const TAMPERS: Tamper[] = [
    { id: "none", label: "Untouched", what: "The card exactly as it was sealed.", apply: (c) => ({ card: c }) },
    { id: "verdict", label: "Flip a verdict", what: "Turn a Contradicted line into Supported.", apply: (c) => { const x = clone(c); const i = Math.max(0, x.claims.findIndex((q) => q.verdict === "contradicted")); x.claims[i].verdict = "supported"; return { card: x }; } },
    { id: "number", label: "Inflate a number", what: "Make the holder count look 100× bigger.", apply: (c) => { const x = clone(c); for (const q of x.claims) if (q.actual && typeof q.actual.holdersCount === "number") q.actual.holdersCount = (q.actual.holdersCount as number) * 100; return { card: x }; } },
    ...(otherSignature ? [{ id: "borrow", label: "Borrow a receipt", what: "Point this card at another real Vett transaction.", apply: (c: Card) => ({ card: c, signature: otherSignature }) }] : []),
    { id: "network", label: "Claim it’s mainnet", what: "Say the receipt lives on mainnet instead of devnet.", apply: (c) => ({ card: c, network: network === "devnet" ? "mainnet-beta" : "devnet" }) },
  ];

  useEffect(() => { fetch(`/api/checks/${id}?canonical=1`).then((r) => r.json()).then((j) => setCard(j.card ?? null)).catch(() => setCard(null)); }, [id]);
  async function run(tid: string) {
    if (!card) return;
    setActive(tid); setBusy(true); setR(null); setShown(0);
    const t = TAMPERS.find((x) => x.id === tid)!; const o = t.apply(card);
    try {
      const res = await verifyReceipt({ checkId: id, card: o.card, signature: o.signature ?? signature, network: o.network ?? network, rpc: browserRpc(o.network ?? network), sealedAt: (card.checkedAt as string) ?? null });
      setR(res);
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      for (let k = 1; k <= res.steps.length; k++) { setShown(k); if (!reduce) await new Promise((x) => setTimeout(x, 90)); }
    } finally { setBusy(false); }
  }
  const caught = r && r.status !== "finalized" && r.status !== "confirmed" ? r.steps.find((s) => !s.ok) : null;
  return (
    <div className="lab">
      <div className="lab-tampers" role="group" aria-label="Tamper with the card">
        <span className="lbl" style={{ color: "var(--bad)" }}>Try to cheat</span>
        {TAMPERS.map((t) => (
          <button key={t.id} className={`btn sm${active === t.id ? " on" : ""}`} onClick={() => run(t.id)} disabled={!card || busy} title={t.what}>{t.label}</button>
        ))}
      </div>
      <p className="small" style={{ margin: "10px 0 0" }}>{TAMPERS.find((t) => t.id === active)?.what ?? "Pick a tamper, or verify the untouched card."} The check runs here, in your browser, against public Solana RPC.</p>
      <div aria-live="polite" role="status" className="lab-out">
        {!r && !busy && <button className="btn primary" onClick={() => run("none")} disabled={!card}>Verify the real card</button>}
        {r && (
          <ol className="vsteps">
            {r.steps.slice(0, shown).map((s) => <li key={s.name} className={s.ok ? "ok" : "bad"}><b>{s.ok ? "✓" : "×"} {s.name}</b><span className="mono">{s.detail}</span></li>)}
          </ol>
        )}
        {r && shown === r.steps.length && (
          caught
            ? <p className="lab-verdict bad"><b>Caught.</b> The “{caught.name}” check failed, so this card is reported as <b>{r.status === "mismatch" ? "Mismatch" : "Unavailable"}</b>, never as verified.</p>
            : <p className="lab-verdict ok"><b>Verified · {r.status}.</b> The card you see is exactly the card sealed on Solana.</p>
        )}
      </div>
    </div>
  );
}
