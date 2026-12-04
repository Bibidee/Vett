import { RULES_TABLE, disabledTypes } from "@/lib/rules";
import { env } from "@/lib/env";
import { loadKeypair } from "@/lib/receipt";

export const dynamic = "force-dynamic";
export const metadata = { title: "Method · Vett" };

function signer(): string | null {
  try { return env.receiptKey ? loadKeypair(env.receiptKey).publicKey.toBase58() : null; } catch { return null; }
}

export default function Method() {
  const pub = signer();
  return (
    <div className="narrow prose" style={{ margin: "0 auto", paddingTop: 48 }}>
      <div className="eyebrow">Method</div>
      <h1 style={{ margin: "14px 0 18px" }}>How Vett <em>decides</em></h1>
      <p>Vett checks the factual claims in a token promotion against onchain data. <strong>Claims are pulled out of the text by fixed patterns</strong> or by an OpenAI model that can only call one extraction tool and sees no data. The card shows which one ran. Nothing that reads the text decides a verdict. Fixed, versioned rules (below) decide each verdict. Missing, stale or ambiguous data always gives Can’t verify, never Contradicted.</p>
      <h2>Rules v{env.rulesVersion}</h2>
      <div className="sheet" style={{ overflowX: "auto" }}><table className="rules"><thead><tr><th>Rule</th><th>Supported if</th><th>Contradicted if</th></tr></thead><tbody>
        {RULES_TABLE.map((r) => <tr key={r.id}><td><strong>{r.id}</strong><br />{r.name}{r.id === "R-DEV" && (disabledTypes().has("dev_holding")
          ? <><br /><em>Currently switched off.</em></>
          : <><br /><em>Coverage: developer data came back for 75% of graduated Solana tokens in our first test (3 Dec 2026). All misses were tokenized stocks or stablecoins. A pre-registered retest on 40 launchpad memecoins found 40/40. Tokens without developer data get Can’t verify.</em></>)}</td><td>{r.supported}</td><td>{r.contradicted}</td></tr>)}
      </tbody></table></div>
      <p className="small">Anything between the two columns, or with a required field missing, is Can’t verify. Claims about anything else (listings, partnerships, price, team) are Can’t verify: not checkable onchain. Organic volume can never be Supported.</p>
      <h2>Data sources</h2>
      <ul>
        <li>CoinGecko onchain API (Analyst tier), server-side only: token info, top pools by token, pool by address, and liquidity events (PumpSwap and Meteora DAMM v2 pools only).</li>
        <li>Solana RPC <span className="mono">getAccountInfo</span> for mint and freeze authority. This is authoritative; CoinGecko authority fields are secondary.</li>
        <li>Each value shows its read time and API path on the card.</li>
      </ul>
      <h2>Receipts</h2>
      <p>The card is canonicalised (RFC 8785), hashed with SHA-256, and the hash is written to Solana with the Memo program as <span className="mono">vett:v1:&#123;checkId&#125;:&#123;hash&#125;</span>. The Verify button recomputes the hash in your browser and compares it with the memo read from chain. Network: <span className="mono">{env.network}</span>. Receipt signer: <span className="mono">{pub ?? "not configured"}</span>. Check that the memo’s signer is this address.</p>
      <h2>Limits</h2>
      <ul>
        <li>Verdicts are only as good as CoinGecko’s indexed data. Holder data is beta; locked liquidity is updated daily.</li>
        <li>“Supported” means the data matched one claim at one moment. It does not mean a token is safe. “Contradicted” is not proof of fraud.</li>
        <li>Results are never reused: every check fetches fresh data. No security audit has been done.</li>
        <li>Rate limits: 20 checks per hour per IP on the web, 10 per hour per Telegram chat.</li>
      </ul>
      <p>Data by Coingecko API · Point-in-time data, not investment advice.</p>
    </div>
  );
}
