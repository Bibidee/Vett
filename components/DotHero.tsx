"use client";
import { useEffect, useRef } from "react";

/**
 * Dot-matrix hero. The promo's words are drawn as dots; a highlighter beam sweeps across and the same dots re-form
 * into the token's real price line (from a sealed card's chart context), then back. Data-driven: the chart shape is
 * whatever the chain showed. Reduced motion: the chart state, static.
 */
type P = { ax: number; ay: number; bx: number; by: number; d: number; kind: 0 | 1 | 2 };

function textPoints(lines: string[], w: number, h: number, step: number) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  let size = Math.min(h / (lines.length * 1.25), 140);
  g.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const widest = Math.max(...lines.map((l) => g.measureText(l).width));
  if (widest > w * 0.94) { size *= (w * 0.94) / widest; }
  g.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
  lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.12));
  const data = g.getImageData(0, 0, w, h).data; const pts: [number, number][] = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (data[(y * w + x) * 4 + 3] > 140) pts.push([x, y]);
  return pts;
}

/** Price line over the pool's real life, then the drain: a red cut where the liquidity was removed and a flat red floor after it. */
function chartPoints(candles: [number, number][], w: number, h: number, step: number) {
  const ys = candles.map((c) => c[1]); const lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = h * 0.14, x0 = w * 0.04, x1 = w * 0.8, cut = w * 0.84, x2 = w * 0.96, floor = h - pad * 0.55;
  const Y = (v: number) => h - pad - ((v - lo) / (hi - lo || 1)) * (h - pad * 2.2);
  const line: [number, number][] = [], area: [number, number][] = [], red: [number, number][] = [];
  let lastY = h / 2;
  for (let x = x0; x <= x1; x += step * 0.55) {
    const f = ((x - x0) / (x1 - x0)) * (candles.length - 1), i = Math.min(candles.length - 2, Math.floor(f)), t = f - i;
    const y = Y(candles[i][1] * (1 - t) + candles[i + 1][1] * t); lastY = y;
    line.push([x, y]);
    for (let yy = y + step * 1.4; yy < floor; yy += step * 1.4) if (((x / step) | 0) % 2 === 0) area.push([x, yy]);
  }
  for (let x = x1; x <= cut; x += step * 0.55) line.push([x, lastY]);
  for (let y = lastY; y <= floor; y += step * 0.6) red.push([cut, y]);
  for (let x = cut; x <= x2; x += step * 0.55) red.push([x, floor]);
  return { line, area, red };
}

export function DotHero({ lines, candles, caption, label }: { lines: string[]; candles: [number, number][]; caption: { says: string; shows: string }; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv || candles.length < 3) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let raf = 0, pts: P[] = [], W = 0, H = 0, start = performance.now(), visible = true;
    const build = () => {
      W = cv.clientWidth; H = cv.clientHeight;
      if (W < 10 || H < 10) { pts = []; return; } // not laid out (hidden or zero-size): nothing to draw
      cv.width = W * dpr; cv.height = H * dpr;
      const step = W < 640 ? 5 : 6;
      const A = textPoints(lines, W, H, step);
      const { line, area, red } = chartPoints(candles, W, H, step);
      const B = [...line.map((p) => ({ p, k: 1 as const })), ...area.map((p) => ({ p, k: 0 as const })), ...red.map((p) => ({ p, k: 2 as const }))];
      A.sort((a, b) => a[0] - b[0]); B.sort((a, b) => a.p[0] - b.p[0]);
      const n = Math.max(A.length, B.length);
      pts = Array.from({ length: n }, (_, i) => {
        const a = A[Math.floor((i / n) * A.length)], b = B[Math.floor((i / n) * B.length)];
        return { ax: a[0], ay: a[1], bx: b.p[0], by: b.p[1], d: b.p[0] / W, kind: b.k };
      });
    };
    build();
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const CYCLE = 9000; // hold words 2.4s · morph 2s · hold chart 3s · morph back 1.6s
    const draw = (now: number) => {
      const g = cv.getContext("2d")!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const t = reduce ? 4800 : (now - start) % CYCLE;
      let k: number, beam: number | null = null;
      if (t < 2400) k = 0; else if (t < 4400) { k = (t - 2400) / 2000; beam = k; } else if (t < 7400) k = 1; else { k = 1 - (t - 7400) / 1600; }
      for (const p of pts) {
        const local = Math.max(0, Math.min(1, (k * 1.35 - p.d * 0.35)));
        const e = ease(local);
        const x = p.ax + (p.bx - p.ax) * e, y = p.ay + (p.by - p.ay) * e;
        const toB = e > 0.5;
        g.fillStyle = !toB ? "rgba(243,240,232,.82)" : p.kind === 2 ? "rgba(255,107,94,.98)" : p.kind === 1 ? "rgba(243,240,232,.95)" : "rgba(243,240,232,.14)";
        const s = toB && p.kind ? 2.5 : 1.9;
        g.fillRect(x - s / 2, y - s / 2, s, s);
      }
      if (beam !== null) {
        const bx = beam * W * 1.1 - W * 0.05;
        const grd = g.createLinearGradient(bx - 60, 0, bx + 6, 0);
        grd.addColorStop(0, "rgba(255,212,59,0)"); grd.addColorStop(1, "rgba(255,212,59,.28)");
        g.fillStyle = grd; g.fillRect(bx - 60, 0, 66, H);
        g.fillStyle = "rgba(255,212,59,.95)"; g.fillRect(bx, 0, 2, H);
      }
      if (k > 0.85 && label) {
        g.globalAlpha = Math.min(1, (k - 0.85) / 0.15);
        g.font = `600 ${W < 640 ? 10 : 12}px ui-monospace, SFMono-Regular, Menlo, monospace`; g.fillStyle = "#ff6b5e"; g.textAlign = "right";
        g.fillText(label, W * 0.96, H - H * 0.14 * 0.55 - 10); g.globalAlpha = 1;
      }
      if (!reduce && visible) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible && !reduce) { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); } });
    io.observe(cv);
    const ro = new ResizeObserver(() => { build(); if (reduce) draw(performance.now()); });
    ro.observe(cv);
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); };
  }, [lines, candles, label]);
  return (
    <figure className="dothero">
      <canvas ref={ref} role="img" aria-label={`The promo says: ${caption.says}. The chain shows: ${caption.shows}.`} />
      <figcaption>
        <span><b className="lbl">The promo says</b>{caption.says}</span>
        <span className="dh-arrow" aria-hidden>→</span>
        <span><b className="lbl">The chain shows</b>{caption.shows}</span>
      </figcaption>
    </figure>
  );
}
