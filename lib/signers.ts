/**
 * Trusted receipt signers. A receipt only verifies if its transaction was signed by a key listed here for that
 * network and time. Rotation: add a new entry with `from`, set `until` on the old one; never delete entries, so old
 * receipts keep verifying. Public keys only.
 */
export interface Signer { pubkey: string; network: "devnet" | "mainnet-beta"; from: string; until: string | null; note: string }
export const SIGNERS: Signer[] = [
  { pubkey: "CaHWV4JwH9FagADmWDaAZYEhf8u6hwmYBsw6jgtwW55m", network: "devnet", from: "2026-12-04T00:00:00Z", until: null, note: "Throwaway receipt wallet (memo-only), created 4 Dec 2026" },
  { pubkey: "CaHWV4JwH9FagADmWDaAZYEhf8u6hwmYBsw6jgtwW55m", network: "mainnet-beta", from: "2026-12-04T00:00:00Z", until: null, note: "Same key; mainnet use starts once funded" },
];
/** Genesis hashes identify the cluster a transaction really lives on. */
export const GENESIS: Record<string, string> = {
  "mainnet-beta": "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  devnet: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
};
export const PUBLIC_RPC: Record<string, string> = { "mainnet-beta": "https://api.mainnet-beta.solana.com", devnet: "https://api.devnet.solana.com" };
export const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export function trustedSigner(pubkey: string, network: string, atIso: string | null): Signer | null {
  const t = atIso ? Date.parse(atIso) : Date.now();
  return SIGNERS.find((s) => s.pubkey === pubkey && s.network === network && Date.parse(s.from) <= t && (!s.until || t < Date.parse(s.until))) ?? null;
}
