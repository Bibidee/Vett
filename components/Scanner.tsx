"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { segments } from "@/lib/highlight";
import { ICON, WORD, short } from "@/lib/present";

export interface ScanClaim { span: string; verdict: "supported" | "contradicted" | "cant_verify"; shows: string }
export interface ScanData { id: string; text: string; token: string; createdAt: string; claims: ScanClaim[] }

/**
 * Replays a real stored check: the promo types in, a beam sweeps it, then each claim lands with what the chain showed.
 * Loops. With reduced motion it shows the finished state.
 */
export function Scanner({ data }: { data: ScanData }) {
  const text = data.text.length > 170 ? data.text.slice(0, 167) + "…" : data.text;
  const claims = data.claims.filter((c) => text.includes(c.span)).slice(0, 5);
  const [typed, setTyped] = useState(0);
  const [phase, setPhase] = useState<"type" | "scan" | "rows" | "hold">("type");
  const [rows, setRows] = useState(0);
  const [loop, setLoop] = useState(0);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setTyped(text.length); setPhase("hold"); setRows(claims.length); return; }
    setTyped(0); setRows(0); setPhase("type");
    const timers: ReturnType<typeof setTimeout>[] = [];
    let i = 0;
    const type = setInterval(() => { i += 2; setTyped(Math.min(i, text.length)); if (i >= text.length) { clearInterval(type); setPhase("scan");
      timers.push(setTimeout(() => { setPhase("rows"); claims.forEach((_, k) => timers.push(setTimeout(() => setRows(k + 1), 380 * k))); }, 1100));
      timers.push(setTimeout(() => setPhase("hold"), 1100 + 380 * claims.length + 200));
      timers.push(setTimeout(() => setLoop((l) => l + 1), 1100 + 380 * claims.length + 5200)); } }, 28);
    return () => { clearInterval(type); timers.forEach(clearTimeout); };
  }, [loop]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = text.slice(0, typed);
  const segs = segments(shown, phase === "type" ? [] : claims.map((c) => c.span));
  return (
    <div className="panel scanner" aria-label="Replay of a real Vett check">
      <div className="panel-head"><span className="dots" aria-hidden><i /><i /><i /></span><span className="live">Replaying a real check</span></div>
      <div className="promo" aria-hidden>
        <span className={`beam ${phase === "scan" ? "run" : ""}`} />
        {segs.map((s, i) => s.claim === null ? <span key={i}>{s.text}</span> : <span key={i} className={`hl ${phase === "rows" || phase === "hold" ? claims[s.claim].verdict : ""}`}>{s.text}</span>)}
        {phase === "type" && <span className="caret" />}
      </div>
      <div className="versus" aria-hidden><div className="eyebrow">The promo says</div><div className="eyebrow" style={{ textAlign: "right" }}>The chain shows</div></div>
      <div aria-hidden>
        {claims.map((c, k) => (
          <div key={`${loop}-${k}`} className={`vrow ${k < rows ? "in" : ""}`}>
            <span className="said">“{c.span}”</span>
            {k < rows ? <span className={`stamp land ${c.verdict}`}>{ICON[c.verdict]} {WORD[c.verdict]}</span> : <span />}
            <span className="shown">{c.shows}</span>
          </div>
        ))}
      </div>
      <p className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
        Promo: {data.text}. {data.claims.map((c) => `${c.span}: ${WORD[c.verdict]}, ${c.shows}.`).join(" ")}
      </p>
      <div className="scanner-foot"><span className="mono">Token {short(data.token)} · {new Date(data.createdAt).toUTCString().slice(5, 22)} UTC</span><Link href={`/c/${data.id}`}>Open this card →</Link></div>
    </div>
  );
}
