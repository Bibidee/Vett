"use client";
import { useEffect, useRef, type ReactNode } from "react";
/**
 * Fail-safe scroll reveal: content renders visible. After mount, only elements still below the viewport are hidden
 * and then faded in when they scroll into view, so nothing stays hidden if JS or the observer never runs.
 */
export function Reveal({ children, delay = 0, className = "", as: Tag = "div" }: { children: ReactNode; delay?: number; className?: string; as?: "div" | "section" | "li" }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    el.classList.add("pre");
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.remove("pre"); io.disconnect(); } }, { threshold: 0.08 });
    io.observe(el);
    const failsafe = setTimeout(() => el.classList.remove("pre"), 8000);
    return () => { io.disconnect(); clearTimeout(failsafe); };
  }, []);
  return <Tag ref={ref as never} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</Tag>;
}
