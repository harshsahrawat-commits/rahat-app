/**
 * What Rahat prints onto a signed document (the signing tail's S2;
 * docs/documents.md, section 4, "Signing"): a signer's stamp, the signatures page
 * the first stamp without a box adds, and the certificate of completion.
 * Each is a small page of HTML printed by the same Chromium and in the same
 * fixed-weight fonts as the document (print/pdf.ts, print/print-fonts.ts),
 * so a Hindi name prints as well as an English one; pdf.ts then draws or
 * copies it onto the PDF as an incremental update.
 *
 * The stamp is Rahat's photo of the signer's handwritten signature, resized,
 * or their typed name where they have none, with their name, role and the
 * time in India under it, as DocuSign places one (the owner, 20 October
 * 2026). The certificate lists every signature: who, in what role, how they
 * were checked, the exact words agreed, the answer, the IP address and the
 * device, each time in India's time (decision 9).
 *
 * Everything a person typed is escaped. Server only.
 */

import { printStack, type DocumentFont } from "../fonts";
import { printFontFaces } from "../print/print-fonts";
import { SIGNING_WORDS, signedAtInWords } from "../words";
import { SIGNATURES_PAGE } from "./sizes";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const w = SIGNING_WORDS;

/** How far down a stamp its rule sits (its padding and the signature's height), where an empty place's dotted line goes too. */
const STAMP_RULE = SIGNATURES_PAGE.stampRule;

async function shell(font: DocumentFont, page: string, css: string, body: string): Promise<string> {
  const faces = await printFontFaces(font);
  return `<!doctype html><html><head><meta charset="utf-8"><style>${faces}
@page{size:${page};margin:0;}
html,body{margin:0;padding:0;background:#fff;}
body{font-family:${printStack(font)};color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
${css}</style></head><body>${body}</body></html>`;
}

export type StampInput = {
  font: DocumentFont;
  name: string;
  role: string;
  typedName: string;
  signedAt: Date;
  /** The signer's photo of their handwritten signature, as a data address (image/png or image/jpeg). */
  image: string | null;
};

/** The typed name's size on the stamp: 17 pt, smaller for a long name, never below 9 pt (#831). */
export function typedNameSize(name: string, width: number): number {
  const widest = 17;
  const floor = 9;
  // A letter of an italic typeface is a little over half as wide as the type is high (0.55, to stay on the safe side of wide capitals); counted by letters, not code units.
  const fits = (width - 4) / (0.55 * Math.max(1, [...name].length));
  return Math.round(Math.min(widest, Math.max(floor, fits)) * 10) / 10;
}

/**
 * A stamp, the size of a slot on the signatures page (pdf.ts scales it into
 * a box on the document): the signature above a thin rule, then the name,
 * the role and when.
 */
export async function stampHtml(d: StampInput): Promise<string> {
  const s = SIGNATURES_PAGE;
  const mark =
    d.image && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(d.image)
      ? `<img src="${d.image}" alt="">`
      : `<span class="typed" style="font-size:${typedNameSize(d.typedName, s.stampWidth)}pt">${escape(d.typedName)}</span>`;
  return shell(
    d.font,
    `${s.stampWidth}pt ${s.stampHeight}pt`,
    `.stamp{box-sizing:border-box;width:${s.stampWidth}pt;height:${s.stampHeight}pt;padding:1pt 2pt;overflow:hidden;}
.mark{box-sizing:border-box;height:${STAMP_RULE - 1}pt;display:flex;align-items:flex-end;border-bottom:0.6pt solid #555;}
.mark img{max-height:29pt;max-width:${s.stampWidth - 4}pt;object-fit:contain;}
.typed{font-size:17pt;font-style:italic;line-height:1;white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis;padding:0.15em 0.1em 0.25em;margin:-0.15em -0.1em -0.25em;}
.who{font-size:7.5pt;line-height:1.3;margin-top:1.5pt;color:#222;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}`,
    `<div class="stamp"><div class="mark">${mark}</div><div class="who">${escape(w.stamp.by(d.name, d.role))}<br>${escape(
      w.stamp.at(signedAtInWords(d.signedAt)),
    )}</div></div>`,
  );
}

/**
 * The signatures page, added once after the document's own pages when a
 * signer has no box on it: the heading, the document's number and title, and
 * one numbered place for each signer it is given (signing.ts gives those with
 * no place of their own in the document) with an outline where the stamp
 * goes, measured as pdf.ts measures the slots.
 */
export async function signaturesPageHtml(d: {
  font: DocumentFont;
  number: string;
  title: string;
  /** Each line: the signer's place in the signing order, named on its label, and the slot it is drawn in (its position, unless given). */
  places: readonly { position: number; slot?: number; role: string; name: string | null }[];
}): Promise<string> {
  const s = SIGNATURES_PAGE;
  const rows = d.places
    .filter((p) => (p.slot ?? p.position) >= 1 && (p.slot ?? p.position) <= s.slots)
    .map((p) => {
      const top = s.firstSlotTop + ((p.slot ?? p.position) - 1) * s.slotHeight;
      return `<div class="slot" style="top:${top}pt"></div><div class="label" style="top:${top + 4}pt">${escape(
        w.signaturesPage.place(p.position, p.role, p.name),
      )}</div>`;
    })
    .join("");
  return shell(
    d.font,
    `${s.width}pt ${s.height}pt`,
    `.page{position:relative;width:${s.width}pt;height:${s.height}pt;}
h1{position:absolute;left:${s.margin}pt;top:${s.margin}pt;margin:0;font-size:18pt;}
.of{position:absolute;left:${s.margin}pt;top:${s.margin + 28}pt;font-size:11pt;color:#333;}
.slot{position:absolute;left:${s.margin}pt;width:${s.stampWidth}pt;height:${STAMP_RULE}pt;border-bottom:0.6pt dotted #999;box-sizing:border-box;}
.label{position:absolute;left:${s.margin + s.stampWidth + 16}pt;width:${s.width - 2 * s.margin - s.stampWidth - 16}pt;font-size:10pt;line-height:1.35;}`,
    `<div class="page"><h1>${escape(w.signaturesPage.heading)}</h1><div class="of">${escape(w.signaturesPage.of(d.number, d.title))}</div>${rows}</div>`,
  );
}

export type CertificateRow = {
  place: number;
  role: string;
  typedName: string;
  email: string | null;
  checkedBy: string;
  agreedWords: string;
  answer: string | null;
  ip: string | null;
  device: string | null;
  signedAt: string;
  imageUsed: boolean;
  sha256: string;
};

/**
 * The certificate of completion: one A4 page, appended last. A family's
 * signed copy (family.ts) says its own lines under the heading (`intro`: the
 * child, the school, who sent it to the family), a note where one account gave
 * two signatures (decision 17), and its own "how it works".
 */
export async function certificateHtml(d: {
  font: DocumentFont;
  number: string;
  title: string;
  schoolName: string;
  issuedOn: string;
  sentBy: string | null;
  sentAt: string | null;
  completedAt: Date;
  rows: readonly CertificateRow[];
  intro?: readonly string[];
  note?: string | null;
  howItWorks?: string;
}): Promise<string> {
  const c = w.certificate;
  const line = (label: string, value: string) => `<div class="line"><span class="k">${escape(label)}</span> ${escape(value)}</div>`;
  const rows = d.rows
    .map(
      (r) => `<section><h2>${escape(c.signature(r.place, r.role))}</h2>${line(c.typedName, r.typedName)}${line(c.account, r.email ?? c.unknown)}${line(
        c.checked,
        c.checkedBy[r.checkedBy] ?? r.checkedBy,
      )}${line(c.words, r.agreedWords)}${r.answer ? line(c.answer, c.answers[r.answer] ?? r.answer) : ""}${line(c.signedAt, signedAtInWords(r.signedAt))}${line(
        c.ip,
        r.ip ?? c.unknown,
      )}${line(c.device, r.device ?? c.unknown)}${line(c.image, r.imageUsed ? c.imageUsed : c.nameUsed)}<div class="line"><span class="k">${escape(
        c.fingerprint,
      )}</span> <span class="hash">${escape(r.sha256)}</span></div></section>`,
    )
    .join("");
  const sent = d.sentBy && d.sentAt ? `<p>${escape(c.sentBy(d.sentBy, signedAtInWords(d.sentAt)))}</p>` : "";
  const intro = d.intro ? d.intro.map((l) => `<p>${escape(l)}</p>`).join("") : `<p>${escape(c.issuedBy(d.schoolName, d.issuedOn))}</p>${sent}`;
  const note = d.note ? `<p class="how">${escape(d.note)}</p>` : "";
  return shell(
    d.font,
    "A4",
    `.page{box-sizing:border-box;padding:20mm;font-size:9.5pt;line-height:1.4;}
h1{font-size:18pt;margin:0 0 4pt;}
.doc{font-size:11pt;font-weight:700;}
p{margin:2pt 0;}
section{border-top:0.6pt solid #999;margin-top:8pt;padding-top:5pt;break-inside:avoid;}
h2{font-size:10.5pt;margin:0 0 2pt;}
.line{margin:1pt 0;}
.k{color:#444;}
.k::after{content:":";}
.hash{font-family:monospace;font-size:8pt;word-break:break-all;}
.how{margin-top:10pt;color:#333;font-size:8.5pt;}`,
    `<div class="page"><h1>${escape(c.heading)}</h1><div class="doc">${escape(c.document(d.number, d.title))}</div>${intro}<p>${escape(
      c.completed(signedAtInWords(d.completedAt)),
    )}</p>${rows}${note}<p class="how">${escape(d.howItWorks ?? c.howItWorks)}</p></div>`,
  );
}
