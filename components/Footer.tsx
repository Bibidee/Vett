import Link from "next/link";
import { env } from "@/lib/env";
import { loadKeypair } from "@/lib/receipt";
import { GITHUB_URL, TELEGRAM_URL, solscan } from "@/lib/present";
import { Brand } from "./Brand";

export const ATTRIBUTION = "On-chain data powered by Coingecko API";
function signer() { try { return env.receiptKey ? loadKeypair(env.receiptKey).publicKey.toBase58() : null; } catch { return null; } }

export function Footer() {
  const pub = signer();
  return (
    <footer className="foot"><div className="wrap">
      <div className="foot-grid">
        <div>
          <Brand />
          <p className="small" style={{ maxWidth: 340, marginTop: 14 }}>Case files for every token in your wallet, and claim-by-claim checks of Solana promotions, from Coingecko onchain data and Solana, with fixed rules and receipts on Solana.</p>
          <p style={{ margin: "14px 0 0" }}><a className="attr" href="https://www.coingecko.com/en/api?utm_source=vett&utm_medium=referral">{ATTRIBUTION}</a></p>
        </div>
        <div><h4>Product</h4><ul>
          <li><Link href="/#wallet">Wallet case files</Link></li><li><Link href="/#check">Check a promo</Link></li><li><a href={TELEGRAM_URL}>Telegram bot</a></li><li><Link href="/#latest">Latest checks</Link></li><li><Link href="/ledger">Shill Ledger</Link></li><li><Link href="/method">Method & rules</Link></li>
        </ul></div>
        <div><h4>Verify</h4><ul>
          {pub && <li><a href={solscan("account", pub, env.network)}>Receipt wallet on Solscan</a></li>}
          <li><a href="https://github.com/solana-program/memo">SPL Memo program</a></li>
          <li><a href={`${GITHUB_URL}/blob/main/VALIDATION.md`}>Validation log</a></li>
        </ul></div>
        <div><h4>Build</h4><ul>
          <li><a href={GITHUB_URL}>Source on GitHub</a></li><li><a href="https://www.coingecko.com/en/api?utm_source=vett&utm_medium=referral">Coingecko API</a></li><li><a href="https://superteam.fun/earn/hackathon/long-tail">Long Tail hackathon</a></li>
        </ul></div>
      </div>
      <div className="wordmark" aria-hidden>vett</div>
      <div className="foot-bottom"><span>{ATTRIBUTION} · Point-in-time data, not investment advice. Verdicts describe data, never people.</span><span className="mono">rules v{env.rulesVersion} · receipts: solana {env.network}</span></div>
    </div></footer>
  );
}
