import localFont from "next/font/local";
export { GeistSans } from "geist/font/sans";
export { GeistMono } from "geist/font/mono";

// Instrument Serif, SIL Open Font License (app/fonts/OFL-instrument-serif.txt). Self-hosted.
export const serif = localFont({
  src: [
    { path: "../app/fonts/instrument-serif-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../app/fonts/instrument-serif-latin-400-italic.woff2", weight: "400", style: "italic" },
  ],
  variable: "--font-serif", display: "swap",
});
