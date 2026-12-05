"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getWallets } from "@wallet-standard/app";
import type { Wallet } from "@wallet-standard/base";
import { StandardConnect, StandardDisconnect, type StandardConnectFeature, type StandardDisconnectFeature } from "@wallet-standard/features";

/**
 * Read-only wallet connection via the Wallet Standard: every installed Solana wallet that registers itself
 * (Phantom, Solflare, Backpack, Glow, Magic Eden, OKX, …) is listed. Vett only reads the public address: it never
 * asks for a signature or a transaction. Phones without an extension get "open in wallet app" links; anyone can paste
 * an address instead.
 */
const SOLANA = "solana:mainnet";
const isSolana = (w: Wallet) => w.chains.some((c) => c.startsWith("solana:")) && StandardConnect in w.features;

/** Mobile in-app browser links (documented universal links). */
const MOBILE = [
  { name: "Phantom", href: (u: string, r: string) => `https://phantom.app/ul/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(r)}` },
  { name: "Solflare", href: (u: string, r: string) => `https://solflare.com/ul/v1/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(r)}` },
  { name: "Backpack", href: (u: string, r: string) => `https://backpack.app/ul/v1/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(r)}` },
];
const INSTALL = [
  { name: "Phantom", href: "https://phantom.com/download" },
  { name: "Solflare", href: "https://www.solflare.com/download/" },
  { name: "Backpack", href: "https://backpack.app/download" },
];
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const WALLET_KEY = "vett:wallet";

export function useStandardWallets() {
  const [wallets, setWallets] = useState<readonly Wallet[]>([]);
  useEffect(() => {
    const api = getWallets();
    const sync = () => setWallets(api.get().filter(isSolana));
    sync();
    const offs = [api.on("register", sync), api.on("unregister", sync)];
    return () => offs.forEach((o) => o());
  }, []);
  return wallets;
}

export async function connectWallet(w: Wallet): Promise<string | null> {
  const f = (w.features as unknown as StandardConnectFeature)[StandardConnect];
  const { accounts } = await f.connect();
  const acc = accounts.find((a) => a.chains.some((c) => c === SOLANA || c.startsWith("solana:"))) ?? accounts[0];
  return acc?.address ?? null;
}
export async function disconnectWallet(name: string | null) {
  try {
    sessionStorage.removeItem(WALLET_KEY);
    const w = getWallets().get().find((x) => x.name === name);
    const f = w ? (w.features as unknown as Partial<StandardDisconnectFeature>)[StandardDisconnect] : undefined;
    await f?.disconnect();
  } catch { /* nothing to undo */ }
}

export function WalletPicker({ onDone, compact = false }: { onDone?: () => void; compact?: boolean }) {
  const wallets = useStandardWallets();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [addr, setAddr] = useState("");
  const fid = useId();
  const [mobile, setMobile] = useState(false);
  const [here, setHere] = useState({ url: "", ref: "" });
  useEffect(() => { setMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)); setHere({ url: location.href, ref: location.origin }); }, []);

  const go = (a: string, via: string | null) => {
    try { sessionStorage.setItem(WALLET_KEY, JSON.stringify({ address: a, via })); } catch { /* private mode */ }
    window.dispatchEvent(new Event("vett:wallet"));
    onDone?.();
    router.push(`/w/${a}`);
  };
  async function pick(w: Wallet) {
    setBusy(w.name); setErr(null);
    try { const a = await connectWallet(w); if (a) go(a, w.name); else setErr(`${w.name} returned no Solana account.`); }
    catch (e) { setErr(e instanceof Error && /reject|denied|cancel/i.test(e.message) ? "Connection cancelled." : `${w.name} could not connect.`); }
    finally { setBusy(null); }
  }
  const detected = new Set(wallets.map((w) => w.name.toLowerCase()));
  return (
    <div className={`wpick${compact ? " compact" : ""}`}>
      {wallets.length > 0 && (
        <ul className="wlist" aria-label="Detected wallets">
          {wallets.map((w) => (
            <li key={w.name}><button className="wbtn" onClick={() => pick(w)} disabled={busy !== null}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={w.icon} alt="" width={28} height={28} />
              <span>{w.name}</span><span className="wtag">{busy === w.name ? "connecting…" : "detected"}</span>
            </button></li>
          ))}
        </ul>
      )}
      {wallets.length === 0 && (mobile ? (
        <div className="wnone"><span className="lbl">Open Vett inside your wallet app</span>
          <div className="wchips">{MOBILE.map((m) => <a key={m.name} className="btn sm" href={m.href(here.url, here.ref)}>{m.name}</a>)}</div></div>
      ) : (
        <div className="wnone"><span className="lbl">No Solana wallet extension found</span>
          <div className="wchips">{INSTALL.filter((i) => !detected.has(i.name.toLowerCase())).map((i) => <a key={i.name} className="btn sm" href={i.href} target="_blank" rel="noreferrer">Get {i.name} ↗</a>)}</div></div>
      ))}
      <form className="waddr" onSubmit={(e) => { e.preventDefault(); const a = addr.trim(); if (B58.test(a)) go(a, null); else setErr("That is not a Solana address."); }}>
        <label htmlFor={fid} className="lbl">Or paste any wallet address</label>
        <div className="waddr-row">
          <input id={fid} type="text" className="mono" placeholder="e.g. 7xKX…AsU" value={addr} onChange={(e) => setAddr(e.target.value)} autoComplete="off" spellCheck={false} />
          <button className="btn sm" type="submit">Open</button>
        </div>
      </form>
      {err && <p className="err" role="alert">{err}</p>}
      <p className="wnote">Read-only. Vett reads your public address and nothing else: no signature, no transaction, no funds touched.</p>
    </div>
  );
}

/** Header button: opens the picker in a dialog, or shows the connected address. */
export function ConnectButton() {
  const ref = useRef<HTMLDialogElement>(null);
  const [cur, setCur] = useState<{ address: string; via: string | null } | null>(null);
  useEffect(() => {
    const read = () => { try { const v = sessionStorage.getItem(WALLET_KEY); setCur(v ? JSON.parse(v) : null); } catch { setCur(null); } };
    read(); window.addEventListener("vett:wallet", read); return () => window.removeEventListener("vett:wallet", read);
  }, []);
  if (cur) return (
    <span className="wcur">
      <a className="btn sm" href={`/w/${cur.address}`}><i className="wdot" aria-hidden />{cur.address.slice(0, 4)}…{cur.address.slice(-4)}</a>
      <button className="btn sm ghost" aria-label="Disconnect wallet" onClick={async () => { await disconnectWallet(cur.via); setCur(null); }}>×</button>
    </span>
  );
  return (
    <>
      <button className="btn sm primary" onClick={() => ref.current?.showModal()}>Connect wallet</button>
      <dialog ref={ref} className="wdialog" aria-label="Connect a Solana wallet" onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
        <div className="wdialog-in">
          <div className="wdialog-head"><b>Open your case files</b><button className="btn sm ghost" onClick={() => ref.current?.close()} aria-label="Close">×</button></div>
          <WalletPicker onDone={() => ref.current?.close()} />
        </div>
      </dialog>
    </>
  );
}
