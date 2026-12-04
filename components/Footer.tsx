import { env } from "@/lib/env";
export const ATTRIBUTION = "Data by Coingecko API";
export function Footer() {
  return (
    <footer className="foot"><div className="wrap">
      <div><a className="attr" href="https://www.coingecko.com/en/api">{ATTRIBUTION}</a> · Point-in-time data, not investment advice.</div>
      <div>Rules v{env.rulesVersion} · Receipts on Solana {env.network} · <a href="https://github.com/Bibidee/Vett">Source on GitHub</a></div>
    </div></footer>
  );
}
