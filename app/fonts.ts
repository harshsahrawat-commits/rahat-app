import localFont from "next/font/local";

// Rahat has two typefaces (the owner, 7 October 2026; docs/product-look.md):
// Lexend for everything people read and use, in the product and on the
// website; Newsreader for the Rahat wordmark and the website's headlines.
// Both are loaded here, for every route, so the website and the product share
// one copy of each. Kalam, Geist, Source Code Pro and Mukta were retired the
// same day.
//
// The files live in fonts/ at the repository root (not under app/, where every
// folder counts as a page name: lib/school/reserved-slugs.test.ts), beside
// their SIL Open Font License text, and are served by Rahat itself. Until 16 October 2026 they were fetched from
// Google Fonts while the app was being built, and that fetch failed at random,
// breaking builds that changed nothing about fonts (issue #174). The files are
// made from Google's own font repository by scripts/fonts/build-fonts.py,
// which says how, so a build never asks Google.

// Lexend, one variable file. The weights the type scale uses are 400, 500 and
// 600; declaring that range makes any other request land on the nearest of
// them, as it did when Google served the three as separate faces. The file
// holds 400 to 900: build-fonts.py drops the lighter weights, which nothing
// asks for, so a weight below 400 would need the script changed first.
export const lexend = localFont({
  src: "../fonts/lexend.woff2",
  weight: "400 600",
  style: "normal",
  display: "swap",
  variable: "--font-lexend",
});

// Newsreader 500 and 600, normal only: the wordmark and website headlines. The
// stand-in font shown while it loads is sized from Times New Roman, a serif
// like Newsreader; the default would be Arial. Its file holds 400 to 800, for
// the same reason as Lexend's.
export const newsreader = localFont({
  src: "../fonts/newsreader.woff2",
  weight: "500 600",
  style: "normal",
  display: "swap",
  variable: "--font-newsreader",
  adjustFontFallback: "Times New Roman",
});
