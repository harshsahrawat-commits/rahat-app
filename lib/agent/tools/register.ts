/**
 * The register, for every member of staff (the Rahat bar, pull request 9;
 * the attendance register, docs/school-architecture.md, part 9): reading a
 * Section's attendance over a day or a stretch of days, the whole school's
 * on one day Section by Section, and proposing a day's attendance as a card.
 *
 * "Who in 3-A was absent more than twice in October?" reads 3-A's October;
 * "How many children are absent today, Section by Section?" reads the
 * school's day; "Mark Aarav and Riya absent today" proposes a card, "Mark
 * 3-A's register", which writes nothing until the person presses Approve
 * (lib/agent/changes/register.ts and ./register-run.ts in that folder).
 *
 * Every read runs under the person's own sign-in, so they read exactly the
 * attendance their screens show them. The database is asked which Sections
 * that is (sections_in_scope, as attendance_read decides), so a Section they
 * may not read is said to be one, never answered as an empty register. A
 * card is proposed only for a Section whose register the person takes, as
 * the database answers (lib/attendance/takers.ts; audit F-046, F-266): the
 * Class teacher and the admin on any day it can still change
 * (registers_i_keep()), and, today only, a teacher named for the day,
 * a teacher who took on the Class teacher's or the admin's cover request, and the
 * first teacher of the day while nobody else has marked it
 * (registers_i_cover()), so the bar marks those and reads them for today
 * alone (#718, #735).
 *
 * A day's read also names the children the school was told are on leave
 * that day ("Who is away in 3-A today?"; docs/children-leave.md): who, never
 * why, as section_children_on_leave() answers whoever may open that day's
 * register. The register may not show it yet, since nobody marks a child's
 * leave but the teacher.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { readSectionChildren } from "@/app/[school]/students/read";
import { ATTENDANCE_COPY } from "@/app/[school]/sections/[sectionId]/attendance/copy";
import { ATTENDANCE_STATUSES, addDays, compareRoll, countDay, isAttendanceStatus, isChangeable, type AttendanceStatus } from "@/lib/attendance/register";
import { readData } from "@/lib/supabase/read-guard";
import { soundsLike, soundWords } from "@/lib/speech/heard-names";
import { anotherName, couldBe, nameFit, nameKey, softSlip, spellingTwin, twinName } from "@/lib/speech/spoken-marks";
import { CARD_WAITING } from "../cards";
import { REGISTER_MAX, REGISTER_TOOL, RegisterMarks, registerTitle } from "../changes/register";
import { findSection, noSuchSection, onPageOf, sectionNamedIn, type SectionRef, type StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool, SaidMessage, ToolTurn } from "./shape";

/** The longest stretch one read covers: a whole session. */
export const REGISTER_SPAN = 366;

/**
 * Over a stretch this long or shorter, the read names each day the register
 * was taken, so Rahat can say which (its rules ask it to, #616): "taken on 3
 * days, from Monday 2 to Friday 6 November" read as if all five had one.
 * Longer stretches give the count alone, to keep the read short.
 */
export const TAKEN_ON_SPAN = 31;

const PAGE_SIZE = 1000;

/** Every row of an ordered read, a page at a time (a stretch of days passes PostgREST's 1,000 rows). */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; ) {
    const got = readData(await page(from, from + PAGE_SIZE - 1)) ?? [];
    if (got.length === 0) break;
    rows.push(...got);
    if (got.length < PAGE_SIZE) break;
    from += got.length;
  }
  return rows;
}

export type RosterChild = { id: string; name: string; rollNo: string | null; admissionNo: string | null };
export type DayMark = { studentId: string; day: string; status: AttendanceStatus };

export type RegisterAccess = {
  /** The Sections whose attendance the person reads ("all": the school's admin). */
  reads: Set<string> | "all";
  /** The Sections whose register they take on any day it can still change (registers_i_keep()). */
  takes: Set<string>;
  /** The Sections whose register is open to them today only (registers_i_cover()): for today's register alone (#718, #735). */
  coversToday: Set<string>;
};

export type RegisterReads = {
  /** Which Sections' attendance the person reads, takes, and covers today. */
  access(ctx: StaffToolContext): Promise<RegisterAccess>;
  /** The children placed in the Section on any day from..to, in roll order. */
  roster(ctx: StaffToolContext, sectionId: string, from: string, to: string): Promise<RosterChild[]>;
  /** The Section's marks from..to. */
  marks(ctx: StaffToolContext, sectionId: string, from: string, to: string): Promise<DayMark[]>;
  /** The children of the Section the school was told are on leave on the day, by id (section_children_on_leave: who, never why). */
  toldOnLeave(ctx: StaffToolContext, sectionId: string, day: string): Promise<string[]>;
  /** The whole school on one day: who is placed where, and every mark. */
  schoolDay(ctx: StaffToolContext, day: string): Promise<{ placed: { sectionId: string; studentId: string }[]; marks: { sectionId: string; studentId: string; status: AttendanceStatus }[] }>;
};

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export const REAL_REGISTER_READS: RegisterReads = {
  async access(ctx) {
    // Who reads a register, as attendance_read decides: the two ticks' reach and the registers the person keeps.
    const [sees, ticked, keeps, admin, covers] = await Promise.all([
      ctx.db.rpc("sections_in_scope_list", { p_code: "attendance.see" }),
      ctx.db.rpc("sections_in_scope_list", { p_code: "attendance.mark" }),
      ctx.db.rpc("registers_i_keep"),
      ctx.db.rpc("schools_i_admin"),
      ctx.db.rpc("registers_i_cover"),
    ]);
    const marking = new Set(ids(readData(keeps)));
    // The database lists today's alone; the day is checked again here, so a register open today is never read as another day's.
    const covering = new Set((readData(covers) ?? []).filter((r) => r.day === ctx.today).map((r) => r.section_id));
    if (ids(readData(admin)).includes(ctx.schoolId)) return { reads: "all", takes: marking, coversToday: covering };
    return { reads: new Set([...ids(readData(sees)), ...ids(readData(ticked)), ...marking]), takes: marking, coversToday: covering };
  },

  async roster(ctx, sectionId, from, to) {
    if (from === to) return readSectionChildren({ supabase: ctx.db, schoolId: ctx.schoolId }, sectionId, from);
    const rows = await allRows((a, b) =>
      ctx.db
        .from("enrollments")
        .select("id, roll_no, students!inner(id, full_name, admission_no, archived_at)")
        .eq("school_id", ctx.schoolId)
        .eq("section_id", sectionId)
        .lte("valid_from", to)
        .or(`valid_to.is.null,valid_to.gte.${from}`)
        .is("students.archived_at", null)
        .order("id", { ascending: true })
        .range(a, b),
    );
    const seen = new Map<string, RosterChild>();
    for (const r of rows) {
      if (!seen.has(r.students.id)) seen.set(r.students.id, { id: r.students.id, name: r.students.full_name, admissionNo: r.students.admission_no, rollNo: r.roll_no });
    }
    return [...seen.values()].sort(compareRoll);
  },

  async marks(ctx, sectionId, from, to) {
    const rows = await allRows((a, b) =>
      ctx.db
        .from("attendance")
        .select("id, student_id, day, status")
        .eq("school_id", ctx.schoolId)
        .eq("section_id", sectionId)
        .gte("day", from)
        .lte("day", to)
        .order("id", { ascending: true })
        .range(a, b),
    );
    return rows.flatMap((r) => (isAttendanceStatus(r.status) ? [{ studentId: r.student_id, day: r.day, status: r.status }] : []));
  },

  async toldOnLeave(ctx, sectionId, day) {
    return (readData(await ctx.db.rpc("section_children_on_leave", { p_section: sectionId, p_day: day })) ?? []).map((r) => r.student_id);
  },

  async schoolDay(ctx, day) {
    const [placed, marks] = await Promise.all([
      allRows((a, b) =>
        ctx.db
          .from("enrollments")
          .select("id, section_id, student_id")
          .eq("school_id", ctx.schoolId)
          .lte("valid_from", day)
          .or(`valid_to.is.null,valid_to.gte.${day}`)
          .order("id", { ascending: true })
          .range(a, b),
      ),
      allRows((a, b) =>
        ctx.db.from("attendance").select("id, section_id, student_id, status").eq("school_id", ctx.schoolId).eq("day", day).order("id", { ascending: true }).range(a, b),
      ),
    ]);
    return {
      placed: placed.map((p) => ({ sectionId: p.section_id, studentId: p.student_id })),
      marks: marks.flatMap((m) => (isAttendanceStatus(m.status) ? [{ sectionId: m.section_id, studentId: m.student_id, status: m.status }] : [])),
    };
  },
};

const STATUS_WORDS = ATTENDANCE_COPY.statuses;

/** Days between two YYYY-MM-DD dates, counting both. */
function daysIn(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

const squash = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** How the person gave a name: typed, as `ToolTurn.typed` holds it, or spoken (#1550). */
export type HowNamed = { typed?: string | null };

/** Whether the person typed these words of a name just as they are, so the spelling is theirs and not the speech service's. */
function typedAsWritten(asked: string, typed: string | null | undefined): boolean {
  if (!typed) return false;
  const words = namingWords(asked);
  const said = new Set(tokens(typed));
  return words.length > 0 && words.every((w) => said.has(w));
}

/**
 * Who among the Section's children the person meant: by admission number,
 * roll number, whole name, or a name that only one child has. A name is also
 * taken as it sounds, as marks dictation takes it (lib/speech/heard-names.ts):
 * the speech service wrote Kabir as "Kabeer" (#1536). A name that sounds like
 * two children's, whichever spelling was heard, names both, so Rahat asks.
 *
 * Then the marks sheet's rule for a name, so one name is judged the same way
 * in both places (lib/speech/spoken-marks.ts, nameFit; the coordinator, 22
 * December 2026, for #1550): a small slip ("Sweta" for Shweta Mehta) is
 * taken when it fits one child alone (`slip`), and a name spoken with a child
 * whose name is the same name written another way (Mohammad and Mohammed,
 * Sweta and Shweta, Riya and Ria, Jay and Jai: `spellingTwin`) is asked
 * about, because the speech service chose the spelling (the coordinator, 22
 * December 2026). A name the person typed (`how.typed`) counts as typed: Puja
 * Mehta, not Pooja Mehta.
 */
export function matchChild(
  roster: readonly RosterChild[],
  asked: string,
  how: HowNamed = {},
): { found: RosterChild; slip?: true } | { several: RosterChild[] } | { none: true } {
  const key = squash(asked);
  if (key.length === 0) return { none: true };
  const roll = /^(?:roll\s*(?:no\.?|number)?\s*)?(\d+)$/.exec(key)?.[1];
  const said = soundWords(asked);
  const sound = (name: string) => soundWords(name)?.join(" ") ?? null;
  const asTyped = typedAsWritten(asked, how.typed);
  const byNumber: ((c: RosterChild) => boolean)[] = [
    (c) => c.admissionNo !== null && squash(c.admissionNo) === key,
    (c) => roll !== undefined && c.rollNo !== null && squash(c.rollNo) === roll,
  ];
  const byName: ((c: RosterChild) => boolean)[] = [
    // A name typed is spelled as meant: its own words first, before any that only sound like them.
    ...(asTyped ? [(c: RosterChild) => squash(c.name) === key || squash(c.name).split(" ").includes(key)] : []),
    (c) => squash(c.name) === key || (said !== null && sound(c.name) === said.join(" ")),
    // One of the names ("Aarav", "Mehta"), or words of the name as they sound ("Kabeer Kumar" for Kabir Kumar Shah).
    (c) => squash(c.name).split(" ").includes(key) || soundsLike(asked, c.name),
    // How the name begins ("Aarav M"): after a whole name said, so "Ankit" is Ankit, not also Ankita, as on the marks
    // sheet, where the name said exactly wins (#1550); and never when the word cut short is itself another name than
    // the child's ("Ankit" with only an Ankita, asked about below as the marks sheet asks; the review of #1636).
    (c) => squash(c.name).startsWith(key) && !beginsAnotherName(key, c.name),
  ];
  for (const t of byNumber) {
    const hits = roster.filter(t);
    if (hits.length === 1) return { found: hits[0]! };
    if (hits.length > 1) return { several: hits };
  }
  for (const t of byName) {
    const hits = roster.filter(t);
    if (hits.length > 1) return { several: hits };
    if (hits.length === 1) {
      const found = hits[0]!;
      if (asTyped) return { found };
      const twins = roster.filter((c) => c.id !== found.id && twinName(asked, c.name));
      return twins.length === 0 ? { found } : { several: roster.filter((c) => c.id === found.id || twins.includes(c)) };
    }
  }
  const near = roster.filter((c) => {
    const fits = nameFit(asked, c.name);
    return fits === "spelling" || fits === "other" || fits === "another";
  });
  // A name that is itself another name than the one child it is a slip of ("Vijay" with only a Vinay) is asked
  // about, as on the marks sheet: the person may mean a child who is not here (#1550).
  if (near.length === 1) return nameFit(asked, near[0]!.name) === "another" ? { several: near } : { found: near[0]!, slip: true };
  if (near.length > 1) return { several: near };
  // A name that only begins a child's name and is itself another name ("Harsh" with only a Harshvardhan Singh) is not
  // taken for that child, but asked about: "Did you mean Harshvardhan Singh?" (the second reading of #1636).
  const begins = roster.filter((c) => squash(c.name).startsWith(key));
  if (begins.length > 0) return { several: begins };
  return { none: true };
}

/** Whether the last word of what was asked only begins the child's word there and is itself another name ("ankit" in Ankita). */
function beginsAnotherName(key: string, name: string): boolean {
  const asked = key.split(" ");
  const theirs = squash(name).split(" ");
  const at = asked.length - 1;
  const word = asked[at]!;
  const their = theirs[at];
  return their !== undefined && their !== word && anotherName(nameKey(word), nameKey(their));
}

const named = (c: RosterChild) => (c.rollNo ? `${c.name} (roll ${c.rollNo})` : c.name);

/** Words of any script, lower case and without punctuation, for finding a name in what someone wrote. */
const tokens = (s: string) => s.normalize("NFC").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

const DEVANAGARI = /[\u0900-\u097F]/;

/**
 * The numbers the person said as numbers of their own: the 4 of "roll 4" or "4 is absent", never the Class of a
 * Section written with it ("4-A", "4A", "4-A's"), so "4-A" said is not roll 4 (the second reading of #1636). Only one
 * letter joined to the number is a Section, and never after "roll", "no." or "number": "roll 7 - absent", "7-absent"
 * and "7 - A" keep their 7, as a teacher types an attendance list (the third reading of #1636).
 */
const numbersSaid = (words: string) =>
  tokens(words.normalize("NFC").replace(/(?<!\p{N}|\b(?:roll|no\.?|number)\s*)\p{N}+[-‐‑–—]\p{L}(?![\p{L}\p{M}])|\p{N}+\p{L}+/giu, " ")).filter((w) => /^\p{N}+$/u.test(w));

/** The words that can name a child: a lone letter says nothing, since the "a" of "A-101" is also the "A" of "4-A". */
const namingWords = (s: string) => tokens(s).filter((w) => w.length > 1 || /\p{N}/u.test(w));

/**
 * Whether the person's own words in the chat name this child of the
 * Section, as the card has them (`asked`, matched to `child` on the roster):
 * by the roll number or the admission number they were asked by, or by
 * words of the name that pick out this child alone. "Aarav" names neither
 * Aarav Mehta nor Aarav Shah when both are in the Section; "Aarav Shah" or
 * "Shah" names one.
 */
export function saidBy(heard: string, asked: string, child: RosterChild, roster: readonly RosterChild[], typed: string | null = null): boolean {
  const said = new Set(tokens(heard));
  const roll = /^(?:roll\s*(?:no\.?|number)?\s*)?(\d+)$/i.exec(asked.trim())?.[1];
  if (roll !== undefined) return numbersSaid(heard).includes(roll);
  if (child.admissionNo !== null && squash(child.admissionNo) === squash(asked)) {
    const words = namingWords(child.admissionNo);
    return words.length > 0 && words.every((w) => said.has(w));
  }
  // A name the person typed counts as they spelled it (#1550): the words of this child's name they typed pick the
  // child out unless another child's name has those very words ("Puja" typed names Puja Mehta beside Pooja Mehta).
  // Only when every word Rahat asked by is this child's own as the school writes it: "Puja Mehta" typed for Pooja
  // Mehta is heard by its sound below, not by "Mehta" alone, which Riya Mehta has too (the review of #1636).
  const ownWords = new Set(namingWords(child.name));
  if (typed !== null && typedAsWritten(asked, typed) && namingWords(asked).every((w) => ownWords.has(w))) {
    const typedWords = new Set(tokens(typed));
    const written = nameChunks(child.name)
      .map((part) => namingWords(part).filter((w) => typedWords.has(w)))
      .filter((words) => words.length > 0);
    if (written.length > 0) return !roster.some((other) => other.id !== child.id && written.every((words) => words.every((w) => namingWords(other.name).includes(w))));
  }
  // Each part of the name the person said: as written ("Shah", "D'Souza"), or, as matchChild takes it, by a word
  // that sounds like a word Rahat asked for, however either is spelled ("Kabeer" names Kabir, asked as "Kabir
  // Test", #1536). A word shorter than five letters counts by its sound only when it is the very word Rahat asked
  // by ("Puja", asked as "Puja", names Pooja), because so many everyday ones sound like a name ("week" is Vik, "Wed"
  // Ved, "too" Tu) and only Rahat's reading of the sentence says which word was the name.
  const askedSounds = new Set(nameChunks(asked).flatMap((chunk) => soundsOfPart(chunk)));
  const askedWords = new Set(namingWords(asked));
  const byItsSound = (w: string) =>
    w.replace(/[^\p{L}\p{N}]/gu, "").length >= HEARD_BY_SOUND_FROM || (namingWords(w).length > 0 && namingWords(w).every((x) => askedWords.has(x)));
  const heardSounds = new Set(nameChunks(heard).flatMap((chunk) => soundsOfPart(chunk, byItsSound)));
  const heardChunks = nameChunks(heard).map((chunk) => tokens(chunk).join(" "));
  // A word said that names a part of the name by a small slip, as matchChild takes one ("Sweta" for Shweta), when
  // the word is long enough to be heard by its sound, or is the very word Rahat asked by (#1550), and the slip is
  // tied to what Rahat asked by: the word heard is one of its words, or the part is and the word is that part but
  // for vowels and h's ("Sweta" said, "Shweta Mehta" asked) or is that part written another way ("Sonia" said, "Soniya
  // Mehta" asked: spellingTwin), so a word that is not a name ("submit", one letter from Sumit) names nobody. A word with a digit is never a slip of a name: "DEV003" is an admission number said without
  // its dash, not Dev; nor is a word that is itself another name ("Vijay" said never names Vinay, nor "Rahat" Rajat;
  // lib/speech/different-names.ts).
  const bySlip = (word: string, part: string) =>
    !/\p{N}/u.test(word) &&
    byItsSound(word) &&
    (askedWords.has(word)
      ? couldBe(nameKey(word), nameKey(part))
      : namingWords(part).some((w) => askedWords.has(w)) && (softSlip(nameKey(word), nameKey(part)) || spellingTwin(nameKey(word), nameKey(part)))) &&
    !anotherName(nameKey(word), nameKey(part));
  const heardParts = nameChunks(child.name)
    .map((part) => {
      const hits = new Set(namingWords(part).filter((w) => said.has(w)).map(soundOf));
      if (heardChunks.includes(tokens(part).join(" "))) hits.add(soundOf(part));
      for (const sound of soundsOfPart(part)) if (heardSounds.has(sound) && askedSounds.has(sound)) hits.add(sound);
      // A lone letter is never the part heard: the "A" of Kavya A is also the "A" of 4-A.
      const sure = [...hits].filter((hit) => hit.length > 1).map((hit) => ({ hit, slip: false }));
      if (sure.length > 0) return sure;
      return [...said].filter((word) => nameKey(word).length > 1 && nameKey(part).length > 1 && bySlip(word, part)).map((word) => ({ hit: nameKey(word), slip: true }));
    })
    .filter((hits) => hits.length > 0);
  if (heardParts.length === 0) return false;
  // Another child the same words could name ("Souza" is Maria Souza's name too, "Arif" Arif Shah's) means asking;
  // a word taken by a slip names any other child it is a slip of, or is, too, and a word spoken names another child
  // whose name is the same name written another way ("Mohammad" said, with a Mohammed Khan too, #1550; "Riya" with a
  // Ria, "Sweta" with a Shweta, the coordinator, 22 December 2026: the speech service chose the spelling), unless the
  // person typed it: typed a word of this child's name as the school writes it, not only some later answer ("yes")
  // after saying it.
  const typedNow = new Set(tokens(typed ?? ""));
  const spoken = !namingWords(child.name).some((w) => typedNow.has(w));
  return !roster.some((other) => {
    if (other.id === child.id) return false;
    const theirs = new Set(nameChunks(other.name).flatMap((chunk) => soundsOfPart(chunk)));
    const theirKeys = nameChunks(other.name).map(nameKey);
    const sure = (hit: string) => theirs.has(hit) || (spoken && theirKeys.some((k) => spellingTwin(hit, k)));
    return heardParts.every((hits) => hits.every((h) => (h.slip ? theirKeys.some((k) => k.length > 1 && couldBe(h.hit, k)) : sure(h.hit))));
  });
}

/** What a person wrote, cut where a name's words are cut (lib/speech/heard-names.ts), so "D'Souza" stays one word. */
const nameChunks = (s: string) => s.normalize("NFC").split(/[\s\-‐‑–—]+/).filter(Boolean);

/** A word of a name as it sounds ("D'Souza" is dsouza), or as written when the smoothing cannot read it (Devanagari). */
const soundOf = (part: string) => soundWords(part)?.[0] ?? squash(part);

/**
 * How a part of a name, or a word a person said, may be heard: whole as it
 * sounds ("D'Souza" is dsouza) and each of its words that can name a child
 * ("souza"), so "Kabeer's" is heard as Kabeer and "Kabeer,Diya" as both. A
 * lone letter is never a sound, as it is never a naming word; `keep` leaves
 * out the words it refuses.
 */
function soundsOfPart(part: string, keep: (word: string) => boolean = () => true): string[] {
  const words = [part, ...namingWords(part)].filter(keep);
  return [...new Set(words.map(soundOf))].filter((s) => s.length > 1);
}

/** The fewest letters a word the person said needs to name a child by its sound alone, whatever Rahat asked by ("Kabeer" for Kabir Test). */
const HEARD_BY_SOUND_FROM = 5;

/**
 * The children on a register card whom the person never named (#631):
 * asked "Mark everyone in 4-A present today", the model once read 4-A's
 * children and proposed them all present, though a teacher calls each
 * child's name (the owner, 1 October 2026). Names typed in Devanagari reach
 * the card in the roster's own spelling, which cannot be found in the
 * person's words, so then only a card for the whole Section or sheet is
 * refused, unless it is a marks card each of whose marks the person's last
 * message (`last`) says right after words in Devanagari, each mark once:
 * "आरव 18, दीया 22, कबीर 20" for a sheet of three, but not "यूनिट टेस्ट 2:
 * आरव 18, दीया 22" with a mark for Kabir too (the review of #1636).
 */
export function namedByNobody(
  heard: string,
  picked: readonly PickedChild[],
  roster: readonly RosterChild[],
  wholeSection: boolean,
  typed: string | null = null,
  last: string = heard,
): string[] {
  const unsaid = [
    ...new Set(picked.filter((p) => !p.answered && !saidBy(heard, p.asked, p.child, p.among ?? roster, p.typed !== undefined ? p.typed : typed)).map((p) => p.child.name)),
  ];
  if (DEVANAGARI.test(heard)) return wholeSection && !eachMarkSaid(last, picked) ? unsaid : [];
  return unsaid;
}

/**
 * Words in Devanagari after which a number names a test, a Class, a roll or a total, not a child's mark ("यूनिट टेस्ट
 * 2", "कुल 25"; the fourth reading of #1636).
 */
const NOT_BEFORE_A_MARK = new Set(["टेस्ट", "परीक्षा", "यूनिट", "पेपर", "टर्म", "कक्षा", "क्लास", "सेक्शन", "रोल", "कुल"]);

/**
 * The marks a message says in Hindi: each number right after a word in Devanagari ("आरव 18"; "आरव १८"), with a colon, a
 * dash, a comma, a bracket, "=", "।" or a new line between them, but not one after a word of NOT_BEFORE_A_MARK, nor a
 * Section's Class with its letter ("हाँ, 4-A", "हाँ, 4 A"; the fourth reading of #1636).
 */
function marksSaid(words: string): number[] {
  const figures = words.normalize("NFC").replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  return [...figures.matchAll(/([\u0900-\u0963\u0971-\u097F]+)[\s:=,(।\-‐‑–—]*([0-9]+(?:\.[0-9]+)?)(?!\.?[0-9]|[-‐‑–—]?[A-Za-z](?![A-Za-z])|\s[A-Z](?![A-Za-z]))/g)]
    .filter((m) => !NOT_BEFORE_A_MARK.has(m[1]!))
    .map((m) => Number(m[2]));
}

/**
 * Words that say a child was absent, in Hindi or English ("दीया अनुपस्थित"). "ab" is not one: in Hinglish it is "now"
 * ("ab आरव 18"), so a mark of absent nobody said is never taken from it.
 */
const ABSENT_SAID = new Set(["अनुपस्थित", "गैरहाजिर", "गैरहाज़िर", "ग़ैरहाज़िर", "ग़ैरहाजिर", "एब्सेंट", "एबसेंट", "अब्सेंट", "ऐबसेंट", "absent"].map((w) => w.normalize("NFC")));

/**
 * Whether every child picked has a mark, and the person's message says each mark right after a word in Devanagari,
 * each mark said once for one child ("आरव 18, दीया 22, कबीर 20"; "आरव १८"), with a colon, a dash, a comma, a bracket,
 * "=", "।" or a new line between them ("आरव: 18", "आरव (18)"), and each absent child by a word that says absent, one
 * for each ("दीया अनुपस्थित"; the third reading of #1636). An attendance card has no marks, so this never holds for it.
 */
function eachMarkSaid(words: string, picked: readonly PickedChild[]): boolean {
  const said = marksSaid(words);
  let absent = tokens(words).filter((w) => ABSENT_SAID.has(w)).length;
  return picked.every((p) => {
    if (p.mark === "absent") return absent-- > 0;
    if (p.mark === undefined || !/^[0-9]+(?:\.[0-9]+)?$/.test(p.mark)) return false;
    const at = said.indexOf(Number(p.mark));
    if (at < 0) return false;
    said.splice(at, 1);
    return true;
  });
}

/**
 * The person's latest message in the chat that says a mark in Hindi (`marksSaid`), where a sheet said in Hindi is
 * counted (namedByNobody), or their last message when none does: "हाँ" to Rahat after "आरव 18, दीया 22, कबीर 20" leaves
 * the marks said (the third reading of #1636), and so do the test's name, the Section or a total said after them
 * ("यूनिट टेस्ट 2", "हाँ, 4-A", "कुल 25"; the fourth reading of #1636).
 */
export function lastMessage(turn: ToolTurn): string {
  const messages = messagesOf(turn);
  return (messages.findLast((m) => marksSaid(m.words).length > 0) ?? messages.at(-1))?.words ?? turn.heard;
}

/**
 * A child a card would hold, by the name Rahat asked for: with the children that name was judged over (`among`, the
 * card's own when absent), the words it was typed in (null when spoken; `namedByNobody`'s `typed` when absent), and
 * whether the person's answer to Rahat's own offer picked the child ("yes" to "Did you mean Vinay Kumar?"), and, on a
 * marks card, the child's mark.
 */
export type PickedChild = { asked: string; child: RosterChild; among?: readonly RosterChild[]; typed?: string | null; answered?: boolean; mark?: string };

/** The person's messages in this chat, oldest first: `said`, or for a caller that sends only `heard`, one a line, the last typed when `typed` holds it. */
function messagesOf(turn: ToolTurn): readonly SaidMessage[] {
  if (turn.said !== undefined && turn.said.length > 0) return turn.said;
  const typed = turn.typed ?? null;
  if (typed !== null && turn.heard.endsWith(typed)) {
    const earlier = turn.heard.slice(0, turn.heard.length - typed.length).replace(/\n$/, "");
    return [...(earlier === "" ? [] : earlier.split("\n").map((words) => ({ words, typed: false }))), { words: typed, typed: true }];
  }
  return turn.heard.split("\n").map((words) => ({ words, typed: false }));
}

const ROLL_ASKED = /^(?:roll\s*(?:no\.?|number)?\s*)?(\d+)$/i;
const NOT_A_NAME = new Set(["roll", "no", "number"]);
const LETTERS = /^\p{L}{3,}$/u;

/** Whether a message has a word of the name Rahat asked by, as written or a small slip of it ("Sweta" in "Mark Sweta absent" for Shweta). */
function hasWordOf(words: string, asked: string): boolean {
  const wanted = namingWords(asked).filter((w) => !NOT_A_NAME.has(w));
  const said = tokens(words);
  return wanted.some((w) => said.some((s) => s === w || (LETTERS.test(s) && LETTERS.test(w) && softSlip(nameKey(s), nameKey(w)))));
}

/**
 * Words by which a question of Rahat's asks about a Section's children, so that a name in the answer is one of them:
 * "Who is absent in 4-A?", "Shall I mark 4-A's attendance?", never "Would you like to see the rest of 4-A's week?" (the
 * fourth reading of #1636).
 */
const ASKS_FOR_CHILDREN = new Set(["who", "whom", "absent", "present", "leave", "marks", "mark", "कौन", "किसके", "अनुपस्थित", "अंक"].map((w) => w.normalize("NFC")));

/**
 * Words by which a question of Rahat's points back to a child in the one before it: "Shall I mark him absent?", "Is he
 * absent today?", "Or Vinay Rao?". Never "them", which points at a whole list ("Shall I mark them all present?"; part
 * 56's reading of #1744).
 */
const BACK = new Set(["he", "she", "him", "her", "उसे", "उन्हें", "इसे", "इन्हें"].map((w) => w.normalize("NFC")));
/**
 * "That" and "this" point back only on their own ("Is that right?", "Is this the one?") or before a word for the child
 * ("Is that the right child?"), never before a word they go with ("this week's attendance", "Is that all for today?",
 * "Is that the whole list for today?", "Is this the register you want?"), and "it" never does ("Shall I open it?"); the
 * builder's check of #1733's pull request and part 56's reading of #1744.
 */
const THAT = new Set(["that", "this"]);
const AFTER_THAT = new Set(["right", "correct", "ok", "okay", "fine", "one", "child", "student", "him", "her"]);
const AFTER_THAT_THE = new Set(["right", "correct", "one", "child", "student", "same"]);
const pointsBack = (question: string) => {
  const words = tokens(question);
  const after = (i: number) => (words[i + 1] === "the" ? AFTER_THAT_THE.has(words[i + 2] ?? "") : AFTER_THAT.has(words[i + 1]!));
  return words[0] === "or" || words.some((w, i) => BACK.has(w) || (THAT.has(w) && (i === words.length - 1 || after(i))));
};

/** How one name Rahat asked by is to be judged, from the message it came in. */
export type NameInChat = { how: HowNamed; sectionNamed: (label: string) => boolean };

/**
 * Words by which a message asks to enter a Section's attendance ("Mark 4-A's attendance today", "4-A में दीया
 * अनुपस्थित") or a test's marks ("Enter Unit Test 2 marks for 4-A"), so that the names said after it, while the person
 * goes on with that sheet, are that Section's children (#1733).
 */
export const ENTERS = {
  attendance: new Set(["mark", "attendance", "register", "absent", "present", "हाज़िरी", "हाजिरी", "उपस्थिति", "अनुपस्थित", "उपस्थित", "गैरहाज़िर", "गैरहाजिर"].map((w) => w.normalize("NFC"))),
  marks: new Set(["marks", "test", "exam", "अंक", "टेस्ट", "परीक्षा"].map((w) => w.normalize("NFC"))),
} as const;

/**
 * Words by which a message, or a question of Rahat's, asks to see, send, print, remind or write rather than to enter a
 * sheet, wherever they stand: "Please show 4-A's attendance", "4-A की हाज़िरी दिखाओ", "Remind me to take 4-A's attendance
 * at 9", "Would you like to see who was absent in 4-A last month?" (part 56's reading of #1744).
 */
const LOOKS_OR_SENDS = new Set(
  [
    ...["show", "see", "view", "open", "tell", "list", "read", "check", "print", "download", "send", "share", "write", "remind", "notice", "message", "delete", "remove", "cancel", "compare"],
    ...["दिखाओ", "दिखाइए", "दिखा", "दिखाना", "देखो", "देखना", "देखनी", "देखने", "देखूँ", "खोलो", "खोलिए", "बताओ", "बताइए", "बताना", "भेजो", "भेजिए", "भेजना", "कितने", "कितनी", "नोटिस", "याद"],
  ].map((w) => w.normalize("NFC")),
);
const looksOrSends = (words: readonly string[]) => words.some((w, i) => LOOKS_OR_SENDS.has(w) || (w === "give" && words[i + 1] === "me"));

/** The polite start of a request, which makes it no question: "Can you enter Unit Test 2 marks for 4-A", "Could you please mark 4-A's attendance?" */
const POLITE = /^\s*(?:please\s+)?(?:can|could|will|would)\s+you\s+(?:please\s+)?/iu;

/** Words that make a message a question, never one to enter a sheet: "Who was absent in 4-A yesterday", "आज कौन अनुपस्थित है". */
const ASKS = new Set(["who", "whom", "whose", "what", "which", "when", "where", "why", "how", "कौन", "क्या", "कब", "कहाँ", "कैसे", "क्यों", "किसने", "किसका", "किसके"].map((w) => w.normalize("NFC")));

/**
 * Words a person says while going on with a sheet, besides numbers and children's names: "roll 4 is absent", "Diya 22",
 * "हाँ". A message with any other word is a new request ("tell the parents of roll 4 ...") and keeps no Section.
 */
const GOING_ON = new Set(
  [
    ...["roll", "no", "number", "is", "are", "was", "were", "and", "also", "too", "absent", "present", "late", "leave", "on", "marks", "got", "out", "of", "today"],
    ...["only", "just", "has", "have", "had", "for", "except", "all", "everyone", "here", "come", "came", "away", "medical", "approved", "sick", "isnt", "hasnt", "didnt", "wasnt"],
    ...["it", "then", "next", "sorry", "thank", "thanks", "you", "rahat", "gets", "get", "scored", "nahi", "hai", "ko", "aaya", "aayi"],
    ...["yes", "yeah", "haan", "han", "ji", "ok", "okay", "not", "sir", "maam", "madam", "please"],
    ...["रोल", "नंबर", "अंक", "है", "हैं", "था", "थी", "थे", "और", "भी", "को", "के", "ने", "का", "की", "अनुपस्थित", "उपस्थित", "गैरहाज़िर", "गैरहाजिर", "छुट्टी", "हाँ", "हां", "जी", "नहीं"],
    ...["आया", "आई", "आयी", "आए", "आज", "सिर्फ", "सिर्फ़", "केवल", "सब"],
  ].map((w) => w.normalize("NFC")),
);

/** What a card hands nameInChat so a Section named when the person asked to enter its sheet holds for what they say next. */
export type GoingOn = { entering: ReadonlySet<string>; names: readonly string[] };

/** Whether a word is a word of one of these names, as written or a small slip of it ("Kabeer" for Kabir). */
const wordOfNames = (word: string, names: readonly string[]) =>
  names.some((name) => namingWords(name).some((w) => w === word || (LETTERS.test(word) && LETTERS.test(w) && softSlip(nameKey(word), nameKey(w)))));

/** A message's words without apostrophes, so "ma'am" is "maam" and "hasn't" is "hasnt". */
const plainWords = (words: string) => tokens(words.replace(/['\u2018\u2019`]/g, ""));

/** Whether a message only goes on with a sheet or answers Rahat's question: numbers, GOING_ON words and words of these children's names. */
const onlyGoesOn = (words: string, names: readonly string[]) => plainWords(words).every((w) => /^\p{N}+$/u.test(w) || GOING_ON.has(w) || wordOfNames(w, names));

/**
 * Words a person may also say while going on with the sheet they asked to enter, though not in an answer to Rahat's
 * question, where they make a new request ("Mark Sweta absent today"): "mark roll 4 absent", "give roll 4 18", "put 18
 * for roll 4" (part 56's reading of #1744).
 */
const ON_THE_SHEET = new Set(["mark", "give", "put", "as"]);
const STATUS_OR_MARK = (w: string) => /^\p{N}+$/u.test(w) || ["absent", "present", "late", "leave", "अनुपस्थित", "उपस्थित", "गैरहाज़िर", "गैरहाजिर", "छुट्टी"].map((s) => s.normalize("NFC")).includes(w);

/**
 * Whether a message goes on with the sheet the person asked to enter: what onlyGoesOn allows, the words of ON_THE_SHEET,
 * and a child's name said in Hindi, one or two words, beside a status or a mark ("दीया अनुपस्थित", "दीया 18"), since a
 * name in Devanagari never matches the school's spelling (part 56's reading of #1744).
 */
function goesOnWithSheet(words: string, names: readonly string[]): boolean {
  const said = plainWords(words);
  const other = said.filter((w) => !(/^\p{N}+$/u.test(w) || GOING_ON.has(w) || ON_THE_SHEET.has(w) || wordOfNames(w, names)));
  if (other.length === 0) return true;
  return hindiNameThenStatus(said, other);
}

/**
 * Whether the words of a message other than its numbers, going-on words and children's names (`other`) are one or two
 * Hindi words said together straight before the status or mark that ends it: a child's name in Devanagari ("दीया
 * अनुपस्थित", "दीया 18"), never a question or a new request ("आज कौन अनुपस्थित है", "टेस्ट 3 जोड़ो"); part 56's second
 * reading of #1744.
 */
function hindiNameThenStatus(said: readonly string[], other: readonly string[]): boolean {
  if (other.length === 0 || other.length > 2 || !other.every((w) => DEVANAGARI.test(w) && !LOOKS_OR_SENDS.has(w) && !ASKS.has(w))) return false;
  // Only statuses, marks and going-on words may follow the first unknown word's place, so the unknown words stand
  // together straight before them.
  const after = said.slice(said.indexOf(other[0]!) + other.length);
  return after.some(STATUS_OR_MARK) && after.every((w) => STATUS_OR_MARK(w) || GOING_ON.has(w));
}

/** What may come before the request itself: "Please", "Rahat,", "Ok", "Let's", "I want to", "I'd like to". */
const OPENING_LEAD = /^\s*(?:(?:please|rahat|ok|okay|now)[\s,]+)*(?:(?:let['\u2019]?s|let us|let me|i (?:want|need|have) to|i['\u2019]d like to)\s+)?(?:please\s+)?/iu;

/** The verbs that start a request to enter a sheet: "Mark 4-A's attendance", "Take attendance for 4-A", "Update 4-A's attendance". */
const OPENING_VERBS = new Set(["mark", "take", "enter", "fill", "put", "record", "note", "do", "start", "begin", "add", "update", "complete", "finish"]);

/**
 * The small words such a request may also hold: "today", "for", "the", "Class", "Unit" (of Unit Test 2), and in Hindi
 * "की", "के", "में" and the verbs said last ("भरो", "लगाओ", "लो", "दर्ज करो").
 */
const OPENING_SMALL = new Set(
  [
    ...["s", "today", "todays", "unit", "please", "the", "for", "of", "in", "down", "now", "class", "section"],
    ...["आज", "की", "के", "का", "में", "यूनिट", "भरो", "भरिए", "भरना", "भर", "लो", "लीजिए", "लेनी", "लेना", "लगाओ", "लगा", "लगाइए", "लगानी", "दर्ज", "करो", "है"],
  ].map((w) => w.normalize("NFC")),
);

/**
 * First words that make an opening a question even with no question mark, or a request for something given rather
 * than entered: "Is everyone present in 4-A today", "Are 4-A's test marks out", "Did you mark 4-A's attendance",
 * "Give 4-A's attendance" (part 56's third reading of #1744). An opening never starts this way when it asks to enter.
 */
const NOT_AN_OPENING_FIRST = new Set(["is", "are", "am", "did", "does", "has", "have", "give", "get"]);

/**
 * Words that refuse a sheet or tell what already happened, wherever they stand in an opening, so the opening asks to
 * enter nothing: "Do not mark 4-A's attendance today", "Take no attendance for 4-A today", "Everyone was present in
 * 4-A", "4-A की हाज़िरी आज नहीं लेनी है" (part 56's third reading of #1744). Said while going on with a sheet they
 * stay allowed ("roll 4 is not here").
 */
const REFUSES_OR_TELLS = new Set(["no", "not", "nahi", "isnt", "wasnt", "was", "were", "नहीं", "मत"].map((w) => w.normalize("NFC")));

/** Words that turn "Enter ... test" into making a test, not entering its marks: "Enter a new test for 4-A". */
const MAKES_A_TEST = new Set(["a", "an", "new", "another"]);

/**
 * Whether a person's opening asks to enter this Section's sheet and nothing else (part 56's second reading of #1744).
 * Every word must belong to such a request: an entering verb first, after "Please", "Let's" or "I want to", then only
 * the Section, the sheet's words (`entering`), numbers, small words, a status and children's names. "Mark 4-A's
 * attendance today", "4-A's attendance please", "Class 4-A attendance", "Update 4-A's attendance", "4-A की हाज़िरी लगाओ",
 * "Add marks for 4-A's Unit Test 2" ask to enter; "Can you take me to 4-A's attendance?", "Don't mark 4-A's attendance
 * yet", "Mrs Rao will take 4-A's attendance today" and "Put 4-A's test on the calendar" do not, without a list of what
 * to refuse. After "Enter" or "Fill", one or two words may also name the test or subject, straight before the sheet's
 * word ("Fill 4-A's Maths test marks", "Enter Half Yearly exam marks for 4-A"), unless they make a new test. A status
 * and "is", "was" or "not" go on with a sheet, so an opening that starts as a question or a "give", or holds a word
 * that refuses or tells (`NOT_AN_OPENING_FIRST`, `REFUSES_OR_TELLS`), is refused before the rest is read: "Do not mark
 * 4-A's attendance today", "Is everyone present in 4-A today" (part 56's third reading of #1744).
 */
function asksToEnter(opening: string, label: string, entering: ReadonlySet<string>, names: readonly string[]): boolean {
  const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const ownSection = new RegExp("(?<![\\p{L}\\p{N}])(?:class\\s+)?" + tokens(label).map(escape).join("[\\s-]*(?:section\\s+)?") + "(?:['\u2019]?s)?(?![\\p{L}\\p{N}])", "iu");
  let said = plainWords(opening.replace(OPENING_LEAD, "").replace(ownSection, " "));
  if (NOT_AN_OPENING_FIRST.has(said[0] ?? "") || said.some((w) => REFUSES_OR_TELLS.has(w))) return false;
  const verb = OPENING_VERBS.has(said[0] ?? "") ? said[0]! : null;
  if (verb) said = said.slice(1);
  if (!said.some((w) => entering.has(w))) return false;
  // A question word or a word that asks to see or send is never one of the words let through below.
  const other = said.filter((w) => !(/^\p{N}+$/u.test(w) || entering.has(w) || OPENING_SMALL.has(w) || (w !== "you" && GOING_ON.has(w)) || ON_THE_SHEET.has(w) || wordOfNames(w, names)));
  if (other.length === 0) return true;
  if ((verb === "enter" || verb === "fill") && testNamedBefore(said, other, entering)) return true;
  return hindiNameThenStatus(said, other);
}

/**
 * Whether `other` is one or two words said together straight before one of the sheet's words, and none makes a new
 * test, asks or asks to see: "Maths" in "Fill 4-A's Maths test marks", never "a new" or "which".
 */
function testNamedBefore(said: readonly string[], other: readonly string[], entering: ReadonlySet<string>): boolean {
  if (other.length > 2 || other.some((w) => MAKES_A_TEST.has(w) || ASKS.has(w) || LOOKS_OR_SENDS.has(w))) return false;
  const at = said.indexOf(other[0]!);
  return other.every((w, i) => said[at + i] === w) && entering.has(said[at + other.length] ?? "");
}

/**
 * Whether the person named this Section, and none other, when they asked to enter its attendance or marks, and every
 * message of theirs since only goes on with that sheet (roll numbers, marks, a status, yes or no, children's names),
 * while Rahat's last message names no other Section: "Enter Unit Test 2 marks for 4-A", then "roll 4 18", then "roll 5
 * 20" are 4-A's roll 4 and roll 5, as on the live site (#1733). The opening must ask to enter the sheet and nothing
 * else (asksToEnter): a question or a request to see 4-A ("Who was absent in 4-A yesterday", "Show 4-A's attendance"),
 * a message that only mentions its sheet ("Don't mark 4-A's attendance yet"), or a new request after it, in English or
 * Hindi, keeps nothing.
 */
function stillEntering(turn: ToolTurn, messages: readonly SaidMessage[], at: number, label: string, labels: readonly string[], going: GoingOn, asked: string): boolean {
  const names = (m: SaidMessage) => labels.filter((l) => sectionNamedIn(m.words, l));
  const k = messages.findLastIndex((m) => names(m).length > 0);
  if (k < 0 || k >= at) return false;
  const named = names(messages[k]!);
  if (!named.every((l) => squash(l) === squash(label)) || !sectionNamedIn(messages[k]!.words, label)) return false;
  const said = messages[k]!.words;
  const polite = POLITE.test(said);
  const opening = polite ? said.replace(POLITE, "").replace(/\?\s*$/u, "") : said;
  const childNames = [asked, ...going.names];
  if (opening.includes("?") || !asksToEnter(opening, label, going.entering, childNames)) return false;
  if (!messages.slice(k + 1).every((m) => goesOnWithSheet(m.words, childNames))) return false;
  return !labels.some((l) => squash(l) !== squash(label) && sectionNamedIn(turn.rahatAsked ?? "", l));
}

/**
 * One name Rahat asked by, read from the chat (the review of #1636). It came in the latest of the person's messages
 * with a word of it, or the latest message when none has (a name in another script, or Rahat's spelling of a
 * "yes"). It counts as typed when that message was typed: "Mark Mohammad absent" typed, then "4-A" typed to Rahat's
 * question, is a typed Mohammad. A Section settles which child it is when that message or one after it, the person's
 * answers to Rahat about it, names the Section; "Who was absent in 4-A yesterday?" before "Mark Sweta absent today"
 * says nothing of which Sweta. It settles it too when the name came in the last message, the person named the
 * Section earlier, and the question Rahat ended its last message with, which that message answers, names that
 * Section and none other of `labels`: "Mark 4-A's attendance today", "Who is absent in 4-A?", "Sweta is absent"
 * (the second reading of #1636). A message that makes a new request answers no question of Rahat's: "Would you like to
 * see the rest of 4-A's week?" then "Mark Sweta absent today" says nothing of which Sweta (the third reading of #1636),
 * nor does it after "Would you like to see who was absent in 4-A last month?": the message must only go on with the
 * sheet, its words numbers, a status, yes or no and children's names (onlyGoesOn; the builder's check of #1733's pull
 * request).
 * With `going`, it settles it too while the person goes on with the sheet they asked to enter for that Section:
 * "Enter Unit Test 2 marks for 4-A", "roll 4 18", "roll 5 20" (stillEntering, #1733).
 */
export function nameInChat(turn: ToolTurn, asked: string, labels: readonly string[] = [], going?: GoingOn): NameInChat {
  const messages = messagesOf(turn);
  let at = messages.length - 1;
  while (at > 0 && !hasWordOf(messages[at]!.words, asked)) at -= 1;
  if (!hasWordOf(messages[at]!.words, asked)) at = messages.length - 1;
  const from = messages[at]!;
  return {
    how: { typed: from.typed ? from.words : null },
    sectionNamed: (label) =>
      messages.slice(at).some((m) => sectionNamedIn(m.words, label)) ||
      (at === messages.length - 1 &&
        at > 0 &&
        askedAboutAlone(turn.rahatAsked, label, labels) &&
        onlyGoesOn(messages[at]!.words, [asked, ...(going?.names ?? [])]) &&
        messages.slice(0, at).some((m) => sectionNamedIn(m.words, label))) ||
      (going !== undefined && stillEntering(turn, messages, at, label, labels, going, asked)),
  };
}

/**
 * The questions a reply to Rahat's last message answers: none, unless the last sentence of it that ends with "?", with
 * the items of a list straight after it ("Which Sweta do you mean?" then "- Sweta Rao (roll 4) in 4-B"), offers a child
 * (`offers`) or points back ("Shall I mark him absent?", "Is he absent today?", "Or Vinay Rao (roll 3)?"); then every
 * question of the message, so a child asked about in each of two questions is offered twice over and a "yes" picks
 * neither ("Did you mean Vinay Kumar (roll 8)? Did you mean Vinay Rao (roll 3)?"; the fourth reading of #1636). A
 * sentence that asks nothing ("Vinay Kumar was absent yesterday.") is not one, nor a list before the question, and an
 * earlier question is not answered when the last asks something else ("Was Vinay Kumar (roll 8) away yesterday? Shall
 * I mark today's attendance for 4-A?"; the third reading of #1636).
 */
function questionsIn(rahatAsked: string, offers: (q: string) => boolean): string[][] {
  const asks: string[][] = [];
  let underQuestion = false;
  for (const line of rahatAsked.split("\n")) {
    if (line.trim() === "") continue;
    if (/^\s*(?:[-*•]|\d+[.)])\s+/.test(line)) {
      if (underQuestion) asks.at(-1)!.push(line.trim());
      continue;
    }
    const sentences = line.split(/(?<=[.!?\u0964])\s+/).map((q) => q.trim()).filter(Boolean);
    asks.push(...sentences.filter((q) => q.endsWith("?")).map((q) => [q]));
    underQuestion = sentences.at(-1)?.endsWith("?") ?? false;
  }
  const last = asks.at(-1) ?? [];
  return last.some(offers) || pointsBack(last[0] ?? "") ? asks : [];
}

/** Whether the question Rahat ended its last message with names this Section and none other of `labels`. */
function askedAboutAlone(rahatAsked: string | null | undefined, label: string, labels: readonly string[]): boolean {
  const last = (rahatAsked ?? "").trim().split(/(?<=[.!?\u0964])\s+|\n+/).at(-1)?.trim() ?? "";
  if (!last.endsWith("?") || !sectionNamedIn(last, label) || !tokens(last).some((w) => ASKS_FOR_CHILDREN.has(w)) || looksOrSends(tokens(last))) return false;
  return labels.every((other) => squash(other) === squash(label) || !sectionNamedIn(last, other));
}

/**
 * Words that only say yes, and those that may stand beside them ("yes please", "haan ji", "yes, that one", "Yes,
 * that's right", "Yes ma'am"), written without their apostrophes.
 */
const YES = new Set(["yes", "yeah", "yep", "yup", "ya", "haan", "han", "haa", "ha", "ji", "hanji", "correct", "right", "exactly", "sure", "ok", "okay", "हाँ", "हां", "हा", "जी"]);
const BESIDE_YES = new Set(["please", "sir", "maam", "madam", "that", "thats", "one", "him", "her", "he", "she", "it", "its", "is", "the", "same", "do", "thanks", "thank", "you", "rahat"]);

/**
 * What Rahat's last question offered: the children of `children` it named by their whole name, as it writes them ("Did
 * you mean Vinay Kumar (roll 8)?"), and whether it offered anyone besides them, by a roll none of them has or by an
 * "or" ("Or Vinay Rao (roll 3) of 4-B?" while only 4-A's children are known). A name in a sentence that asks nothing
 * ("Vinay Kumar (roll 8) was absent yesterday.") is not offered, so a "yes" to the question after it never picks that
 * child (the second reading of #1636).
 */
export type Offer = { children: RosterChild[]; others: boolean };
const NO_OFFER: Offer = { children: [], others: false };
const ROLL_IN_QUESTION = /(?:\broll|रोल)\s*(?:no\.?|number|नंबर)?\s*(\d+)/giu;
export function offeredBy(rahatAsked: string | null | undefined, children: readonly RosterChild[]): Offer {
  if (!rahatAsked) return NO_OFFER;
  const holds = (q: string, c: RosterChild) => tokens(c.name).length > 0 && ` ${tokens(q).join(" ")} `.includes(` ${tokens(c.name).join(" ")} `);
  const groups = questionsIn(rahatAsked, (q) => children.some((c) => holds(q, c)));
  const asks = groups.flat();
  const offered = children.filter((c) => asks.some((q) => holds(q, c)));
  const rolls = asks.flatMap((q) => [...q.matchAll(ROLL_IN_QUESTION)].map((m) => m[1]!));
  // An earlier question, with its list, that names none of these children and does not point back asks about someone
  // else: "Did you mean Vinay Rao of 4-B? Did you mean Vinay Kumar?" while only 4-A's are read (part 56's reading of #1744).
  const someoneElse = groups.slice(0, -1).some((g) => !g.some((q) => children.some((c) => holds(q, c))) && !pointsBack(g[0] ?? ""));
  const others = rolls.some((r) => !offered.some((c) => c.rollNo === r)) || asks.some((q) => tokens(q).some((w) => w === "or" || w === "या")) || someoneElse;
  return { children: offered, others };
}

/**
 * Words that may stand beside a roll number the person gives as their answer ("roll 4", "the one with roll 4", "yes,
 * roll 4 is absent"), never one that turns it down ("Not roll 4, the other one", "no, roll 4 is wrong", "roll 4 नहीं",
 * "It isn't roll 4"); the builder's check of #1733's pull request and part 56's second reading of #1744.
 */
const TURNS_DOWN = new Set(["no", "not", "nahi", "except", "but", "isnt", "wasnt", "नहीं"].map((w) => w.normalize("NFC")));
const BESIDE_ROLL = new Set(
  [...YES, ...GOING_ON, ...["the", "one", "with", "that", "thats", "it", "its", "रोल", "नंबर", "वाला", "वाली", "वाले"]].map((w) => w.normalize("NFC")).filter((w) => !TURNS_DOWN.has(w)),
);

/**
 * The child the person's last message picks out of those Rahat just offered (the review of #1636): the one offered,
 * when Rahat offered no one else and they only said yes to it, maybe with words of the child's own name ("yes,
 * Vinay"); or, when Rahat asks by a roll number the person gave as their answer in that message, the one offered with
 * that roll ("roll 4" after "Shweta Mehta (roll 1) of 4-A or Sweta Rao (roll 4) of 4-B?"), though another Section has
 * a roll 4 too. A roll they did not say, or turned down ("Not roll 4, the other one"), picks nobody, though Rahat's
 * question listed it (the second reading of #1636; the builder's check of #1733's pull request). `offer` is read over
 * every child the person could mean, before a Section they named narrows them, so a "yes" to two children, one of
 * them in another Section, picks neither.
 */
export function answerTo(turn: ToolTurn, asked: string, offer: Offer): RosterChild | null {
  const offered = offer.children;
  if (offered.length === 0) return null;
  const last = messagesOf(turn).at(-1)!;
  const said = tokens(last.words.replace(/['\u2018\u2019`]/g, ""));
  if (offered.length === 1 && !offer.others) {
    const own = new Set(namingWords(offered[0]!.name));
    if (said.some((w) => YES.has(w)) && said.every((w) => YES.has(w) || BESIDE_YES.has(w) || own.has(w))) return offered[0]!;
  }
  const roll = ROLL_ASKED.exec(asked.trim())?.[1];
  const answer = tokens(last.words.replace(/['\u2018\u2019`]/g, "").replace(/\broll\s*no\b\.?/giu, "roll"));
  if (!answer.every((w) => /^\p{N}+$/u.test(w) || BESIDE_ROLL.has(w))) return null;
  if (roll !== undefined && numbersSaid(last.words).includes(roll)) {
    const hit = matchChild(offered, asked);
    if ("found" in hit) return hit.found;
  }
  // The roll the person gave, when Rahat passed a name for it: the one child offered with that roll, if the name passed
  // is that child's or a slip of it ("Sweta Rao" or "Sweta" for "roll 4"; part 56's reading of #1744).
  const rolls = numbersSaid(last.words);
  const byRoll = rolls.length === 1 ? offered.filter((c) => c.rollNo === rolls[0]) : [];
  if (roll === undefined && byRoll.length === 1) {
    const own = namingWords(byRoll[0]!.name);
    const passed = namingWords(asked);
    if (passed.length > 0 && passed.every((w) => own.includes(w) || (LETTERS.test(w) && own.some((o) => LETTERS.test(o) && softSlip(nameKey(w), nameKey(o)))))) return byRoll[0]!;
  }
  return null;
}

export function registerTools(ctx: StaffToolContext, reads: RegisterReads = REAL_REGISTER_READS): AnyRahatTool[] {
  let access: ReturnType<RegisterReads["access"]> | null = null;
  const reach = () => (access ??= reads.access(ctx));

  /** Why a register someone covers today is refused for another day: they took it on for today alone. */
  const coverOnlyToday = (label: string, doing: "mark" | "read") =>
    `This person doesn't normally take ${label}'s attendance. They said they'd take ${label}'s register today on a colleague's request, so they can ${doing} today's (${ctx.today}) and no other day's.`;

  /**
   * Every child the person could mean by a name on a register card (the
   * coordinator, 22 December 2026, for #1550): this Section's, and those of
   * each other Section whose register they take that day (today's covered
   * ones too), so "Sweta" is not taken for Shweta Mehta of 4-A while a Sweta
   * Rao is in 4-B. Null, this Section's alone, when they asked from one of its
   * pages or take no other; a name said with the Section is judged over the
   * Section's children alone (nameInChat).
   */
  async function childrenTheyMayMean(
    section: SectionRef,
    day: string,
    roster: readonly RosterChild[],
  ): Promise<{ children: RosterChild[]; sectionOf: Map<string, string> } | null> {
    if (onPageOf(ctx, [section.id])) return null;
    const { takes, coversToday: covering } = await reach();
    const others = [...new Set([...takes, ...(day === ctx.today ? covering : [])])].filter((id) => id !== section.id);
    if (others.length === 0) return null;
    const labelOf = new Map((await ctx.sections()).map((s) => [s.id, s.label] as const));
    const rosters = await Promise.all(others.filter((id) => labelOf.has(id)).map(async (id) => ({ label: labelOf.get(id)!, children: await reads.roster(ctx, id, day, day) })));
    const sectionOf = new Map(roster.map((c) => [c.id, section.label] as const));
    const children = [...roster];
    for (const r of rosters) {
      for (const c of r.children) {
        if (sectionOf.has(c.id)) continue;
        sectionOf.set(c.id, r.label);
        children.push(c);
      }
    }
    return children.length === roster.length ? null : { children, sectionOf };
  }

  /**
   * The Section the model named, if the person reads its attendance from
   * `from` to `to`; or what to hand back instead. Someone covering a
   * register today reads that register for today alone (#735), as the
   * database lets them.
   */
  async function readable(asked: string, from: string, to: string): Promise<{ section: SectionRef } | { output: unknown; line: string }> {
    const sections = await ctx.sections();
    const found = findSection(sections, asked);
    if (!found) return noSuchSection(sections, asked);
    const { reads: may, coversToday: covering } = await reach();
    if (may !== "all" && !may.has(found.id)) {
      if (!covering.has(found.id)) {
        return { output: { notAllowed: `This person does not see ${found.label}'s attendance.` }, line: "Not their Section's attendance" };
      }
      if (from !== ctx.today || to !== ctx.today) {
        return { output: { notAllowed: coverOnlyToday(found.label, "read") }, line: "Today's register only" };
      }
    }
    return { section: found };
  }

  const sectionAttendance: RahatTool<{ section: string; from: string; to: string; child: string | null }> = {
    name: "section_attendance",
    does: "read",
    description:
      `One Section's attendance register over one day or a stretch of days (from and to the same day for one day). For one day: whether each child is present, absent or on leave, or not marked yet, with the day's totals, and toldOnLeave, the children whose family told the school ahead (or that morning) that they are away that day and whom the register has not marked present, which answers "Who is away today?" even before the register is marked; why they are away is on each child's own page, under Leave, for those who may read it. For a stretch: each child's days present, absent and on leave, with the dates they were absent or on leave, and how many days the register was taken (over ${TAKEN_ON_SPAN} days or fewer, also which days). Give a child (name, roll number or admission number) to read that child only.`,
    input: z.object({
      section: z.string().trim().min(1).max(40).describe('The Section\'s label as the school writes it, such as "4-A"'),
      from: z.iso.date().describe("The first day, YYYY-MM-DD"),
      to: z.iso.date().describe("The last day, YYYY-MM-DD; the same as from for one day"),
      child: z.string().trim().min(1).max(80).nullable().describe("One child of the Section, or null for every child"),
    }),
    async run({ section, from, to, child }, _signal, turn) {
      if (to < from) return { output: { notRead: "The last day comes before the first." }, line: "Days the wrong way round" };
      if (daysIn(from, to) > REGISTER_SPAN) return { output: { notRead: `Ask for at most ${REGISTER_SPAN} days at a time.` }, line: "Too many days" };
      if (from > ctx.today) return { output: { notRead: `Attendance is taken on the day; ${from} has not come yet (today is ${ctx.today}).` }, line: "Days still to come" };
      const upTo = to > ctx.today ? ctx.today : to;
      const where = await readable(section, from, upTo);
      if (!("section" in where)) return where;
      const label = where.section.label;

      let roster = await reads.roster(ctx, where.section.id, from, upTo);
      if (child) {
        // A name typed counts as typed, as on the cards: "Riya" typed reads Riya Kaur beside a Ria (#1550).
        const m = matchChild(roster, child, turn ? nameInChat(turn, child).how : { typed: null });
        if ("none" in m) return { output: { notFound: `No child called "${child}" was in ${label} then.` }, line: "No such child" };
        if ("several" in m) {
          const askWhich =
            m.several.length > 1 ? `More than one child in ${label} matches "${child}".` : `No child in ${label} is called "${child}"; this child's name is close to it but another name.`;
          return { output: { askWhich, children: m.several.map(named) }, line: m.several.length > 1 ? "Several children match" : "Name not clear" };
        }
        roster = [m.found];
      }
      const marks = await reads.marks(ctx, where.section.id, from, upTo);
      const mine = new Set(roster.map((c) => c.id));

      if (from === upTo) {
        const told = new Set(await reads.toldOnLeave(ctx, where.section.id, from));
        const statusOf = new Map(marks.map((m) => [m.studentId, m.status] as const));
        const counts = countDay(roster.map((c) => statusOf.get(c.id) ?? null));
        return {
          output: {
            section: label,
            day: from,
            totals: { present: counts.present, absent: counts.absent, onLeave: counts.onLeave, notMarkedYet: counts.notMarked, children: counts.total },
            children: roster.map((c) => ({ name: c.name, rollNo: c.rollNo, attendance: statusOf.has(c.id) ? STATUS_WORDS[statusOf.get(c.id)!] : "Not marked yet" })),
            // Told by the family (or recorded for a parent who phoned), and not marked present: a child who came
            // in after all is not away, so the answer to "Who is away today?" never names them.
            toldOnLeave: roster.filter((c) => told.has(c.id) && statusOf.get(c.id) !== "present").map((c) => c.name),
          },
          line: `${label} on ${from}: ${counts.absent} absent, ${counts.notMarked} not marked`,
        };
      }

      const byChild = new Map<string, DayMark[]>();
      for (const m of marks) if (mine.has(m.studentId)) byChild.set(m.studentId, [...(byChild.get(m.studentId) ?? []), m]);
      const taken = [...new Set(marks.map((m) => m.day))].sort();
      const daysTaken = taken.length;
      const sorted = (list: DayMark[]) => list.map((m) => m.day).sort();
      return {
        output: {
          section: label,
          from,
          to: upTo,
          daysTaken,
          ...(daysIn(from, upTo) <= TAKEN_ON_SPAN ? { takenOn: taken } : {}),
          children: roster.map((c) => {
            const list = byChild.get(c.id) ?? [];
            const absent = list.filter((m) => m.status === "absent");
            const leave = list.filter((m) => m.status === "approved_leave" || m.status === "medical_leave");
            return {
              name: c.name,
              rollNo: c.rollNo,
              present: list.filter((m) => m.status === "present").length,
              absent: absent.length,
              absentOn: sorted(absent),
              onLeave: leave.length,
              leaveOn: leave.sort((a, b) => (a.day < b.day ? -1 : 1)).map((m) => ({ day: m.day, kind: STATUS_WORDS[m.status] })),
            };
          }),
        },
        line: `${label}, ${from} to ${upTo}: ${daysTaken} days taken`,
      };
    },
  };

  const schoolAttendance: RahatTool<{ day: string }> = {
    name: "school_attendance",
    does: "read",
    description:
      "The whole school's attendance on one day, Section by Section: how many children are present, absent, on leave and not marked yet in each Section the person sees, with the school's totals.",
    input: z.object({ day: z.iso.date().describe("The day, YYYY-MM-DD") }),
    async run({ day }) {
      if (day > ctx.today) return { output: { notRead: `Attendance is taken on the day; ${day} has not come yet (today is ${ctx.today}).` }, line: "A day still to come" };
      const [sections, { reads: may }, school] = await Promise.all([ctx.sections(), reach(), reads.schoolDay(ctx, day)]);
      const shown = sections.filter((s) => may === "all" || may.has(s.id));
      if (shown.length === 0) return { output: { notAllowed: "This person does not see any Section's attendance." }, line: "No attendance to read" };
      const statusOf = new Map(school.marks.map((m) => [`${m.sectionId}|${m.studentId}`, m.status] as const));
      const rows = shown.map((s) => {
        const children = [...new Set(school.placed.filter((p) => p.sectionId === s.id).map((p) => p.studentId))];
        const c = countDay(children.map((id) => statusOf.get(`${s.id}|${id}`) ?? null));
        return { section: s.label, present: c.present, absent: c.absent, onLeave: c.onLeave, notMarkedYet: c.notMarked, children: c.total };
      });
      const sum = (k: "present" | "absent" | "onLeave" | "notMarkedYet" | "children") => rows.reduce((n, r) => n + r[k], 0);
      return {
        output: { day, sections: rows, totals: { present: sum("present"), absent: sum("absent"), onLeave: sum("onLeave"), notMarkedYet: sum("notMarkedYet"), children: sum("children") } },
        line: `${day}: ${sum("absent")} absent in ${rows.length} Sections`,
      };
    },
  };

  type MarkAsk = { section: string; day: string; children: { child: string; status: AttendanceStatus }[] };
  const Status = z.enum(ATTENDANCE_STATUSES);

  const markRegister: RahatTool<MarkAsk> = {
    name: REGISTER_TOOL,
    does: "draft",
    description:
      "Proposes one day's attendance in one Section's register, as a card: each child the person named and whether they are present, absent, approved_leave or medical_leave. Name each child as the person did: name, first name, roll number or admission number. Put on the card only the children the person named, one or many: the rest of the Section stays as it is, so never say every child must be named. The school's rule is that a teacher calls each child's name, so there is no marking a whole Section or \"everyone else\" at once; say so when asked. Only today and the six days before it can be marked. It writes nothing: the person sees the register on a card and presses Approve, Edit or Decline. When it answers that a name matches more than one child, or none, ask the person which child they mean. Speak of this as the register or attendance, never as marks, which are a test's.",
    // The run of NextGen's bank on 7 November 2026 heard "Every child is named"
    // as "a day's register needs all of 4-B's children named", which has been
    // untrue since #638: the card holds only the children the person named.
    // The model takes its words from here: told of "marks", it called a
    // day's attendance "the marks for 8-A" in the browser check of 5 November
    // 2026, though a school's marks are a test's. So the field is "children".
    input: z.object({
      section: z.string().trim().min(1).max(40).describe('The Section\'s label as the school writes it, such as "4-A"'),
      day: z.iso.date().describe("The day, YYYY-MM-DD"),
      children: z
        .array(z.object({ child: z.string().trim().min(1).max(80).describe("The child as the person named them"), status: Status }))
        .max(REGISTER_MAX)
        .describe("Each child the person named, and whether they are present, absent or on leave"),
    }),
    async run({ section, day, children }, _signal, turn) {
      if (day > ctx.today) return { output: { notProposed: `Attendance is taken on the day; ${day} has not come yet (today is ${ctx.today}).` }, line: "A day still to come" };
      if (!isChangeable(day, ctx.today)) {
        return { output: { notProposed: `Only today and the six days before it can be marked (from ${addDays(ctx.today, -6)}). Older days can't be changed.` }, line: "The day is locked" };
      }
      if (children.length === 0) return { output: { notProposed: "Name each child and whether they are present, absent or on leave: a teacher calls each child's name, so no Section is marked all at once." }, line: "Nothing to propose" };
      const sections = await ctx.sections();
      const found = findSection(sections, section);
      if (!found) return noSuchSection(sections, section);
      const { takes, coversToday: covering } = await reach();
      if (!takes.has(found.id)) {
        if (!covering.has(found.id)) {
          return { output: { notProposed: `This person does not take ${found.label}'s attendance, so its register can't be marked for them.` }, line: "Not their register" };
        }
        // Covering it today (#718): today's register, and no other day's.
        if (day !== ctx.today) return { output: { notProposed: coverOnlyToday(found.label, "mark") }, line: "Today's register only" };
      }

      const roster = await reads.roster(ctx, found.id, day, day);
      // In a chat, a name is judged over every child the person could mean (#1550), not this Section's alone, unless
      // they named the Section with it; and by the message it came in, typed or spoken (the review of #1636).
      const pool = turn ? await childrenTheyMayMean(found, day, roster) : null;
      const offered = turn ? offeredBy(turn.rahatAsked, pool?.children ?? roster) : null;
      const inSection = new Set(roster.map((c) => c.id));
      const unclear: { asked: string; children?: string[] }[] = [];
      let wideUnclear = false;
      const asked = new Map<string, { child: RosterChild; status: AttendanceStatus }>();
      const picked: PickedChild[] = [];
      for (const m of children) {
        const inChat = turn ? nameInChat(turn, m.child, sections.map((s) => s.label), { entering: ENTERS.attendance, names: (pool?.children ?? roster).map((c) => c.name) }) : null;
        const how: HowNamed = inChat?.how ?? { typed: null };
        const wide = pool !== null && inChat !== null && !inChat.sectionNamed(found.label) ? pool : null;
        const among = wide?.children ?? roster;
        const where = (c: RosterChild) => (wide ? `${named(c)} in ${wide.sectionOf.get(c.id)}` : named(c));
        const hit = matchChild(among, m.child, how);
        // The child the person's answer to Rahat's own offer picks ("yes", "roll 4"), when the name fits it.
        // Read over every child they could mean (`offered`), so a "yes" to two children, one in another Section, picks neither.
        const answer = turn && offered ? answerTo(turn, m.child, offered) : null;
        if ("found" in hit && inSection.has(hit.found.id)) {
          asked.set(hit.found.id, { child: hit.found, status: m.status });
          picked.push({ asked: m.child, child: hit.found, among, typed: how.typed ?? null, answered: answer?.id === hit.found.id });
          continue;
        }
        // The child this Section's list alone would give first, then the others the name fits.
        const here = wide ? matchChild(roster, m.child, how) : null;
        const fits = [
          ...(here && "found" in here ? [here.found] : here && "several" in here ? here.several : []),
          ...("found" in hit ? [hit.found] : "several" in hit ? hit.several : []),
        ].filter((c, i, all) => all.findIndex((o) => o.id === c.id) === i);
        if (answer && inSection.has(answer.id) && fits.some((c) => c.id === answer.id)) {
          asked.set(answer.id, { child: answer, status: m.status });
          picked.push({ asked: m.child, child: answer, among, typed: how.typed ?? null, answered: true });
          continue;
        }
        if (wide) wideUnclear = true;
        unclear.push(fits.length > 0 ? { asked: m.child, children: fits.map(where) } : { asked: m.child });
      }
      if (unclear.length > 0) {
        const of =
          pool && wideUnclear ? `among the children of the Sections whose register this person takes (${[...new Set(pool.sectionOf.values())].join(", ")})` : `of ${found.label}`;
        return {
          output: { notProposed: `Some names do not pick out one child ${of} on ${day}. Ask the person which child they mean.`, unclear },
          line: "Some names are not clear",
        };
      }
      if (turn) {
        const notNamed = namedByNobody(turn.heard, picked, roster, asked.size === roster.length, null, lastMessage(turn));
        if (notNamed.length > 0) {
          return {
            output: {
              notProposed: `Only children the person named in this chat go on the register card: a teacher calls each child's name, so no Section is marked from its list. Ask the person to name each child, as they would call the register, and say whether each is present, absent or on leave.`,
              notNamedByThem: notNamed,
            },
            line: "Not named by the person",
          };
        }
      }

      const now = new Map((await reads.marks(ctx, found.id, day, day)).map((m) => [m.studentId, m.status] as const));
      const already = [...asked.values()].filter((a) => now.get(a.child.id) === a.status);
      const proposal = {
        sectionId: found.id,
        section: found.label,
        day,
        marks: roster
          .filter((c) => asked.has(c.id) && now.get(c.id) !== asked.get(c.id)!.status)
          .map((c) => ({ studentId: c.id, name: c.name, rollNo: c.rollNo, status: asked.get(c.id)!.status, was: now.get(c.id) ?? null })),
      };
      const alreadyWords = already.map((a) => `${a.child.name}: ${STATUS_WORDS[a.status]}`);
      if (proposal.marks.length === 0) {
        return { output: { notProposed: "The register already shows this attendance, so there is nothing to change.", already: alreadyWords }, line: "Already marked" };
      }
      const checked = RegisterMarks.safeParse(proposal);
      if (!checked.success) return { output: { notProposed: "This attendance could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: { waiting: CARD_WAITING, children: proposal.marks.length, ...(alreadyWords.length > 0 ? { alreadyMarkedSo: alreadyWords } : {}) },
        line: `Card waiting: ${proposal.marks.length} ${proposal.marks.length === 1 ? "child" : "children"} in ${found.label}`,
        card: { tool: REGISTER_TOOL, title: registerTitle(found.label), proposal: checked.data, cannotUndo: false },
      };
    },
  };

  return [markRegister, schoolAttendance, sectionAttendance];
}
