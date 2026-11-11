/**
 * Issue's printing, on the server (the documents' core, pull request 10, part
 * a): the check code made and hashed, the address its QR opens, and the strip
 * Chromium prints along the bottom of every page of an issued PDF (the
 * owner's answer 1a of 3 November 2026; mock-up
 * https://claude.ai/artifact/WTtkEQLemC2prGiL4zw9bZ, picture 2, A): a small
 * QR, then the number and who issued it on which date, how to check it with
 * the code, and the page of how many. A document printed when it is sent for
 * signing says who sent it for signing on which date and that it is valid
 * only once everyone has signed instead, because those bytes are what every
 * signer signs and never change, whether the signing completes or is
 * withdrawn (#771).
 *
 * The strip is Chromium's own page footer (printPdf's footer, with the
 * pageNumber and totalPages it fills in), so it repeats on every page
 * without touching the school's page above it. It carries the same
 * fixed-weight document font as the page, inside it as data addresses,
 * because the footer is drawn apart from the page and the Vercel Function
 * has no fonts of its own (#334).
 *
 * Server only: the code comes from node:crypto.
 */

import { createHash, randomInt } from "node:crypto";
import { qrPath } from "@/lib/admissions/poster";
import { appUrl } from "@/lib/app-url";
import { printStack, type DocumentFont } from "./fonts";
import { CHECK_CODE_ALPHABET, CHECK_CODE_LENGTH, formatCheckCode } from "./issue";
import { printFontFaces } from "./print/print-fonts";
import { ISSUE_WORDS } from "./words";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** A new check code: twelve characters, each drawn evenly from the alphabet. */
export function makeCheckCode(): string {
  let code = "";
  for (let i = 0; i < CHECK_CODE_LENGTH; i++) code += CHECK_CODE_ALPHABET[randomInt(CHECK_CODE_ALPHABET.length)];
  return code;
}

/** The code as the database keeps it: its sha256 in hex (verify_document hashes what it is given the same way). */
export function hashCheckCode(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

/** The page a code's QR opens: <app>/check/<code>. */
export function checkAddress(code: string): string {
  return `${appUrl()}/check/${code}`;
}

/** The check page's address as people type it, without "https://". */
export function checkPageInWords(): string {
  return `${appUrl().replace(/^https?:\/\//, "")}/check`;
}

/** How much room the strip takes at the bottom of every page (the page's bottom margin). */
export const STRIP_MARGIN = "30mm";

/**
 * The strip along the bottom of every page, as Chromium's footer template.
 * Everything in it is escaped; the QR is drawn as one SVG path from the
 * code's address; the code and the page number are kept on one line. Chromium draws a footer at three quarters of the size it
 * is given, so 9.5 pt prints as about 7 pt and the 21 mm QR as about 16 mm, big
 * enough for a phone to read off paper (checked by printing, 3 November
 * 2026).
 */
export async function issueStrip(d: {
  number: string;
  schoolName: string;
  issuedOn: string;
  code: string;
  font: DocumentFont;
  /** Printed when it is sent for signing, so not issued yet. */
  sentForSigning?: boolean;
}): Promise<string> {
  const qr = qrPath(checkAddress(d.code));
  const faces = await printFontFaces(d.font);
  const s = ISSUE_WORDS.strip;
  return `<style>${faces}
.rahat-strip{box-sizing:border-box;width:100%;margin:0 20mm 6mm;display:flex;align-items:center;gap:4mm;font-family:${printStack(d.font)};font-size:9.5pt;line-height:1.4;color:#333;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
.rahat-strip svg{flex:none;width:21mm;height:21mm;}
.rahat-strip .words{flex:1;border-top:0.7pt solid #999;padding-top:2mm;}
.rahat-strip b{color:#000;font-weight:700;}
.rahat-strip .keep{white-space:nowrap;}
</style><div class="rahat-strip"><svg viewBox="0 0 ${qr.size} ${qr.size}" shape-rendering="crispEdges" aria-hidden="true"><rect width="${qr.size}" height="${qr.size}" fill="#fff"/><path d="${qr.d}" fill="#000"/></svg><div class="words"><b>${escape(d.number)}</b> · ${escape((d.sentForSigning ? s.sentForSigning : s.issuedBy)(d.schoolName, d.issuedOn))}<br>${escape(s.check(checkPageInWords()))} <span class="keep"><b>${escape(formatCheckCode(d.code))}</b> · ${escape(s.page)} <span class="pageNumber"></span> ${escape(s.of)} <span class="totalPages"></span></span></div></div>`;
}
