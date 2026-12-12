/**
 * The bank of made-up working files that Rahat's file sorting is measured on
 * (./file-sort.ts; docs/leaving-plan.md, Part 11), with the answer key
 * written beside each file before any run: the two test rounds the owner
 * judged on 12 December 2026 before approving the build. Round 1 holds 40
 * short files of Mrs Gupta (Hindi in 6-A to 7-B, Class teacher of 6-B) and
 * Mrs Nair (head of Finance, Payslips): clear ones, mixed ones with a hidden
 * passage for another part, personal ones, and four hard ones, among them a
 * scanned marks page. Round 2 holds 20 longer, messier files of three
 * leavers, as text pulled out of Word, PDF and a spreadsheet would read, with
 * 25 hidden passages, near-miss lines that need nobody, and personal traps.
 *
 * Read by `npm run files:sort` (./file-sort.live.test.ts), and checked by
 * ./file-sort-bank.test.ts so a key never names a part or words its file does
 * not have.
 */

import sharp from "sharp";
import round1 from "./file-sort-bank/round-1.json";
import round2 from "./file-sort-bank/round-2.json";
import type { FileSort, SortInput, SortPart } from "./file-sort";

/** A passage the key expects, found when any of its phrases is in what Rahat sent. */
export type ExpectedPiece = { part: string; must_contain: string | string[] };

export type BankFile = { id: string; leaver: string; title: string; kind: "text" | "picture"; text?: string; scan_lines?: string[] };

export type BankKey = {
  id: string;
  group: string;
  /** The part the file belongs to, as the key's writer judged it. */
  main: string;
  /** Every answer that counts as right, "not_sure" among them where it may. */
  accept: string[];
  pieces: ExpectedPiece[];
  /** Where the passages expected depend on the part chosen (two Sections in one table). */
  pieces_if_main?: Record<string, ExpectedPiece[]>;
  note: string;
};

export type Bank = { about: string; leavers: Record<string, { name: string; parts: string[] }>; files: BankFile[]; key: BankKey[] };

export const BANKS: Record<1 | 2, Bank> = { 1: round1 as Bank, 2: round2 as Bank };

/** A leaver's parts as the sorting takes them; in the bank a part's key is its label. */
export function bankParts(bank: Bank, leaver: string): SortPart[] {
  return bank.leavers[leaver]!.parts.map((label) => ({ key: label, label }));
}

/** A bank file as Rahat hands it over: its words, or a scanned page drawn slightly tilted and blurred. */
export async function bankInput(file: BankFile): Promise<SortInput> {
  if (file.kind === "text") return { kind: "text", title: file.title, text: file.text ?? "" };
  const lt = "<";
  const lines = (file.scan_lines ?? []).map((l, i) => `${lt}text x="110" y="${150 + i * 72}" xml:space="preserve">${l}${lt}/text>`).join("");
  const svg = `${lt}svg xmlns="http://www.w3.org/2000/svg" width="1100" height="1400">${lt}rect width="100%" height="100%" fill="#ececec"/>${lt}g transform="rotate(-1.6 550 700)" font-family="monospace" font-size="34" fill="#282828">${lines}${lt}/g>${lt}/svg>`;
  const data = await sharp(Buffer.from(svg)).blur(0.8).jpeg({ quality: 70 }).toBuffer();
  return { kind: "picture", title: file.title, data };
}

const fold = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Whether a passage is the one the key expects. */
export function matches(passage: string, e: ExpectedPiece): boolean {
  return ([] as string[]).concat(e.must_contain).some((m) => fold(passage).includes(fold(m)));
}

export type Score = {
  mainRight: boolean;
  unsure: boolean;
  hiddenFound: number;
  hiddenTotal: number;
  /** Each file or passage that would reach a colleague whose part it is not. */
  wrongPerson: string[];
};

/** Rahat's sort of one file against the key. */
export function scoreSort(key: BankKey, sorted: FileSort): Score {
  const main = sorted.partKey ?? "not_sure";
  const wrongPerson: string[] = [];
  if (sorted.partKey !== null && !key.accept.includes(main)) wrongPerson.push(`whole file to ${main}`);
  const expected = key.pieces_if_main?.[main] ?? key.pieces;
  let hiddenFound = 0;
  for (const e of expected) if (sorted.pieces.some((p) => p.partKey === e.part && matches(p.passage, e))) hiddenFound += 1;
  for (const p of sorted.pieces) {
    if (!expected.some((e) => e.part === p.partKey && matches(p.passage, e))) wrongPerson.push(`passage to ${p.partKey}: "${p.passage.slice(0, 80)}"`);
  }
  return { mainRight: key.accept.includes(main), unsure: sorted.partKey === null, hiddenFound, hiddenTotal: key.pieces.length, wrongPerson };
}
