/**
 * Prints a printable page (page.ts) to a PDF with headless Chromium (the
 * documents' core, pull request 5; docs/documents-plan.md, "Making files").
 *
 * Which Chromium:
 * - On Vercel, and on any Linux computer such as CI, the serverless build of
 *   Chromium in @sparticuz/chromium, unpacked into the temporary folder on
 *   the first print of a warm function. package.json pins both: Chromium 153,
 *   that package's newest, and puppeteer-core 25.13.0, built for Chrome 155
 *   and the first release clear of a memory advisory in its dependencies
 *   (GHSA-mrhx-c7xc-m3w5, in zod through chromium-bidi); 25.11.0, the one built
 *   for 153, carries it. pdf.test.ts prints with exactly this pair, so a
 *   change to either is tested before it ships; move them together.
 * - On a Mac, where that build cannot run, the computer's own Google Chrome.
 * - RAHAT_CHROME_PATH, when set, names another Chrome or Chromium to use.
 *
 * The page is printed with its scripts off and every request to the network
 * refused: its pictures and fonts are inside it as data addresses, so a
 * request could only come from something that should not be there.
 *
 * One browser is kept per warm function and each print opens and closes its
 * own tab, so the second print in a minute skips Chromium's start.
 */

import { existsSync } from "node:fs";
import type { Browser } from "puppeteer-core";

const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/** How long one print may take before it is given up. */
export const PRINT_TIMEOUT_MS = 25_000;

let browser: Promise<Browser> | null = null;

async function launch(): Promise<Browser> {
  const { default: puppeteer } = await import("puppeteer-core");
  const own = process.env.RAHAT_CHROME_PATH || (process.platform === "darwin" && existsSync(MAC_CHROME) ? MAC_CHROME : "");
  if (own) return puppeteer.launch({ executablePath: own, headless: true, args: ["--font-render-hinting=none"] });
  const { default: chromium } = await import("@sparticuz/chromium");
  return puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: "shell" });
}

async function openBrowser(): Promise<Browser> {
  if (!browser) {
    const starting = launch();
    browser = starting;
    starting.then(
      (b) => b.on("disconnected", () => {
        if (browser === starting) browser = null;
      }),
      () => {
        if (browser === starting) browser = null;
      },
    );
  }
  return browser;
}

/**
 * The PDF of a printable page, A4 as the page's own CSS sets it. A footer is
 * Chromium's footer template, drawn in the bottom margin of every page with
 * its page number and count filled in: an issued document's strip
 * (lib/documents/issue-print.ts), which needs the page's bottom margin left
 * for it (printablePage's strip).
 */
export async function printPdf(html: string, o: { footer?: string } = {}): Promise<Uint8Array> {
  const b = await openBrowser();
  const page = await b.newPage();
  try {
    page.setDefaultTimeout(PRINT_TIMEOUT_MS);
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const url = request.url();
      if (url.startsWith("data:") || url === "about:blank") void request.continue();
      else void request.abort("blockedbyclient");
    });
    await page.setContent(html, { waitUntil: "load", timeout: PRINT_TIMEOUT_MS });
    return await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      timeout: PRINT_TIMEOUT_MS,
      ...(o.footer ? { displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: o.footer } : {}),
    });
  } finally {
    await page.close().catch(() => undefined);
  }
}

/** Closes the kept browser; for tests and scripts that must exit. */
export async function closePrinter(): Promise<void> {
  const b = browser;
  browser = null;
  const instance = b ? await b.catch(() => null) : null;
  if (instance) await instance.close().catch(() => undefined);
}
