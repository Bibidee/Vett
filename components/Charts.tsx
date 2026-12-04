"use client";
import { useId, useRef, useState } from "react";
import type { Line } from "@/lib/zones";

const usd = (v: number) => v >= 1 ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : `$${v.toPrecision(3)}`;
const fmt = (v: number, unit: string) => `${v.toLocaleString("en-US", { maximumFractionDigits: unit ? 2 : 0 })}${unit}`;

/** 7-day price (4h closes): single series, so the title names it and there is no legend. Crosshair + tooltip on hover/focus. */
export function PriceChart({ data, change }: { data: [number, number][]; change: number | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const gid = useId();
  if (data.length < 2) return <p className="small">Not enough price history for a chart.</p>;
  const W = 600, H = 150, P = 6;
  const xs = data.map((d) => d[0]), ys = data.map((d) => d[1]);
  const x0 = xs[0], x1 = xs[xs.length - 1], lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || hi || 1;
  const X = (t: number) => P + ((t - x0) / (x1 - x0)) * (W - 2 * P);
  const Y = (v: number) => P + (1 - (v - lo) / span) * (H - 2 * P);
  const path = data.map((d, i) => `${i ? "L" : "M"}${X(d[0]).toFixed(1)},${Y(d[1]).toFixed(1)}`).join("");
  const up = (change ?? ys[ys.length - 1] - ys[0]) >= 0;
  const move = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const t = x0 + ((clientX - r.left) / r.width) * (x1 - x0);
    let best = 0; for (let i = 1; i < data.length; i++) if (Math.abs(data[i][0] - t) < Math.abs(data[best][0] - t)) best = i;
    setHover(best);
  };
  const h = hover !== null ? data[hover] : null;
  return (
    <figure className="chart" style={{ margin: 0 }}>
      <div className="chart-tip" aria-live="polite">{h ? <><b>{usd(h[1])}</b> <span>{new Date(h[0] * 1000).toUTCString().slice(5, 22)} UTC</span></> : <><b>{usd(ys[ys.length - 1])}</b> <span>latest 4h close</span></>}</div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="chart-svg" role="img" aria-label={`Price over 7 days, from ${usd(ys[0])} to ${usd(ys[ys.length - 1])}`}
        tabIndex={0} onMouseMove={(e) => move(e.clientX)} onMouseLeave={() => setHover(null)}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") setHover((v) => Math.max(0, (v ?? data.length) - 1)); if (e.key === "ArrowRight") setHover((v) => Math.min(data.length - 1, (v ?? -1) + 1)); }}
        onTouchMove={(e) => move(e.touches[0].clientX)}>
        <defs><linearGradient id={gid} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={up ? "var(--ok)" : "var(--bad)"} stopOpacity=".18" /><stop offset="1" stopColor={up ? "var(--ok)" : "var(--bad)"} stopOpacity="0" /></linearGradient></defs>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={0} x2={W} y1={H * f} y2={H * f} className="grid" />)}
        <path d={`${path}L${X(x1)},${H}L${X(x0)},${H}Z`} fill={`url(#${gid})`} />
        <path d={path} fill="none" stroke={up ? "var(--ok)" : "var(--bad)"} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="draw" />
        {h && <><line x1={X(h[0])} x2={X(h[0])} y1={0} y2={H} className="cross" /><circle cx={X(h[0])} cy={Y(h[1])} r="4.5" fill={up ? "var(--ok)" : "var(--bad)"} stroke="var(--panel)" strokeWidth="2" vectorEffect="non-scaling-stroke" /></>}
      </svg>
      <figcaption className="chart-axis"><span>{new Date(x0 * 1000).toUTCString().slice(5, 11)}</span><span>7 days · 4h closes · USD</span><span>{new Date(x1 * 1000).toUTCString().slice(5, 11)}</span></figcaption>
    </figure>
  );
}

/** Holder distribution: parts of a whole by rank band. One hue, darkest = most concentrated. Legend + 2px gaps + hover. */
export function DistributionBar({ d }: { d: { top10: number | null; d11_20: number | null; d21_40: number | null; rest: number | null } }) {
  const [hover, setHover] = useState<number | null>(null);
  const segs = [["Top 10", d.top10, 1], ["11–20", d.d11_20, .62], ["21–40", d.d21_40, .4], ["Rest", d.rest, .18]] as const;
  const valid = segs.filter(([, v]) => typeof v === "number" && v > 0) as unknown as [string, number, number][];
  if (!valid.length) return null;
  return (
    <figure style={{ margin: 0 }}>
      <div className="dist" role="img" aria-label={`Supply held: ${valid.map(([l, v]) => `${l} ${v.toFixed(1)}%`).join(", ")}`}>
        {valid.map(([l, v, o], i) => (
          <span key={l} style={{ flexGrow: v, background: `color-mix(in oklab, var(--signal) ${o * 100}%, var(--panel-2))` }} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            {v >= 9 && <em>{v.toFixed(0)}%</em>}
            {hover === i && <i className="tip">{l} wallets hold {v.toFixed(2)}%</i>}
          </span>
        ))}
      </div>
      <figcaption className="legend">{valid.map(([l, v, o]) => <span key={l}><i style={{ background: `color-mix(in oklab, var(--signal) ${o * 100}%, var(--panel-2))` }} />{l} · {v.toFixed(1)}%</span>)}</figcaption>
    </figure>
  );
}

/** Claimed vs shown on the rule's own scale: zones = the rule thresholds, hollow pin = claim, solid pin = chain. */
export function NumberLine({ line, verdict }: { line: Line; verdict: "supported" | "contradicted" | "cant_verify" }) {
  const [a, b] = line.domain; const pos = (v: number) => `${Math.max(0, Math.min(100, ((v - a) / (b - a)) * 100))}%`;
  return (
    <figure className="nl" style={{ margin: "6px 0 4px" }} aria-label={`${line.label}: claimed ${fmt(line.claimed, line.unit)}, data shows ${fmt(line.actual, line.unit)}`}>
      <div className="nl-track">
        {line.zones.map((z, i) => <span key={i} className={`nl-z ${z.kind}`} style={{ left: pos(z.from), width: `calc(${pos(z.to)} - ${pos(z.from)})` }} />)}
        <span className="nl-pin claimed" style={{ left: pos(line.claimed) }}><b>Claimed {fmt(line.claimed, line.unit)}</b></span>
        <span className={`nl-pin actual ${verdict}`} style={{ left: pos(line.actual) }}><b>Chain {fmt(line.actual, line.unit)}</b></span>
      </div>
      <figcaption className="chart-axis"><span>{fmt(a, line.unit)}</span><span>{line.label} · zones are rule thresholds</span><span>{fmt(b, line.unit)}</span></figcaption>
    </figure>
  );
}
