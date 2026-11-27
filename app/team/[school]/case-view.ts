/**
 * What a school's case file shows the Rahat team (docs/adapting-plan.md,
 * section 5.1; pull request A2): its words, and the people, notes and
 * documents worked out from the case's rows. Pure, so it is tested without
 * rendering the page (vitest here cannot load a .tsx file).
 *
 * The case file is the Rahat team's alone (the owner's decisions 8 and 18):
 * these words are never shown to anyone at a school.
 */

import { dayInIndia, type TeamSchoolRow } from "../team-view";

export const CASE_COPY = {
  back: "Schools",
  kicker: "Case file",
  lead: "Everything Rahat learns about this school while it is being set up: who you chose to ask, what was said on your visits, and what the school handed over. Only the Rahat team reads it; nobody at the school does.",
  openSince: (day: string) => `open since ${day}`,
  noSchool: "No school on Rahat has that address.",
  notOpen: {
    lead: "No case file is open for this school yet.",
    explain: "Opening one makes the private place where the people you chose, your notes and the school's documents are kept. Nothing at the school changes, and nobody there is told.",
    open: "Open the case file",
    opening: "Opening…",
  },
  people: {
    title: "People chosen",
    lead: "The people you and the school's heads agreed Rahat may ask how the school works. Never a parent.",
    empty: "Nobody is named yet.",
    tableLabel: "The people chosen",
    columns: { name: "Name", role: "Role", email: "Email address", actions: "Change" },
    head: "One of the heads",
    noEmail: "Asked in person only",
    stopped: (day: string) => `Said stop on ${day}: no more emailed questions`,
    addTitle: "Add a person",
    fields: {
      name: "Full name",
      role: "Role",
      roleHint: "As you would say it: Class teacher, PGT (Maths), Accountant.",
      plural: "Role, for several of them",
      pluralHint: "Only when adding an s would not do: PGTs (Maths).",
      email: "Email address",
      emailHint: "Where Rahat may write to them. Leave empty for someone you ask in person only.",
      head: "One of the school's heads",
      optional: "Optional",
    },
    add: "Add",
    adding: "Adding…",
    added: "Added.",
    edit: "Change",
    editAria: (name: string) => `Change ${name}'s details`,
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    stop: "They said stop",
    stopAria: (name: string) => `Record that ${name} said stop`,
    unstop: "May be asked again",
    unstopAria: (name: string) => `${name} may be asked again`,
    remove: "Take off the list",
    removeAria: (name: string) => `Take ${name} off the list`,
    removeQuestion: (name: string) => `Take ${name} off the list? What they already said stays in the case file, and you can put them back.`,
    removeConfirm: "Take off the list",
    removing: "Taking off…",
    removedTitle: "Taken off the list",
    putBack: "Put back",
    putBackAria: (name: string) => `Put ${name} back on the list`,
    errors: {
      name: "Type the person's name.",
      nameLong: "That name is too long: keep it to 200 characters.",
      role: "Type their role, as you would say it.",
      roleLong: "That role is too long: keep it to 80 characters.",
      pluralLong: "That is too long: keep it to 80 characters.",
      email: "That doesn't look like an email address.",
      emailTaken: "Someone on this list already has that email address.",
      gone: "That person is no longer in this case file. Reload the page.",
    },
  },
  sources: {
    title: "Notes and documents",
    lead: "What was said on your visits and what the school handed over, each kept whole with its day and who it came from.",
    empty: "Nothing is in the case file yet. Add a note or a document above.",
    listLabel: "Notes and documents, newest first",
    kinds: { owner_note: "Note", document: "Document", photo: "Photo", email_answer: "Emailed answer" } as Record<string, string>,
    /** A note with no heading is known by its day. */
    untitledNote: (day: string) => `Note of ${day}`,
    untitled: "Untitled",
    from: {
      owner: "Your own observation",
      inPerson: (name: string) => `${name} told you`,
      inPersonUnnamed: "Someone at the school told you",
      handedOver: "Handed over",
      handedOverBy: (name: string) => `Handed over by ${name}`,
      emailed: "Came by email",
      emailedBy: (name: string) => `Emailed by ${name}`,
    },
    /** Someone taken off the list, or whose row could not be found. */
    someone: "someone taken off the list",
    open: "Open",
    openAria: (name: string) => `Open ${name}`,
    part: (n: number) => `Page ${n}`,
    rename: "Rename",
    renameAria: (title: string) => `Rename ${title}`,
    renameLabel: "Title",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    remove: "Remove",
    removeAria: (title: string) => `Remove ${title}`,
    removeQuestion: "Remove this from the case file? It is kept and marked removed, and any question it had answered is open again.",
    removeWhy: "Why",
    optional: "Optional",
    removeConfirm: "Remove",
    removing: "Removing…",
    removedTitle: "Removed",
    removedOn: (day: string) => `Removed on ${day}`,
    removedWhy: (why: string) => `Why: ${why}`,
    putBack: "Put back",
    putBackAria: (title: string) => `Put ${title} back`,
    cut: (shown: number, all: number) => `The newest ${shown} of ${all} are shown.`,
    errors: {
      title: "Type a title of up to 300 characters.",
      whyLong: "Keep the reason to 500 characters.",
      gone: "That is no longer in this case file. Reload the page.",
    },
  },
  note: {
    title: "Add a note",
    lead: "What you learned on a visit or a call, typed as you would tell it.",
    words: "What you learned",
    wordsHint: "A note's words stay as you save them. If you save one by mistake, remove it and write it again.",
    heading: "Heading",
    from: "Who told you",
    fromOwner: "My own observation",
    fromSomeone: "Someone else at the school",
    // In the box when the person chosen was taken off the list while the form was open.
    fromAgain: "Choose who told you",
    day: "On",
    optional: "Optional",
    save: "Save the note",
    saving: "Saving…",
    saved: "Saved.",
    errors: {
      words: "Type what you learned.",
      wordsLong: "That is too long for one note: keep it to 100,000 characters, or save it as two.",
      headingLong: "Keep the heading to 300 characters.",
      from: "Choose who told you.",
      day: "Choose the day: today or earlier, within the last five years.",
      person: "That person is no longer on the list. Choose again.",
    },
  },
  upload: {
    title: "Add documents and photos",
    lead: "What the school handed over: a staff list, the timetable sheet, the handbook, a photo of a notice board. Each file is kept as it is.",
    files: "Files",
    filesHint: "PDF, pictures, Word, Excel, PowerPoint, text and CSV. Up to 10 at a time, 25 MB each.",
    from: "Who gave them",
    fromNobody: "Nobody in particular",
    fromAgain: "Choose who gave them",
    day: "Received on",
    send: "Upload",
    sending: (done: number, all: number) => `Uploading ${done} of ${all}…`,
    keeping: "Keeping them in the case file…",
    added: (n: number) => (n === 1 ? "1 file added." : `${n} files added.`),
    addedTogether: (n: number) => `${n} photos added as one document.`,
    together: "These photos are the pages of one document",
    togetherHint: "Kept as one document, its pages in the order of the files' names, as a phone names photos in the order they were taken.",
    notAdded: (name: string, why: string) => `${name}: ${why}`,
    errors: {
      none: "Choose at least one file.",
      too_many: "Choose up to 10 files at a time.",
      type: "One of those is not a kind Rahat takes: PDF, pictures, Word, Excel, PowerPoint, text or CSV.",
      size: "One of those is over 25 MB.",
      empty: "One of those files is empty.",
      day: "Choose the day: today or earlier, within the last five years.",
      person: "That person is no longer on the list. Choose again.",
      start: "Couldn't start the upload. Try again.",
      send: "It couldn't be sent. Check your connection and try again.",
      arrived: "It didn't arrive. Try again.",
      notThatKind: "It isn't the kind of file its name says.",
      keep: "It couldn't be kept in the case file. Try again.",
      together: "Choose two or more photos, and nothing else, to keep them as the pages of one document.",
      pageNotKept: "Not kept, because another page of this document could not be. Upload the pages again.",
      noAnswer: "Rahat didn't answer, so some of these may not be kept. Check the list below, then upload any that are missing.",
    },
  },
  refusals: {
    signIn: "Sign in again to carry on.",
    /** For anyone not on the team: the same words the page gives them. */
    notFound: "This page doesn't exist.",
    noCase: "Open this school's case file first.",
    tryAgain: "Rahat couldn't save that. Try again.",
    unavailable: "Files can't be reached just now. Try again.",
  },
  file: {
    gone: "That file is not in this case file.",
    failed: "The file couldn't be opened. Try again.",
    tooMany: "That's a lot of files at once. Wait a moment, then carry on.",
  },
} as const;

/** How many notes and documents the page shows, newest first. */
export const SOURCES_SHOWN = 500;

/** The school a case page is for, from what team_schools() answers; null when the address names none. */
export function caseSchool(rows: readonly TeamSchoolRow[], slug: string): { id: string; slug: string; name: string; caseId: string | null; openedAt: string | null } | null {
  const row = rows.find((r) => r.slug === slug.toLowerCase());
  if (!row) return null;
  // A case always carries the moment it was opened: both or neither.
  const open = row.case_id !== null && row.case_opened_at !== null;
  return { id: row.school_id, slug: row.slug, name: row.name, caseId: open ? row.case_id : null, openedAt: open ? row.case_opened_at : null };
}

// ─── the people chosen ───────────────────────────────────────────────────────

/** One chosen person, as case_people is read. */
export type PersonRead = {
  id: string;
  full_name: string;
  role: string;
  role_plural: string | null;
  email: string | null;
  is_head: boolean;
  stopped_at: string | null;
  removed_at: string | null;
};

export type PersonView = {
  id: string;
  name: string;
  role: string;
  rolePlural: string;
  email: string;
  isHead: boolean;
  stopped: boolean;
  /** "Said stop on 12 Nov 2026: no more emailed questions", or null. */
  stoppedWords: string | null;
};

const byName = (a: PersonRead, b: PersonRead) => a.full_name.localeCompare(b.full_name, "en-IN", { sensitivity: "base" }) || a.id.localeCompare(b.id);

function personView(p: PersonRead): PersonView {
  return {
    id: p.id,
    name: p.full_name,
    role: p.role,
    rolePlural: p.role_plural ?? "",
    email: p.email ?? "",
    isHead: p.is_head,
    stopped: p.stopped_at !== null,
    stoppedWords: p.stopped_at !== null ? CASE_COPY.people.stopped(dayInIndia(p.stopped_at)) : null,
  };
}

/** The people on the list, the heads first and then by name, and those taken off it. */
export function peopleView(rows: readonly PersonRead[]): { chosen: PersonView[]; removed: PersonView[] } {
  const chosen = rows
    .filter((p) => p.removed_at === null)
    .sort((a, b) => Number(b.is_head) - Number(a.is_head) || byName(a, b))
    .map(personView);
  const removed = rows.filter((p) => p.removed_at !== null).sort(byName).map(personView);
  return { chosen, removed };
}

// ─── notes and documents ─────────────────────────────────────────────────────

/** One source, as case_sources is read. */
export type SourceRead = {
  id: string;
  kind: string;
  via: string;
  person_id: string | null;
  title: string | null;
  body: string | null;
  received_at: string;
  added_at: string;
  removed_at: string | null;
  removed_why: string | null;
};

/** One file of a case, as case_files is read: a source's page, or a proposal's picture. */
export type FileRead = {
  file_id: string;
  source_id: string | null;
  part_no: number | null;
  original_name: string;
  size_bytes: number;
};

export type SourceFileView = { id: string; name: string; size: string; href: string };

export type SourceView = {
  id: string;
  /** "Note", "Document", "Photo", "Emailed answer". */
  kind: string;
  title: string;
  /** The title as it is saved, for the rename box: empty when the source has none. */
  savedTitle: string;
  /** "Mrs Kapoor told you", "Handed over by Mr Verma", "Your own observation". */
  from: string;
  day: string;
  /** A note's or an answer's words; null for a document or a photo. */
  body: string | null;
  files: SourceFileView[];
  /** "Removed on 12 Nov 2026", and why when one was given; null while it is in the case. */
  removedWords: string | null;
  removedWhy: string | null;
};

/** A file's size in words a person reads: "340 KB", "2.4 MB". */
export function sizeWords(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The address a case's file opens at (app/api/team/files/[fileId]/route.ts). */
export function caseFileHref(caseId: string, fileId: string): string {
  return `/api/team/files/${fileId}?case=${caseId}`;
}

function fromWords(s: SourceRead, names: ReadonlyMap<string, string>): string {
  const w = CASE_COPY.sources.from;
  const name = s.person_id === null ? null : (names.get(s.person_id) ?? CASE_COPY.sources.someone);
  if (s.kind === "owner_note") {
    if (s.via === "owner") return w.owner;
    return name === null ? w.inPersonUnnamed : w.inPerson(name);
  }
  if (s.via === "email") return name === null ? w.emailed : w.emailedBy(name);
  return name === null ? w.handedOver : w.handedOverBy(name);
}

function sourceView(s: SourceRead, pages: readonly FileRead[], caseId: string, names: ReadonlyMap<string, string>): SourceView {
  const w = CASE_COPY.sources;
  const day = dayInIndia(s.received_at);
  const files = [...pages]
    .sort((a, b) => (a.part_no ?? 0) - (b.part_no ?? 0))
    .map((f) => ({ id: f.file_id, name: f.original_name, size: sizeWords(f.size_bytes), href: caseFileHref(caseId, f.file_id) }));
  const savedTitle = s.title ?? "";
  return {
    id: s.id,
    kind: w.kinds[s.kind] ?? s.kind,
    title: savedTitle || (s.kind === "owner_note" ? w.untitledNote(day) : (files[0]?.name ?? w.untitled)),
    savedTitle,
    from: fromWords(s, names),
    day,
    body: s.body,
    files,
    removedWords: s.removed_at !== null ? w.removedOn(dayInIndia(s.removed_at)) : null,
    removedWhy: s.removed_at !== null && s.removed_why ? w.removedWhy(s.removed_why) : null,
  };
}

/** Newest first by the day a source was said or received, then by when it was added. */
function newestFirst(a: SourceRead, b: SourceRead): number {
  return Date.parse(b.received_at) - Date.parse(a.received_at) || Date.parse(b.added_at) - Date.parse(a.added_at) || a.id.localeCompare(b.id);
}

/**
 * The case's notes and documents, newest first by the day they were said or
 * received, the newest `shown` of them: those in the case apart from those
 * marked removed, each with its files in page order and who it came from,
 * named from the people of the case, taken off the list or not. `all` is how
 * many the case holds, for the line that says the list was cut.
 */
export function sourcesView(
  rows: readonly SourceRead[],
  files: readonly FileRead[],
  people: readonly Pick<PersonRead, "id" | "full_name">[],
  caseId: string,
  shown: number = SOURCES_SHOWN,
): { kept: SourceView[]; removed: SourceView[]; shown: number; all: number } {
  const names = new Map(people.map((p) => [p.id, p.full_name]));
  const pages = new Map<string, FileRead[]>();
  for (const f of files) {
    if (f.source_id === null) continue;
    pages.set(f.source_id, [...(pages.get(f.source_id) ?? []), f]);
  }
  const newest = [...rows].sort(newestFirst).slice(0, shown);
  const views = newest.map((s) => ({ removed: s.removed_at !== null, view: sourceView(s, pages.get(s.id) ?? [], caseId, names) }));
  return {
    kept: views.filter((s) => !s.removed).map((s) => s.view),
    removed: views.filter((s) => s.removed).map((s) => s.view),
    shown: newest.length,
    all: rows.length,
  };
}
