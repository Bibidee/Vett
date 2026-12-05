import Link from "next/link";
/** The Vett mark: a highlighter-yellow tile with a check that is also a V. */
export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 26 26" aria-hidden>
      <rect x="0.5" y="0.5" width="25" height="25" rx="7" fill="var(--signal)" />
      <path d="M6.5 8.5 L11.6 18.2 L19.8 5.8" fill="none" stroke="#141414" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
export function Brand() {
  return <Link href="/" className="brand" aria-label="Vett home"><BrandMark />vett</Link>;
}
