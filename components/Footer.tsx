import { env } from "@/lib/env";
export const ATTRIBUTION = "Data by Coingecko API";
export function Footer() {
  return (
    <footer className="foot"><div className="wrap">
      <div>{ATTRIBUTION} · Point-in-time data, not investment advice.</div>
      <div><a href="https://github.com/Bibidee/Vett">GitHub</a> · Rules v{env.rulesVersion}</div>
    </div></footer>
  );
}
