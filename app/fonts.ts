import { Lexend, Newsreader } from "next/font/google";

// Rahat has two typefaces (the owner, 7 October 2026; docs/product-look.md):
// Lexend for everything people read and use, in the product and on the
// website; Newsreader for the Rahat wordmark and the website's headlines.
// Both are loaded here, for every route, so the website and the product share
// one copy of each. Kalam, Geist, Source Code Pro and Mukta were retired the
// same day.

// Lexend 400, 500 and 600: the three weights the type scale uses.
export const lexend = Lexend({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-lexend",
});

// Newsreader 500 and 600, normal only: the wordmark and website headlines.
export const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["500", "600"],
  style: ["normal"],
  display: "swap",
  variable: "--font-newsreader",
});
