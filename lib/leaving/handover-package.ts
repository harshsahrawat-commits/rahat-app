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
  noteLabel: "Your note",
  noteHint: "A few lines: what is half-done, what to watch, whom to ask.",
  save: "Save",
  saved: "Saved.",
  notePlaceholder: "For example: Unit Test 2 answer sheets are in the staff room cupboard.",
  files: "Working files",
  filesAdmin: (count: number, name: string) => `${count} working ${count === 1 ? "file" : "files"} passed to ${name}. Only they open them.`,
  noFiles: "No working files were passed on.",
  /** For a colleague: the files may have gone to someone else, whom only the admin and that person see. */
  noFilesYou: "No working files were passed to you.",
  part: {
    classTeacher: (section: string) => `Class teacher of ${section}`,
    head: (department: string) => `Head of ${department}`,
    job: (job: string, department: string) => `${job}, ${department}`,
    unknown: "A part of the work",
  },
  before: {
    what: "Write your handover notes",
    detail: (noted: number, parts: number) => `${noted} of ${parts} ${parts === 1 ? "part has" : "parts have"} a note`,
    action: "Write notes",
  },
  home: {
    heading: "Handed over to you",
    what: (name: string) => `${name}'s handover for you`,
    detail: (parts: number, day: string) => `${parts} ${parts === 1 ? "part" : "parts"} · from ${day}`,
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
  return viewerIsLeaver && leftOn !== null && today <= leftOn;
}

/** The line in "Before your last day" that asks for her notes, while she has any part. */
export function notesLine(slug: string, staffId: string, rows: readonly { part: string; ref: string; note: string | null }[]) {
  const parts = new Map<string, boolean>();
  for (const r of rows) parts.set(`${r.part}:${r.ref}`, (parts.get(`${r.part}:${r.ref}`) ?? false) || r.note !== null);
  if (parts.size === 0) return null;
  const noted = [...parts.values()].filter(Boolean).length;
  return {
    key: "handover-notes",
    what: W.before.what,
    detail: W.before.detail(noted, parts.size),
    href: `/${slug}/handover/${staffId}`,
    action: W.before.action,
  };
}

/** One row of my_handovers(). */
export type MyHandover = { leaverId: string; leaverName: string | null; opensOn: string; parts: number };

/** The lines on a new holder's home page, for their first 14 days (the database decides which). */
export function handoverLines(slug: string, handovers: readonly MyHandover[]) {
  return handovers.map((h) => ({
    key: `handover:${h.leaverId}`,
    what: W.home.what(h.leaverName ?? ""),
    detail: W.home.detail(h.parts, dayWithWeekday(h.opensOn) ?? h.opensOn),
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
