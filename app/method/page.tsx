import { RULES_TABLE, disabledTypes } from "@/lib/rules";
import { RULESET_HISTORY } from "@/lib/rules/registry";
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
      <div className="sheet" style={{ overflowX: "auto" }} tabIndex={0} role="region" aria-label="Rules table (scrolls horizontally)"><table className="rules"><thead><tr><th>Rule</th><th>Supported if</th><th>Contradicted if</th><th>Can’t verify when</th></tr></thead><tbody>
        {RULES_TABLE.map((r) => <tr key={r.id}><td><strong>{r.id}</strong><br />{r.name}{r.id === "R-DEV" && (disabledTypes().has("dev_holding")
          ? <><br /><em>Currently switched off.</em></>
          : <><br /><em>Coverage: developer data came back for 75% of graduated Solana tokens in our first test (3 Dec 2026). All misses were tokenized stocks or stablecoins. A pre-registered retest on 40 launchpad memecoins found 40/40. Tokens without developer data get Can’t verify.</em></>)}</td><td>{r.supported}</td><td>{r.contradicted}</td><td>{r.abstains}</td></tr>)}
      </tbody></table></div>
      <p className="small">Anything between the two columns, or with a required field missing, is Can’t verify. Questions, promises (“will reach 10k holders”), conditionals and claims attributed to others are never decided, and neither are claims that name a different token. Claims about anything else (listings, partnerships, price, team) are Can’t verify: not checkable onchain.</p>
      <h2>How claims are read</h2>
      <ul>
        <li>Every claim keeps its exact words and their position in the text. Numbers are re-read from those words, so “5k” can only mean 5,000.</li>
        <li>Operators follow the wording: “more than” is &gt;, “at least” / “5k+” is ≥, “under” is &lt;, “at most” / “only” is ≤, “about” is ≈. Bare numbers get a stated reading: counts are lower bounds; a bare % is approximate; plain “LP locked” means ≥ 95% (substantially all). The card shows this reading next to the original words.</li>
        <li>Negation is kept (“mint authority <em>not</em> revoked”). “Team” or “insiders” claims are broader than the one developer wallet the data covers, so they are Can’t verify.</li>
        <li>If the AI extractor and the deterministic text check disagree about negation, operator or value, the claim is marked ambiguous and not decided.</li>
      </ul>
      <h2>Version history</h2>
      <ul>{RULESET_HISTORY.map((h) => <li key={h.version}><strong>{h.version}</strong> (from {h.from}): {h.summary}</li>)}</ul>
      <p className="small">Versions are fixed in code. Old cards keep the rules they were sealed with.</p>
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
        <li>Verdicts are only as good as Coingecko’s indexed data. Holder data is beta; locked liquidity is a daily figure and a share of the LP that exists now, so it says nothing about burning and is ignored for near-empty pools.</li>
        <li>“Supported” means the data matched one claim at one moment. It does not mean a token is safe. “Contradicted” is not proof of fraud.</li>
        <li>Results are never reused: every check fetches fresh data. No security audit has been done.</li>
        <li>Rate limits: 20 checks per hour per IP on the web, 10 per hour per Telegram chat.</li>
      </ul>
      <p>On-chain data powered by Coingecko API · Point-in-time data, not investment advice.</p>
    </div>
  );
}
