/**
 * Who may download a Section's month attendance register, and how a page asks
 * for it (Harsh, 5 December 2026, audit F-169; plan check 3 for A-4: the
 * Class teacher, the principal, the admin and the office, "whoever can open
 * a Section's attendance page"). The route
 * (app/api/sections/[sectionId]/attendance-register/route.ts) and the two
 * attendance pages ask here, so they never disagree.
 *
 * THE RULE. The Section's Class teacher, who keeps its register
 * (registers_i_keep(), which the database decides and which holds every
 * Section for the admin), or whoever opens the read-only attendance page
 * (the principal, the admin and the office, readsSectionAttendance) and
 * reads that Section's register (registersRead(): a principal in charge of
 * some Classes reads only theirs). Teachers read every Section's marks, so
 * the database alone would let Mr Dev download 3-A's; this rule is what
 * stops him. Pure.
 */

export const REGISTER_KINDS = ["pdf", "xlsx"] as const;
export type RegisterKind = (typeof REGISTER_KINDS)[number];

export function isRegisterKind(value: unknown): value is RegisterKind {
  return typeof value === "string" && (REGISTER_KINDS as readonly string[]).includes(value);
}

/** What the person keeps and reads, as the database answers (registersIKeep, registersRead). */
export type RegisterAccess = {
  /** Whether the person's kind of account opens the read-only attendance page (readsSectionAttendance). */
  readsPage: boolean;
  /** The Sections whose register they read, or "all"; null when it was not read (they do not open the page). */
  reads: "all" | ReadonlySet<string> | null;
  /** The Sections whose register they keep. */
  keeps: ReadonlySet<string>;
};

export function mayDownloadRegister(access: RegisterAccess, sectionId: string): boolean {
  if (access.keeps.has(sectionId)) return true;
  if (!access.readsPage || access.reads === null) return false;
  return access.reads === "all" || access.reads.has(sectionId);
}

/** The address a page's form sends to: a GET that answers with the file. */
export function registerDownloadPath(sectionId: string): string {
  return `/api/sections/${sectionId}/attendance-register`;
}

/** The form's fields, which the route reads by the same names: the school's id, the month ("2026-11") and the kind ("pdf" or "xlsx"). */
export const REGISTER_DOWNLOAD_FIELDS = { school: "school", month: "month", kind: "as" } as const;

/** What the form and the route say, in the owner's words: buttons and the field are one word (the owner, 8 December 2026). */
export const REGISTER_DOWNLOAD_WORDS = {
  heading: "Download a month",
  hint: "The register of the month you choose, one row for each child and one column for each school day, with each child's totals.",
  month: "Month",
  pdf: "PDF",
  excel: "Excel",
  signIn: "Sign in to download the register.",
  gone: "That register isn't here.",
  chooseMonth: "Choose a month of the school year that has begun.",
  kind: "Rahat makes the register as a PDF or an Excel file.",
  notYours: "The register downloads for the Class teacher, the principal, the school's admin and the office.",
  tooMany: "That's a lot of downloads at once. Try again in a minute.",
  failed: "Couldn't make the register just now. Try again.",
} as const;
