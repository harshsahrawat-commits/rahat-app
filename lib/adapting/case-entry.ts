/**
 * What a member of the Rahat team types and uploads into a school's case file
 * (docs/adapting-plan.md, section 5.1; pull request A2), tidied and checked
 * before anything is saved: a person the owner chose, a note of what was
 * said on a visit, and the documents and photos the school handed over.
 *
 * Plain enough for the page in the browser and for the server alike, so a
 * screen can say what is wrong before anything is sent. The database holds
 * every rule again (migration 20261124010000): these copies only word the
 * refusal. Nothing here reads a document; that is the readers' work (A3 to
 * A5).
 */

import { EMAIL_REGEX } from "@/lib/contact";
import { bytesAreType, isExampleType } from "@/lib/documents/example";
import { UPLOAD_TYPES, type UploadType } from "@/lib/documents/rules";

/** The lengths the case tables take. */
export const PERSON_NAME_MAX = 200;
export const PERSON_ROLE_MAX = 80;
export const PERSON_EMAIL_MAX = 320;
export const SOURCE_TITLE_MAX = 300;
export const NOTE_MAX = 100_000;
export const REMOVED_WHY_MAX = 500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isCaseId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/**
 * The characters no typed words hold and the database refuses or a screen
 * cannot show: the control characters, a pasted zero character among them
 * (text copied out of a scanned PDF can carry one, and Postgres takes no
 * zero character in text). Tab and the line breaks are not in it.
 */
const UNSEEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** A line of words with its spaces tidied: null when empty, "long" when over `max`. */
function line(raw: unknown, max: number): string | null | "long" {
  const value = typeof raw === "string" ? raw.replace(UNSEEN, "").replace(/\s+/g, " ").trim() : "";
  if (value === "") return null;
  return value.length > max ? "long" : value;
}

// ─── a person the owner chose ────────────────────────────────────────────────

export type PersonInput = { fullName?: unknown; role?: unknown; rolePlural?: unknown; email?: unknown; isHead?: unknown };
/** A person as case_people takes one. */
export type PersonRow = { full_name: string; role: string; role_plural: string | null; email: string | null; is_head: boolean };
export type PersonProblem = "name" | "nameLong" | "role" | "roleLong" | "pluralLong" | "email";

/**
 * A chosen person as typed, ready for case_people: the name and the role
 * with their spaces tidied, the role's plural only when one was typed, the
 * email address in small letters (empty: asked in person only).
 */
export function cleanPerson(input: PersonInput): { ok: true; person: PersonRow } | { ok: false; problem: PersonProblem } {
  const name = line(input?.fullName, PERSON_NAME_MAX);
  if (name === null) return { ok: false, problem: "name" };
  if (name === "long") return { ok: false, problem: "nameLong" };
  const role = line(input?.role, PERSON_ROLE_MAX);
  if (role === null) return { ok: false, problem: "role" };
  if (role === "long") return { ok: false, problem: "roleLong" };
  const plural = line(input?.rolePlural, PERSON_ROLE_MAX);
  if (plural === "long") return { ok: false, problem: "pluralLong" };
  const typed = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  if (typed !== "" && (typed.length > PERSON_EMAIL_MAX || !EMAIL_REGEX.test(typed))) return { ok: false, problem: "email" };
  return {
    ok: true,
    person: { full_name: name, role, role_plural: plural, email: typed === "" ? null : typed, is_head: input?.isHead === true },
  };
}

// ─── when something was said or handed over ──────────────────────────────────

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** How far back a note or a document may be dated. */
export const CASE_DAY_YEARS_BACK = 5;

/**
 * The earliest day a note or a document may be dated: five years before
 * today. A source's day never changes once saved, and a year typed as "26"
 * reaches the server as the year 0026, so a day that far back is a slip of
 * the hand, not a visit.
 */
export function earliestCaseDay(today: string): string {
  return `${String(Number(today.slice(0, 4)) - CASE_DAY_YEARS_BACK).padStart(4, "0")}${today.slice(4)}`;
}

/**
 * The moment a note or a document is dated, from the day the member chose:
 * now when that day is today in India, noon in India on an earlier day (so
 * the day reads the same wherever it is shown). Null for a day that is not
 * one, that has not come yet (nothing is learned tomorrow), or that is more
 * than five years back.
 */
export function receivedAt(day: unknown, today: string, now: Date = new Date()): string | null {
  if (typeof day !== "string") return null;
  const m = DAY.exec(day);
  if (!m) return null;
  const moment = new Date(`${day}T12:00:00+05:30`);
  // A day the calendar does not hold (30 February) comes back as another day.
  if (Number.isNaN(moment.getTime()) || moment.toISOString().slice(0, 10) !== day) return null;
  if (day > today || day < earliestCaseDay(today)) return null;
  return day === today ? now.toISOString() : moment.toISOString();
}

// ─── a note ──────────────────────────────────────────────────────────────────

/** Who a note's words came from, as the form sends it: the member's own observation, someone not on the list, or a chosen person's id. */
export const NOTE_FROM_OWNER = "owner";
export const NOTE_FROM_SOMEONE = "someone";

export type NoteInput = { words?: unknown; heading?: unknown; from?: unknown; day?: unknown };
/** A note as case_sources takes one. */
export type NoteRow = {
  kind: "owner_note";
  via: "owner" | "in_person";
  person_id: string | null;
  title: string | null;
  body: string;
  received_at: string;
};
export type NoteProblem = "words" | "wordsLong" | "headingLong" | "from" | "day";

/**
 * A note as typed, ready for case_sources. Its words are kept as written,
 * line breaks included, with only the blank ends and any character nobody
 * can see (UNSEEN) taken off: a source's words
 * never change once saved. "My own observation" is the owner's, with nobody
 * named; anything a person said is told in person, by a chosen person or by
 * someone the list does not hold.
 */
export function cleanNote(input: NoteInput, today: string, now: Date = new Date()): { ok: true; note: NoteRow } | { ok: false; problem: NoteProblem } {
  const body = typeof input?.words === "string" ? input.words.replace(/\r\n?/g, "\n").replace(UNSEEN, "").trim() : "";
  if (body === "") return { ok: false, problem: "words" };
  if (body.length > NOTE_MAX) return { ok: false, problem: "wordsLong" };
  const title = line(input?.heading, SOURCE_TITLE_MAX);
  if (title === "long") return { ok: false, problem: "headingLong" };
  const from = input?.from;
  if (from !== NOTE_FROM_OWNER && from !== NOTE_FROM_SOMEONE && !isCaseId(from)) return { ok: false, problem: "from" };
  const at = receivedAt(input?.day, today, now);
  if (at === null) return { ok: false, problem: "day" };
  return {
    ok: true,
    note: {
      kind: "owner_note",
      via: from === NOTE_FROM_OWNER ? "owner" : "in_person",
      person_id: from === NOTE_FROM_OWNER || from === NOTE_FROM_SOMEONE ? null : from.toLowerCase(),
      title,
      body,
      received_at: at,
    },
  };
}

/** A source's title as typed: null when empty or longer than the table takes. */
export function cleanSourceTitle(raw: unknown): string | null {
  const title = line(raw, SOURCE_TITLE_MAX);
  return title === "long" ? null : title;
}

/** Why a source was removed, as typed: null when nothing was typed, "long" over 500 characters. */
export function cleanRemovedWhy(raw: unknown): string | null | "long" {
  return line(raw, REMOVED_WHY_MAX);
}

// ─── documents and photos ────────────────────────────────────────────────────

/** A picture is a photo of paper (the owner's decision 16); anything else is a document. */
export function caseSourceKind(type: UploadType): "photo" | "document" {
  return type.startsWith("image/") ? "photo" : "document";
}

/** Where a case's file is stored: <school>/case/<case>/<file>.<ending>, the only place case_files takes one from. */
export function caseFilePath(schoolId: string, caseId: string, fileId: string, type: UploadType): string {
  return `${schoolId}/case/${caseId}/${fileId}.${UPLOAD_TYPES[type]}`;
}

const ZIP = [0x50, 0x4b, 0x03, 0x04];
/** The older Word, Excel and PowerPoint files all start alike. */
const OLD_OFFICE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
/** How much of a text file is looked at for bytes no text holds. */
const TEXT_LOOK = 8192;

/**
 * Whether the bytes that arrived are the kind the browser said, by how every
 * such file starts: a PDF and a picture as an example's are checked
 * (lib/documents/example.ts), a new Word, Excel or PowerPoint file a zip's
 * "PK", an older one their shared first eight bytes. A text or CSV file has
 * no such start, so it is one when its beginning holds no zero byte, which a
 * picture or a program does and typed words do not; a file a spreadsheet
 * saved as "Unicode text" does hold them, after the two bytes that say so.
 * The bucket checks only the type the browser named, so the server looks
 * before it keeps the file.
 */
export function caseBytesAreType(bytes: Uint8Array, type: UploadType): boolean {
  const starts = (sig: readonly number[]) => sig.every((b, i) => bytes[i] === b);
  if (isExampleType(type)) return bytesAreType(bytes, type);
  switch (type) {
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
    case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
      return starts(ZIP);
    case "application/msword":
    case "application/vnd.ms-excel":
    case "application/vnd.ms-powerpoint":
      return starts(OLD_OFFICE);
    case "text/plain":
    case "text/csv": {
      if (bytes.length === 0) return false;
      if (starts([0xff, 0xfe]) || starts([0xfe, 0xff])) return true;
      return !bytes.subarray(0, TEXT_LOOK).includes(0);
    }
    default:
      return false;
  }
}
