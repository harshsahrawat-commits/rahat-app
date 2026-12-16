/**
 * The staff handover package's words and views (L16b of docs/leaving-plan.md,
 * Part 10; the ten checks Harsh approved on 3 December 2026). Mrs Gupta's
 * last day is Thursday 31 December 2026: each part of her work (a class, a
 * Class teacher post, a headship or a job) opens to whoever took it, with
 * the note she wrote for it in "Before your last day"; the admin sees every
 * part. Which parts a person sees is the database's answer
 * (handover_package(), migration 20261211230000): this file only words them.
 *
 * Three places use it: the line in "Before your last day" that asks her for
 * her notes, the package page, and the line on a new holder's home page for
 * their first 14 days (Harsh's option (a)).
 *
 * Pure: no Supabase, no React.
 */

import { dayWithWeekday } from "@/lib/school/dates";

/** "a, b and c". */
function andList(items: readonly string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export const HANDOVER_WORDS = {
  tabTitle: "Handover",
  heading: (name: string) => `${name}'s handover`,
  introAdmin: (name: string, day: string) =>
    `Each part of ${name}'s work, who took it from the day after ${day}, and the note ${name} left for it. Each part opens to whoever took it on the day they took it.`,
  introLeaver: (day: string) =>
    `Write a few lines for each part of your work: what is half-done, what to watch, whom to ask. Whoever takes each part reads your note from the day they take it. You can change your notes until the end of ${day}.`,
  introHolder: (name: string) => `What ${name} handed over to you, with the note ${name} left for each part.`,
  none: "There is nothing here for you.",
  takenBy: (name: string, day: string) => `Taken by ${name} from ${day}`,
  waiting: "Nobody has taken this yet. It waits with the admin.",
  noNote: "No note was left for this part.",
  /** Until the end of her last day she can still write one (#1385). */
  noNoteYet: "No note yet.",
  noteLabel: "Your note",
  noteHint: "A few lines: what is half-done, what to watch, whom to ask.",
  save: "Save",
  saved: "Saved.",
  notePlaceholder: "For example: Unit Test 2 answer sheets are in the staff room cupboard.",
  files: "Working files",
  /** Whom her working files are with now, for the admin, who never opens them: one colleague, or each of several (F-068). */
  filesAdmin: (holders: readonly { name: string; count: number }[]) =>
    holders.length === 1
      ? `${holders[0].count} working ${holders[0].count === 1 ? "file" : "files"} passed to ${holders[0].name}. Only they open them.`
      : `Working files passed on: ${andList(holders.map((h) => `${h.count} to ${h.name}`))}. Only they open them.`,
  noFiles: "No working files were passed on.",
  /** Until the end of her last day nothing has passed yet, and she may have none to pass (#1385). */
  filesLater: "Any working files pass on after the last day.",
  /** A holder with no name or email on file. */
  aColleague: "a colleague",
  /** For a colleague: the files may have gone to someone else, whom only the admin and that person see. */
  noFilesYou: "No working files were passed to you.",
  /** For the admin, after the last day and before Rahat's hourly clock has passed her files (file_sort_for() says none passed yet, #1391). */
  filesPassing: "Working files are still being passed on. Look again soon.",
  /** For a colleague with none on the day after her last day: the clock may not have reached her files yet (#1391). */
  noFilesYetYou: "No working files have reached you yet.",
  part: {
    classTeacher: (section: string) => `Class teacher of ${section}`,
    head: (department: string) => `Head of ${department}`,
    job: (job: string, department: string) => `${job}, ${department}`,
    unknown: "A part of the work",
  },
  before: {
    heading: "Handover notes",
    intro: (noted: number, parts: number) =>
      `A few lines for each part of your work, for whoever takes it. ${noted} of ${parts} ${parts === 1 ? "part has" : "parts have"} a note.`,
  },
  home: {
    heading: "Handed over to you",
    what: (name: string, parts: string) => `${name}'s handover for you: ${parts}`,
    detail: (day: string) => `From ${day}`,
    action: "Open",
  },
  adminLink: "Open handover",
  download: "Download PDF",
  preparing: "Making PDF…",
  printNote: "Note",
  printMade: (day: string) => `Made by Rahat on ${day}. It holds only the parts you can see.`,
  pdf: {
    signIn: "Sign in to download this handover.",
    gone: "There is nothing here for you to download.",
    tooMany: "That's a lot of downloads in a minute. Wait a moment and try again.",
    failed: "Couldn't make the PDF just now. Try again.",
  },
  errors: {
    notLeaving: "Notes can be written only up to the end of your last day.",
    notYours: "That is not a part of your work.",
    tooLong: "A note is at most 2,000 characters.",
    tryAgain: "The note could not be saved. Please try again.",
  },
} as const;

const W = HANDOVER_WORDS;

export type PartKind = "group" | "class_teacher" | "head" | "job";

/** One row of handover_package(): a part and one person who took it, or nobody. */
export type PackageRow = {
  part: PartKind;
  ref: string;
  deptId: string | null;
  holderId: string | null;
  holderName: string | null;
  opensOn: string | null;
  note: string | null;
};

/** What each part is called: a class's label, a Section's, a department's and a job's names. */
export type PartNames = {
  groups: ReadonlyMap<string, string>;
  sections: ReadonlyMap<string, string>;
  departments: ReadonlyMap<string, string>;
  jobs: ReadonlyMap<string, string>;
};

export type PartView = {
  key: string;
  part: PartKind;
  ref: string;
  /** The department a job belongs to (a headship's department is its ref). */
  deptId: string | null;
  title: string;
  /** "Taken by Rohit Verma from Friday, 1 January 2027", one line for each person, or the waiting line. */
  takers: string[];
  note: string | null;
};

export function partTitle(row: Pick<PackageRow, "part" | "ref" | "deptId">, names: PartNames): string {
  switch (row.part) {
    case "group":
      return names.groups.get(row.ref) ?? W.part.unknown;
    case "class_teacher": {
      const section = names.sections.get(row.ref);
      return section ? W.part.classTeacher(section) : W.part.unknown;
    }
    case "head": {
      const dept = names.departments.get(row.ref);
      return dept ? W.part.head(dept) : W.part.unknown;
    }
    case "job": {
      const job = names.jobs.get(row.ref);
      const dept = row.deptId ? names.departments.get(row.deptId) : undefined;
      return job && dept ? W.part.job(job, dept) : (job ?? W.part.unknown);
    }
  }
}

const ORDER: Record<PartKind, number> = { class_teacher: 0, group: 1, head: 2, job: 3 };

/**
 * The parts as the page lists them: one card for each part, with each person who took it (the database gives one
 * row for each), Class teacher posts first, then classes, headships and jobs, each by name.
 */
export function packageParts(rows: readonly PackageRow[], names: PartNames): PartView[] {
  const byKey = new Map<string, PartView>();
  for (const r of rows) {
    const key = `${r.part}:${r.ref}`;
    let view = byKey.get(key);
    if (!view) {
      view = { key, part: r.part, ref: r.ref, deptId: r.deptId, title: partTitle(r, names), takers: [], note: r.note };
      byKey.set(key, view);
    }
    if (r.holderId && r.opensOn) view.takers.push(W.takenBy(r.holderName ?? "", dayWithWeekday(r.opensOn) ?? r.opensOn));
  }
  for (const v of byKey.values()) if (v.takers.length === 0) v.takers.push(W.waiting);
  return [...byKey.values()].sort((a, b) => ORDER[a.part] - ORDER[b.part] || a.title.localeCompare(b.title, "en", { numeric: true }));
}

/** Whether she still writes her notes: from the day her last day is saved to the end of that day. */
export function writesNotes(viewerIsLeaver: boolean, leftOn: string | null, today: string): boolean {
  return viewerIsLeaver && stillWorking(leftOn, today);
}

/**
 * She is still at the school: today is her last day or before it (both India
 * dates). The database's own last day, tested against it on a real Postgres
 * through writesNotes() (supabase/rls.integration.test.ts, check 10): notes
 * are refused, and her files pass, from the day after.
 */
export function stillWorking(leftOn: string | null, today: string): boolean {
  return leftOn !== null && today <= leftOn;
}

/**
 * The words under a part: her note, or, with none, that none was left, or
 * while she is still working that there is none yet, because she can still
 * write one (#1385).
 */
export function noteLine(note: string | null, stillHere: boolean): string {
  return note ?? (stillHere ? W.noNoteYet : W.noNote);
}

/** A note box in "Before your last day": one for each part of her work (plan check 1, Harsh, 3 December 2026). */
export type NoteBox = { key: string; part: PartKind; ref: string; title: string; note: string | null };

/** Her note boxes, one per part, in the package's order (Class teacher posts first), each with the note she saved. */
export function noteBoxes(rows: readonly PackageRow[], names: PartNames): NoteBox[] {
  return packageParts(rows, names).map((p) => ({ key: p.key, part: p.part, ref: p.ref, title: p.title, note: p.note }));
}

/**
 * The parts a new holder took, in words: "Hindi, 6-A and 6-C" for two classes of one subject, else each title,
 * apart ("Class teacher of 6-B; Hindi, 6-B and 7-B"), as option (a) of question 1 words it (Harsh, 3 December 2026).
 */
export function partsInWords(titles: readonly string[]): string {
  const merged: { head: string | null; tails: string[] }[] = [];
  for (const t of titles) {
    const cut = t.lastIndexOf(", ");
    const head = cut > 0 ? t.slice(0, cut) : null;
    const tail = cut > 0 ? t.slice(cut + 2) : t;
    const same = head ? merged.find((m) => m.head === head) : undefined;
    if (same) same.tails.push(tail);
    else merged.push({ head, tails: [tail] });
  }
  const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
  const pieces = merged.map((m) => (m.head ? `${m.head}, ${and(m.tails)}` : m.tails[0]));
  return pieces.join("; ");
}

/**
 * The parts a home-page line names: those the person holds that have opened by today, as my_handovers() counts
 * them. handover_package() gives the admin every row of a leaver's package, so without this an admin who took one
 * of Mrs Joshi's Office jobs would see all her parts named on the home line.
 */
export function myOpenedParts(rows: readonly PackageRow[], staffId: string, today: string): PackageRow[] {
  return rows.filter((r) => r.holderId === staffId && r.opensOn !== null && r.opensOn <= today);
}

/** A member of staff's name, or their email when no name is saved (as my_handovers() names a leaver). */
export function staffName(s: { full_name: string | null; email: string | null } | null): string | null {
  return s ? s.full_name?.trim() || s.email || null : null;
}

/** One row of my_handovers(). */
export type MyHandover = { leaverId: string; leaverName: string | null; opensOn: string; partTitles: readonly string[] };

/** The lines on a new holder's home page, for their first 14 days (the database decides which). */
export function handoverLines(slug: string, handovers: readonly MyHandover[]) {
  return handovers.map((h) => ({
    key: `handover:${h.leaverId}`,
    what: W.home.what(h.leaverName ?? "", partsInWords(h.partTitles)),
    detail: W.home.detail(dayWithWeekday(h.opensOn) ?? h.opensOn),
    href: `/${slug}/handover/${h.leaverId}`,
    action: W.home.action,
  }));
}

/** The database's refusal of a note, in words. */
export function noteRefusal(hint: string | null | undefined): string {
  if (hint === "handover_not_leaving") return W.errors.notLeaving;
  if (hint === "handover_not_her_part") return W.errors.notYours;
  if (hint === "handover_note_too_long") return W.errors.tooLong;
  return W.errors.tryAgain;
}

/** One row of handover_files(): a file of hers that passed, and whoever holds it now. */
export type PassedFile = { document_id: string; passed_to: string | null };

/**
 * Whom her passed files are with now, each but the person looking, with how
 * many, most first: Rahat sends each file with its part (F-068), so there can
 * be several. The admin reads these counts and names, never the files.
 */
export function filesWith(
  passed: readonly PassedFile[],
  viewerUserId: string,
  names: ReadonlyMap<string, string>,
): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const f of passed) if (f.passed_to && f.passed_to !== viewerUserId) counts.set(f.passed_to, (counts.get(f.passed_to) ?? 0) + 1);
  return [...counts]
    .map(([user, count]) => ({ name: names.get(user) ?? W.aColleague, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "en"));
}

/**
 * The line in a colleague's or the admin's "Working files", beside or in
 * place of the files passed to them: for the admin, whom her passed files are
 * with now, also under the files the admin holds for a part nobody took; for
 * anyone else with none, that none were passed to them. (She reads where each
 * of hers goes instead, lib/leaving/working-files.ts.)
 */
export function handoverFilesLine(o: {
  admin: boolean;
  /** How many files passed to the person are listed. */
  listed: number;
  /** Whom her passed files are with, each but the person looking (filesWith()). */
  filesWith: readonly { name: string; count: number }[];
  /** She is still working (stillWorking()): her files pass on only after her last day (#1385). */
  stillHere: boolean;
  /**
   * For the admin: the database lists her files and none has passed yet
   * (filesStillPassing() of file_sort_for()), as between midnight after her
   * last day and Rahat's hourly clock reaching her (#1391).
   */
  passing?: boolean;
  /** Today is the day after her last day (dayAfterLastDay()), when a colleague's files may still be on their way (#1391). */
  dayAfter?: boolean;
}): string | null {
  if (o.stillHere && o.listed === 0 && o.filesWith.length === 0) return W.filesLater;
  if (o.admin) {
    if (o.filesWith.length > 0) return W.filesAdmin(o.filesWith);
    if (o.passing) return W.filesPassing;
    return o.listed === 0 ? W.noFiles : null;
  }
  // A colleague cannot read whether her files have passed (file_sort_for() tells only the admin), so on the
  // first day after her last day the line says only what is sure: none has reached them yet.
  return o.listed === 0 ? (o.dayAfter ? W.noFilesYetYou : W.noFilesYou) : null;
}

/** Whether today is the day after her last day (both dates as YYYY-MM-DD in India, #1391). */
export function dayAfterLastDay(leftOn: string | null, today: string): boolean {
  if (!leftOn) return false;
  const next = new Date(`${leftOn}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10) === today;
}

/**
 * Whether her working files are still waiting to pass, from file_sort_for()'s
 * rows: it lists her files with passed false until Rahat's clock has passed
 * them, then each with passed true; no rows, nothing to pass (#1391).
 */
export function filesStillPassing(rows: readonly { passed: boolean }[]): boolean {
  return rows.length > 0 && !rows.some((r) => r.passed);
}
