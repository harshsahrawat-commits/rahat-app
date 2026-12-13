/**
 * The words and lines of a leaver's "Working files" (F-068; L17c of
 * docs/leaving-plan.md, Part 11; the checks Harsh approved on 12 December
 * 2026). Rahat sorts each of Mrs Gupta's working files to the part of her
 * work it belongs to, with a one-line reason and any passage another part's
 * holder must have (lib/leaving/file-sort.ts). The admin reads where each
 * file goes on her page in School set-up and can change a file's part or
 * drop a passage up to the end of her last day; she reads the same lines on
 * her home page, in "Before your last day", but changes nothing (Harsh: no
 * sorting by the leaver).
 *
 * Where each file goes, the order (not sure first, then files Rahat has still
 * to read) and whether Change and Drop work are the database's answers
 * (file_sort_for(), file_parts_for(), migration 20261213110000): this file
 * only words them, and never works any of them out again.
 *
 * Pure: no Supabase, no React.
 */

import { isUuid } from "@/lib/school/sessions";

export const WORKING_FILES_WORDS = {
  heading: "Working files",
  introAdmin:
    "Rahat sorts each of their working files to the part of their work it belongs to, and finds any passage that another part's holder must have. Up to the end of their last day you can change a file's part or drop a passage. If you do nothing, Rahat's sort stands.",
  introAfter: "Who has each of their working files now.",
  introLeaver:
    "Where each of your working files goes the day after your last day. Rahat sorts each one to the part of your work it belongs to; only the admin can change where one goes.",
  none: "There are no working files to sort.",
  rahat: (to: string) => `Rahat: ${to}`,
  admin: (to: string) => `Admin: ${to}`,
  notSure: (to: string) => `Not sure: goes to ${to}`,
  adminAsBefore: (to: string) => `Admin: no part, so it goes to ${to}`,
  waiting: (to: string) => `Rahat has not read it yet. Until it does, it goes to ${to}.`,
  partWith: (label: string, holder: string) => `${label} (${holder})`,
  withNow: (holder: string, label: string | null) => (label ? `With ${holder} (${label})` : `With ${holder}`),
  nobodyYet: "the admin, until someone takes it",
  theAdmin: "the admin",
  aPartGone: "a part no longer theirs",
  /** A file sorted to a part she no longer holds goes as before (documents_pass_on_leavers_on()). */
  partGone: (to: string) => `a part no longer theirs, so it goes to ${to}`,
  notSureTag: "Not sure",
  passageTo: (to: string) => `A passage for ${to}`,
  dropped: "Dropped: this passage goes to nobody.",
  /** A passage for a part she no longer holds becomes nobody's document (documents_pass_on_leavers_on()). */
  passageGone: "A passage for a part no longer theirs, so it goes to nobody.",
  /** Why Rahat is not sure, when its answer carries no reason of its own. */
  unsure: {
    model: "Rahat could not tell which part of the work it belongs to.",
    check: "Rahat's answer did not match the parts of the work, so it was not used.",
    refused: "Rahat would not sort this file.",
    failed: "Rahat could not read it in time.",
    no_key: "Rahat's sorting is not switched on yet.",
    no_parts: "There are no parts of the work to sort it to.",
    too_large: "It is too long for Rahat to read in one go.",
    unreadable: "Rahat cannot read this kind of file, or it is empty.",
  },
  change: "Change",
  drop: "Drop",
  undo: "Undo",
  save: "Save",
  cancel: "Cancel",
  partLabel: "Part",
  noPart: "No part",
  noPartHint: "With no part, the file goes as before: to the colleague chosen above, else the next Class teacher of their Section, else the admin.",
  changed: (title: string) => `"${title}" now goes where you chose.`,
  droppedDone: "Dropped. That passage goes to nobody.",
  undone: "That passage goes again.",
  notAdmin: "Only the school's admin changes where a leaver's working files go.",
  notLeaving: "This can no longer be changed: their last day has ended, or the file is no longer theirs.",
  notHerPart: "That is no longer a part of their work. Reload the page and choose again.",
  tryAgain: "Rahat couldn't save that just now. Try again in a moment.",
  /** On a passage's own document, for whoever holds it. */
  rahatTag: "Rahat",
  /** A leaver with no name or email on file, as the pass-on titles her passages (documents_pass_on_leavers_on()). */
  aColleague: "A colleague",
  excerptFrom: (leaver: string, file: string, label: string) =>
    label ? `From ${leaver}'s '${file}', for ${label}.` : `From ${leaver}'s '${file}'.`,
} as const;

const W = WORKING_FILES_WORDS;

/** One row of file_sort_for(), as the generated types give it. */
export type FileSortRow = {
  document_id: string;
  title: string;
  kind: string;
  part: string | null;
  ref: string | null;
  label: string | null;
  holder_id: string | null;
  holder_name: string | null;
  reason: string;
  by: string | null;
  unsure: string | null;
  sorted_at: string | null;
  pieces: unknown;
  can_change: boolean;
  /** Her files have passed (the database's answer, file_sort_on()'s v_passed). */
  passed: boolean;
};

/** One row of file_parts_for(). */
export type FilePartRow = { part: string; ref: string; label: string; holder_name: string | null };

export type FilePart = { part: string; ref: string };

export type FilePiece = {
  id: string;
  /** "Class teacher of 6-B (Ms Kapoor)". */
  to: string;
  passage: string;
  why: string;
  dropped: boolean;
  /** Its part is no longer hers, so it goes to nobody and Drop has nothing to stop. */
  gone: boolean;
};

export type WorkingFile = {
  id: string;
  title: string;
  /** unsure: Rahat could not tell; waiting: not read yet; sorted: Rahat's part; changed: the admin's. */
  state: "unsure" | "waiting" | "sorted" | "changed";
  /** "Rahat: Hindi, 6-A (Mr Verma)". */
  where: string;
  /** Rahat's one-line reason, or why it is not sure; none for the admin's change. */
  why: string | null;
  /** The part it goes with now, for Change to start from. */
  part: FilePart | null;
  pieces: FilePiece[];
  canChange: boolean;
  canDrop: boolean;
};

export type PartChoice = { value: string; label: string };

/** A leaver's "Working files" as a page shows them. */
export type WorkingFilesView = {
  files: WorkingFile[];
  /** The parts Change offers (file_parts_for()); none once Change no longer works. */
  parts: PartChoice[];
  /** Her files have passed: each line says who has it now. */
  passed: boolean;
};

/** A part as the value of an option in Change's list; "" is no part. */
export function partValue(part: FilePart | null): string {
  return part ? `${part.part}:${part.ref}` : "";
}

/** The option's value back as a part, or null for no part (or a value that is not one). */
export function valuePart(value: string): FilePart | null {
  const at = value.indexOf(":");
  if (at < 0) return null;
  const part = value.slice(0, at);
  const ref = value.slice(at + 1);
  return /^[a-z_]+$/.test(part) && isUuid(ref) ? { part, ref } : null;
}

/**
 * What Change's box starts on: the file's present part when Change still
 * offers it, else "No part", so the box never shows one choice and saves
 * another (a part she no longer holds is not in file_parts_for()).
 */
export function startingChoice(part: FilePart | null, parts: readonly PartChoice[]): string {
  const value = partValue(part);
  return parts.some((p) => p.value === value) ? value : "";
}

/** The parts Change offers, each with whoever takes it, as file_parts_for() lists them. */
export function partChoices(rows: readonly FilePartRow[]): PartChoice[] {
  return rows.map((r) => ({ value: partValue(r), label: W.partWith(r.label, r.holder_name ?? W.nobodyYet) }));
}

const text = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** The passages of a row, as many as can be read; anything else is no passage. */
function piecesOf(raw: unknown, passed: boolean): FilePiece[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((p): FilePiece[] => {
    if (!p || typeof p !== "object") return [];
    const o = p as Record<string, unknown>;
    const id = text(o.id);
    const passage = text(o.passage);
    if (!id || passage === null) return [];
    const label = text(o.label);
    return [
      {
        id,
        to: label ? W.partWith(label, text(o.holder_name) ?? W.nobodyYet) : W.aPartGone,
        passage,
        why: text(o.reason) ?? "",
        dropped: o.dropped === true,
        // Before her files pass, a part no longer hers gets nothing; once they
        // have, every passage listed went or was dropped.
        gone: !label && !passed,
      },
    ];
  });
}

/** Whether her files have passed, as file_sort_for() says on each row; no files, not passed. */
export function filesPassed(rows: readonly FileSortRow[]): boolean {
  return rows.some((r) => r.passed);
}

/**
 * Each file of file_sort_for(), in the database's order, as the page says it.
 * Once her files have passed (passed), each is with its present holder.
 */
export function workingFiles(rows: readonly FileSortRow[], opts: { passed?: boolean } = {}): WorkingFile[] {
  return rows.map((r) => {
    const holder = r.holder_name?.trim() || null;
    const part = r.part && r.ref ? { part: r.part, ref: r.ref } : null;
    // A part that is no longer hers (no label) sends the file as before, to
    // the holder the database names; a part nobody has taken yet keeps it
    // with the admin.
    const to = part ? (r.label ? W.partWith(r.label, holder ?? W.nobodyYet) : W.partGone(holder ?? W.theAdmin)) : (holder ?? W.theAdmin);
    const reason = r.reason.trim() || null;
    // Not sure only when Rahat said so (unsure). Rahat's sort with no part
    // and no unsure is one of older words that the file went without, after
    // she changed it and before Rahat read it again: as if not yet read.
    const state: WorkingFile["state"] =
      r.by === "admin" ? "changed" : r.by === "rahat" && part ? "sorted" : r.by === "rahat" && r.unsure !== null ? "unsure" : "waiting";
    const where = opts.passed
      ? W.withNow(holder ?? W.theAdmin, part ? r.label : null)
      : state === "waiting"
        ? W.waiting(to)
        : state === "changed"
          ? part
            ? W.admin(to)
            : W.adminAsBefore(to)
          : state === "sorted"
            ? W.rahat(to)
            : W.notSure(to);
    const why = state === "changed" || state === "waiting" ? null : (reason ?? (state === "unsure" ? unsureWhy(r.unsure) : null));
    const change = r.can_change && !opts.passed;
    return {
      id: r.document_id,
      title: r.title,
      state,
      where,
      why,
      part,
      pieces: piecesOf(r.pieces, opts.passed === true),
      canChange: change,
      canDrop: change,
    };
  });
}

/**
 * Her own list, on her home page in "Before your last day" (check 8): the same files, with neither
 * Change nor Drop, whatever the database's can_change says, because sorting
 * is never the leaver's (Harsh, 12 December 2026), even when she is an admin
 * herself (#1371).
 */
export function leaverView(files: readonly WorkingFile[]): WorkingFilesView {
  return { files: files.map((f) => ({ ...f, canChange: false, canDrop: false })), parts: [], passed: false };
}

function unsureWhy(unsure: string | null): string {
  return unsure && Object.hasOwn(W.unsure, unsure) ? W.unsure[unsure as keyof typeof W.unsure] : W.unsure.model;
}

/**
 * One row of file_excerpt_from(): the passage's leaver, her file, the part it
 * went to and Rahat's reason. The generated types call leaver_name a string,
 * but a leaver with no name and no email on file comes back as null.
 */
export type ExcerptRow = { leaver_name: string | null; file_title: string; label: string; reason: string };

/**
 * The "Rahat" line on a document Rahat made from a passage of a leaver's
 * file (check 3): where it came from and why. Null for any other document.
 */
export function excerptLine(row: ExcerptRow | null): { line: string; reason: string | null } | null {
  if (!row) return null;
  // file_excerpt_from() gives her name, else her email, else nothing: the
  // document's own title then says "From A colleague's ...", and so does this.
  const leaver = (row.leaver_name ?? "").trim() || W.aColleague;
  return { line: W.excerptFrom(leaver, row.file_title, row.label.trim()), reason: row.reason.trim() || null };
}
