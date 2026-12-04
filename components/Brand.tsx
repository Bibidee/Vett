import Link from "next/link";
/** Three bars: Supported, Contradicted, Can't verify. */
export function Brand() {
  return <Link href="/" className="brand" aria-label="Vett home"><span className="brand-mark" aria-hidden><i /><i /><i /></span>Vett</Link>;
}
