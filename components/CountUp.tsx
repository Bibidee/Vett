"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Shows the real value from the first render (server HTML, no-JS, screen readers, reduced motion). Only when the
 * element scrolls into view with motion allowed does it replay a short count-up to the same value, so a loading state
 * is never shown as zero.
 */
export function CountUp({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [n, setN] = useState(value);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches || value === 0) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return; io.disconnect();
      const t0 = performance.now(), d = 900;
      const tick = (t: number) => { const p = Math.min(1, (t - t0) / d); setN(Math.round(value * (0.4 + 0.6 * (1 - Math.pow(1 - p, 3))))); if (p < 1) requestAnimationFrame(tick); else setN(value); };
      requestAnimationFrame(tick);
    }, { threshold: 0.5 });
    io.observe(el); return () => io.disconnect();
  }, [value]);
  return <b ref={ref as never} aria-label={`${value.toLocaleString("en-US")}${suffix}`}>{n.toLocaleString("en-US")}{suffix}</b>;
}
