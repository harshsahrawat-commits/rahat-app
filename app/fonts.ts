import { Newsreader, Geist, Source_Code_Pro, Mukta } from "next/font/google";

// Headings + wordmark: Newsreader 500/600 normal. The brand bible calls the
// 500-600 window "narrow and intentional", so both are kept. Loaded as its own
// call so we don't pull the full weight x style cross-product — only the faces
// the bible specifies (was: 400/500/600 x normal/italic = 6 files).
export const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["500", "600"],
  style: ["normal"],
  display: "swap",
  variable: "--font-newsreader",
});

// Pull quotes only: Newsreader italic, weight 400 (brand bible). A separate call
// keeps this to the single italic face rather than an italic for every weight.
export const newsreaderItalic = Newsreader({
  subsets: ["latin"],
  weight: ["400"],
  style: ["italic"],
  display: "swap",
  variable: "--font-newsreader-italic",
});

export const geist = Geist({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-geist",
});

export const sourceCodePro = Source_Code_Pro({
  subsets: ["latin"],
  weight: ["400"],
  display: "swap",
  variable: "--font-source-code-pro",
});

// Devanagari accents (राहत), weight 500. Loaded with both latin + devanagari
// subsets so the wordmark sits cleanly next to the Newsreader latin "Rahat".
export const mukta = Mukta({
  subsets: ["latin", "devanagari"],
  weight: ["500"],
  display: "swap",
  variable: "--font-mukta",
});
