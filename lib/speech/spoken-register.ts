/**
 * Reading the attendance a teacher speaks over a Section's register ("Aarav
 * present, Sakshi absent, Riya on leave"), kept out of the screen so a test
 * can read it: the voice plan's register, called child by child (V5). The
 * speech service turns speech into text; this file turns that text into
 * (child, status) pairs for the register's rows, and every pair is then saved
 * by the same `markAttendance` a tap uses, so a spoken mark meets the same
 * checks.
 *
 * THE ONE RULE THAT MATTERS: a status is never put against the wrong child.
 * A name is matched by the spoken-marks reader's `matchChild` under its
 * stricter rule ("strict": spellings smoothed, surname first or last, a
 * one-letter near miss only on longer names and only when one child fits);
 * a name that fits two children, or none, marks nobody and the screen asks.
 * The marks sheet takes more of the speech service's slips ("Savik" for
 * Souvik), but the register saves each mark the moment it is heard and a
 * family sees an absence at once, so it takes none of them (the
 * coordinator, 22 December 2026, on #1586).
 *
 * Each child is named (docs/school-architecture.md: there is no "mark
 * everyone present", a teacher calls each child's name). So "all present",
 * "rest present" and the like mark nobody and are reported for the screen to
 * say so, and a bare "present" with no name marks nobody either, except
 * straight after a correction ("Riya absent, no, present"), when it is the
 * corrected child's. A bare status can also mean the register is read status
 * first ("Absent: Riya and Harsh. Present: Sakshi"), so from then on the
 * children named between two statuses are marked only when the two are the
 * same, and asked about otherwise (`statusFirst` in the dictation).
 * A roll number names a child as well ("roll number 5 present", "roll
 * numbers 5 and 8 present", "No. 5 present", "5 present"), since a register
 * is often called by number.
 * "Aarav and Riya absent" marks both, as two children named, and so does
 * "17, 21 absent". A pause the speech service writes inside a name (a comma)
 * does not split it, so "Sharma, Aarav" stays one child. How long a status
 * holds, said straight after it ("on leave for two days"), is left out.
 * "Late" after a name ("Harsh late", "Harsh came late") saves nothing for
 * that child, since Rahat has no late mark (docs/school-architecture.md, "A
 * school's own attendance marks"): it is reported for the screen to say so,
 * and the child after it is read as usual (the coordinator, 26 December
 * 2026). A "present" straight after it ("Harsh late, present") is that
 * child's and saves nothing; a "late" with no name before it ("Late: Harsh
 * and Riya") is read as a status said first, so the names after it are asked
 * about and never marked (the review of #2000).
 *
 * The statuses are the register's four: present, absent, approved leave ("on
 * leave", "leave") and medical leave ("medical leave", "sick leave", "sick").
 * "No", "sorry", "wrong", "undo" and "scratch that" take back what was just
 * heard, every child of it when several were named together.
 *
 * Pure: no Supabase, no React.
 */

import type { AttendanceStatus } from "@/lib/attendance/register";
import { COMMON_WORDS, MORE_COMMON_WORDS } from "./common-words";
import { everydayWord } from "./everyday-words";
import { matchChild, nameKey, nameWordsOf, numberAt, PAUSE, undoAt, wordsWithStops, type ChildMatch } from "./spoken-marks";

/** A row of the register, in its order (by roll number). */
export type RegisterChild = { studentId: string; name: string; rollNo: string | null };

/** One thing the teacher said over the register. */
export type SpokenCall =
  | {
      kind: "status";
      /** The words as heard, for "Heard: aarav absent". */
      heard: string;
      match: ChildMatch;
      status: AttendanceStatus;
      /** True when no name was said and the child is the one whose status was just taken back. */
      byCorrection?: boolean;
    }
  | {
      kind: "undo";
      heard: string;
      /**
       * The children whose status to take back: one, or each named together
       * ("Aarav and Riya absent, undo"). None when nothing was saved, or when
       * the latest thing heard was only a question.
       */
      studentIds: string[];
      /**
       * True when the latest thing heard is a question still showing ("Which
       * Aarav?", a name not on the register, "all present"): the screen
       * clears it as well. A question from earlier stays.
       */
      clearsQuestion: boolean;
    }
  /** "All present", "the rest are present": a whole class is never marked at once. */
  | { kind: "everyone"; heard: string }
  | { kind: "unclear"; heard: string }
  /**
   * A child said late ("Harsh late"): Rahat has no late mark, so nothing is
   * saved and the screen says so. `heard` is the words before "late" that may
   * name a child, or the name of the child whose status was just taken back
   * ("Riya absent, no, late"), and the late ones. `heading` when no name came
   * before it ("Late: Harsh and Riya"): the names after it may be late or have
   * the next status, so they are asked about as after a status said first.
   */
  | { kind: "late"; heard: string; heading?: true }
  /**
   * Children named after a status said before any name ("Absent: Riya and
   * Harsh. Present: ..."), then a different status: they may be either's, so
   * nobody is marked and the screen asks. `heard` is the names and the status
   * after them.
   */
  | { kind: "order"; heard: string };

/**
 * Where a spoken register stands between one stretch of speech and the
 * next; the screen keeps it and passes it back. It starts as
 * `NEW_REGISTER_DICTATION`.
 */
export type RegisterDictation = {
  /** Each status this dictation saved that still stands, newest last, as the children marked together. For "undo". */
  saved: string[][];
  /** True while the latest thing heard is a question still showing (a name that fits two children or none, "all present"): "undo" then clears it. */
  open: boolean;
  /**
   * True when the newest entry of `saved` came from the latest thing heard.
   * With `open`, those children were named beside the question ("Harsh and
   * Aarav absent", two Aaravs), so "undo" takes them back with it.
   */
  lastSaved: boolean;
  /** True when the stretch before ended on a status or on words Rahat could not place, so a "no" opening this one takes it back. */
  lastWasCall: boolean;
  /**
   * The children whose status was just taken back: a bare status straight
   * after the correction is theirs. An empty list when what was taken back
   * named no single child, so the bare status after it is asked about.
   */
  redo: string[] | null;
  /**
   * Set once a status is said with no name before it ("Absent: Riya and
   * Harsh"): the register may be read status first, so the names heard after
   * a status may be its or the next one's. `status` is the latest status; the
   * next one marks the names before it only when it is the same, and asks
   * otherwise (an `order` call). `asked` is the children that question named,
   * until the next status: said again with that status, they are the
   * teacher's answer, name first, and reading status first ends. Any other
   * status in between (the same speech said again, "Absent: Riya and Harsh")
   * clears it, so a repeat is never taken for an answer. Otherwise only taking back the status that
   * started it ends it (`justStarted` while that status is the latest thing
   * heard), since the words alone never show that the teacher has gone back
   * to the name first.
   */
  statusFirst: { status: AttendanceStatus | "late"; asked: string[]; justStarted: boolean } | null;
  /**
   * Set when the stretch before ended on a late line: how late said at the
   * start of this one ("Harsh late by" | "5, Riya absent") belongs to it and
   * is never a roll number. "by" and "for" when it ended on that word, with
   * how late still to come.
   */
  afterLate: "late" | "by" | "for" | null;
  /**
   * True once a status word was taken as the late child's ("Harsh late,
   * present") or a "late" as how a child came ("Harsh present, late"), until
   * the next status: names after it whose status comes only after a pause
   * ("Harsh late, present, Meera. Absent, Riya") may have been that word's
   * list, so they are asked about, never saved.
   */
  taken: boolean;
};

export const NEW_REGISTER_DICTATION: RegisterDictation = { saved: [], open: false, lastSaved: false, lastWasCall: false, redo: null, statusFirst: null, afterLate: null, taken: false };

export type SpokenRegisterReading = {
  calls: SpokenCall[];
  /**
   * A name still waiting for its status at the end of the text ("... Riya").
   * The speech service may finish a stretch between a name and its status,
   * so the screen puts this in front of the next stretch.
   */
  leftover: string;
  dictation: RegisterDictation;
  /** True when a "present" was taken as the child's of the late line just before it ("Harsh late, present"): words for the register that save nothing. */
  presentForLate: boolean;
};

/**
 * The statuses as they are said, longest first so "on medical leave" is not
 * read as "medical" after a name "on". Words are as `words` gives them: lower
 * case, hyphens as spaces.
 */
const STATUS_WORDS: readonly { said: readonly string[]; status: AttendanceStatus }[] = [
  { said: ["on", "medical", "leave"], status: "medical_leave" },
  { said: ["on", "sick", "leave"], status: "medical_leave" },
  { said: ["on", "approved", "leave"], status: "approved_leave" },
  { said: ["medical", "leave"], status: "medical_leave" },
  { said: ["sick", "leave"], status: "medical_leave" },
  { said: ["approved", "leave"], status: "approved_leave" },
  { said: ["not", "present"], status: "absent" },
  { said: ["on", "leave"], status: "approved_leave" },
  { said: ["medical"], status: "medical_leave" },
  { said: ["sick"], status: "medical_leave" },
  { said: ["leave"], status: "approved_leave" },
  { said: ["present"], status: "present" },
  { said: ["absent"], status: "absent" },
];

/** The status said at position i, and how many words it takes; null when none starts there. */
function statusAt(ws: readonly string[], i: number): { status: AttendanceStatus; length: number } | null {
  for (const s of STATUS_WORDS) {
    if (s.said.every((w, k) => ws[i + k] === w)) return { status: s.status, length: s.said.length };
  }
  return null;
}

/**
 * Words a teacher says around a name and its status that are part of
 * neither. "No", "sorry" and "wrong" take back a status only straight after
 * one; anywhere else ("Sorry, Riya absent") they are left out like these.
 */
const FILLER = new Set(["is", "was", "are", "um", "umm", "uh", "er", "okay", "ok", "so", "now", "the", "today", "also", "too", "then", "next", "sir", "maam", "madam", "no", "sorry", "wrong", "number", "numbers"]);

/** "Roll number 8", "roll numbers 8 and 19": said before a roll number, one child or several. */
const NUMBER_WORDS = new Set(["number", "numbers"]);

/** Words said just before "late" that belong to it: "came late", "has come late". */
const LATE_LEADS = new Set(["came", "come", "comes", "coming", "arrived", "has", "had"]);
const LATE_TIME_WORDS = new Set(["minute", "minutes", "min", "mins", "hour", "hours"]);

/**
 * How many words "ten minutes" or "half an hour" at position i takes, or 0:
 * how late. A number counts only straight before its word of time, so the
 * roll number in "12 half an hour late" or "12 10 minutes late" stays the
 * child's.
 */
function minutesAt(ws: string[], i: number): number {
  let j = i;
  while (j < ws.length && j <= i + 4) {
    if (LATE_TIME_WORDS.has(ws[j])) return j > i ? j + 1 - i : 0;
    const n = numberAt(ws, j);
    if (n) return LATE_TIME_WORDS.has(ws[n.end]) ? n.end + 1 - i : 0;
    if (DURATION_WORDS.has(ws[j])) j++;
    else return 0;
  }
  return 0;
}

/**
 * How many words a "late" at position i takes, with how late before or after
 * it ("came late" is 2, "ten minutes late" 3, "late by ten minutes" 4, "late
 * ten minutes" 3, "late for 10 minutes" 4, "late by 5" 3, "late again" 2), or
 * 0. A pause inside it is part of it; a word of a child's name never is, nor
 * a bare number before it ("12 late" is roll 12).
 */
function lateAt(ws: string[], i: number, nameWords: ReadonlySet<string>, stops: readonly boolean[]): number {
  let j = i;
  for (let steps = 0; steps < 4 && j < ws.length && ws[j] !== "late"; steps++) {
    // A full stop ends what was said, so the words before it are not how late.
    if (ws[j] === PAUSE && stops[j]) return 0;
    if (LATE_LEADS.has(ws[j]) || ws[j] === PAUSE) j++;
    else {
      const m = minutesAt(ws, j);
      if (m === 0) return 0;
      j += m;
    }
  }
  if (ws[j] !== "late") return 0;
  let end = howLate(ws, j + 1, "late");
  // "Harsh late by" at the end of a piece: the "by" waits for how late in the next one.
  if ((ws[end] === "by" || ws[end] === "for") && ws.slice(end + 1).every((w) => w === PAUSE)) end++;
  return ws.slice(i, end).some((w) => nameWords.has(nameKey(w))) ? 0 : end - i;
}

/**
 * Where how late, said at position i after a "late" (or after its "by" or
 * "for", in the stretch before), ends: "again", "by ten minutes", "for 10
 * minutes", "ten minutes", "by 5". At i itself when none is said there.
 */
function howLate(ws: string[], i: number, after: "late" | "by" | "for"): number {
  if (after === "late" && ws[i] === "again") return i + 1;
  const by = after === "late" && (ws[i] === "by" || ws[i] === "for") ? ws[i] : after === "late" ? null : after;
  const at = after === "late" && by ? i + 1 : i;
  const m = minutesAt(ws, at);
  if (m > 0) return at + m;
  const n = by === "by" ? numberAt(ws, at) : null;
  return n ? n.end : i;
}

/**
 * Words said in the room about being late that the lists of everyday words
 * leave out ("the van is stuck", "I'm a bit late"). None is a name.
 */
const LATE_TALK = new Set(["im", "ive", "were", "bit", "van", "rain", "raining", "jam", "stuck", "auto", "rickshaw", "cab", "car", "train", "metro", "heavy", "lot", "slightly"]);

/**
 * Whether the words before a "late" that name no child are talk in the room
 * ("the bus is running late"): no roll number, no word of a child's name, and
 * every word an everyday one. Anything else may be a child the page misheard
 * ("Rohan late") or named with more words ("Harsh is running late"), so it
 * gets the late line rather than vanish.
 */
function talkBeforeLate(parts: Part[], nameWords: ReadonlySet<string>): boolean {
  const everyday = (w: string) => COMMON_WORDS.has(w) || MORE_COMMON_WORDS.has(w) || everydayWord(w) || LATE_TALK.has(w) || EVERYONE.has(w);
  return parts.every((p) => p.rollNo === null && p.name.every((w) => !nameWords.has(nameKey(w)) && everyday(w)));
}

/** Words that, said alone before a status, mean a whole class or what is left of it: never marked at once. */
const EVERYONE = new Set(["all", "everyone", "everybody", "rest", "remaining", "whole", "class", "others", "other", "else", "of", "them", "children", "students"]);

/**
 * How long, or since when, a status holds, said straight after it ("on leave
 * for two days", "absent since Monday"): part of no child's name. Only a short
 * phrase that ends on a word of time counts, so a name after a status is never
 * swallowed.
 */
const DURATION_STARTS = new Set(["for", "till", "until", "since", "from"]);
const DURATION_WORDS = new Set(["a", "an", "the", "next", "this", "last", "whole", "half", "couple", "few", "of"]);
const TIME_WORDS = new Set(["day", "days", "week", "weeks", "month", "months", "today", "tomorrow", "yesterday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]);

/** How many words a duration at position i takes ("for two days" is 3), or 0. */
function durationAt(ws: string[], i: number): number {
  if (!DURATION_STARTS.has(ws[i])) return 0;
  let j = i + 1;
  while (j < ws.length && j <= i + 5) {
    if (TIME_WORDS.has(ws[j])) return j + 1 - i;
    const n = numberAt(ws, j);
    if (n) j = n.end;
    else if (DURATION_WORDS.has(ws[j])) j++;
    else return 0;
  }
  return 0;
}

/** A child named so far: their name's words and roll number, and the words as heard. */
type Part = { name: string[]; rollNo: number | null; heard: string[] };

const emptyPart = (): Part => ({ name: [], rollNo: null, heard: [] });
const isEmpty = (p: Part) => p.name.length === 0 && p.rollNo === null;

/** A status heard in this stretch that still stands: where its calls start, the dictation before it, the children it placed, and whether it asked anything. */
type Heard = { from: number; before: RegisterDictation; placed: string[]; open: boolean };

/**
 * The statuses in a stretch of speech, each with the child it points to, and
 * where the spoken register stands afterwards. `children` are the register's
 * rows.
 */
export function readSpokenRegister(
  transcript: string,
  children: readonly RegisterChild[],
  dictation: RegisterDictation = NEW_REGISTER_DICTATION,
  /** Where a new piece of speech starts in the transcript, in words, when the words before it were left over from the piece before. */
  pieceStart = -1,
): SpokenRegisterReading {
  // "No. 8" is the speech service writing "number eight", never a "no" that takes something back.
  const { ws, stops, colons } = wordsWithStops(transcript.replace(/\bno\.\s*(?=\d)/gi, "number "));
  const kids = [...children];
  // The words of the children's names: a name word is never read as a roll number.
  const nameWords = new Set(kids.flatMap((c) => nameWordsOf(c.name)));
  const calls: SpokenCall[] = [];
  let d = dictation;
  let presentForLate = false;
  // Whether the latest thing heard, here or in the stretch before, was a
  // status or words that could not be placed: a "no" straight after either
  // takes it back.
  let afterACall = d.lastWasCall;
  // The latest thing heard, while no full stop has come since: a late line
  // about a child, a status for a child, or a status taken back. A "present"
  // straight after a late line is that child's, a "late" straight after a
  // status is how that child came, and a "late" straight after a take-back
  // is the corrected child's. After a full stop, or in the next piece of
  // speech, each may start the names after it ("Harsh late. Present:
  // Meera"), so it is read as said before them: a question, never a status.
  let latest: "late" | "status" | "undo" | null = null;
  // True when a full stop has come since the latest word of a name waiting
  // for its status: a "late" there may start the names after it too.
  let stopSinceName = false;
  // True when a pause, a comma too, has come since the latest word of a name.
  let pauseSinceName = false;
  // Where the latest late line ended, so the next piece keeps how late out of the names.
  let lateEnd = -1;
  let taken = d.taken;
  // The statuses heard in this stretch that still stand, newest last.
  const heard: Heard[] = [];
  // The children named before the status: "Aarav and Riya absent" has two.
  let done: Part[] = [];
  let part = emptyPart();
  const pending = () => !isEmpty(part) || done.some((p) => !isEmpty(p));
  const reset = () => {
    done = [];
    part = emptyPart();
  };
  // A second roll number before the status names the next child: "17, 21 absent".
  const nextIfNumbered = () => {
    if (part.rollNo === null) return;
    done.push(part);
    part = emptyPart();
  };
  const rollNumber = (from: number, n: { value: number; end: number }) => {
    stopSinceName = false;
    pauseSinceName = false;
    nextIfNumbered();
    part.rollNo = n.value;
    part.heard.push(...ws.slice(from, n.end));
    return n.end;
  };

  // Takes back the latest thing heard, all of it when several children were named together.
  const takeBack = (said: string) => {
    afterACall = false;
    const last = heard.pop();
    if (last?.open) {
      // Heard in this stretch and asked about, wholly or in part ("Harsh and
      // Aarav absent", two Aaravs): drop all of it, so neither the question
      // nor the children placed beside it reach the screen.
      calls.splice(last.from);
      d = { ...last.before, redo: [] };
      return;
    }
    if (last) {
      calls.push({ kind: "undo", heard: said, studentIds: last.placed, clearsQuestion: false });
      d = { ...last.before, redo: last.placed };
      return;
    }
    if (d.open) {
      // A question still showing from the stretch before, with the children
      // named beside it. When it was the status that started reading status
      // first, that ends with it.
      const placed = d.lastSaved ? (d.saved.at(-1) ?? []) : [];
      calls.push({ kind: "undo", heard: said, studentIds: placed, clearsQuestion: true });
      const statusFirst = d.statusFirst?.justStarted ? null : d.statusFirst;
      d = { ...d, saved: d.lastSaved ? d.saved.slice(0, -1) : d.saved, open: false, lastSaved: false, redo: [], statusFirst };
      return;
    }
    const undone = d.saved.at(-1);
    calls.push({ kind: "undo", heard: said, studentIds: undone ?? [], clearsQuestion: false });
    d = undone ? { ...d, saved: d.saved.slice(0, -1), lastSaved: false, redo: undone } : { ...d, redo: null };
  };

  // True when what was said ends at j: a full stop, a comma, the end of the
  // speech, never a colon or a name straight after it ("present Kabir" is a
  // status said before the names).
  const endsAt = (j: number) => j >= ws.length || (ws[j] === PAUSE && !colons[j]);

  let i = 0;
  if (d.afterLate) {
    // "Harsh late by" | "5, Riya absent": how late, carried on from the stretch before.
    let j = 0;
    while (ws[j] === PAUSE) j++;
    let end = howLate(ws, j, d.afterLate);
    if (end === j && d.afterLate === "late" && LATE_TIME_WORDS.has(ws[j])) end = j + 1;
    if (end > j) {
      i = end;
      lateEnd = end;
    }
  }
  while (i < ws.length) {
    // The gap between two pieces of speech is a pause too.
    if (i === pieceStart) pauseSinceName = true;
    if (ws[i] === PAUSE) {
      if (stops[i]) {
        latest = null;
        stopSinceName = true;
      }
      pauseSinceName = true;
      i++;
      continue;
    }

    const undo = undoAt(ws, i);
    if (undo > 0) {
      takeBack(ws.slice(i, i + undo).join(" "));
      latest = d.redo && d.redo.length > 0 ? "undo" : null;
      reset();
      i += undo;
      continue;
    }

    // "Diya absent, no, Riya absent": a "no" straight after a status takes it back.
    if ((ws[i] === "no" || ws[i] === "sorry" || ws[i] === "wrong") && !pending() && afterACall) {
      takeBack(ws[i]);
      latest = d.redo && d.redo.length > 0 ? "undo" : null;
      i++;
      continue;
    }

    // "Roll number 8", "roll numbers 8 and 19", "roll no 8", "number 8".
    if (ws[i] === "roll" || ws[i] === "role" || NUMBER_WORDS.has(ws[i])) {
      const at = !NUMBER_WORDS.has(ws[i]) && (NUMBER_WORDS.has(ws[i + 1]) || ws[i + 1] === "no") ? i + 2 : i + 1;
      const n = numberAt(ws, at);
      if (n && Number.isInteger(n.value)) {
        i = rollNumber(i, n);
        continue;
      }
    }

    const status = statusAt(ws, i);
    if (status) {
      const statusWords = ws.slice(i, i + status.length).join(" ");
      const parts = [...done, part].filter((p) => !isEmpty(p));
      if (parts.length === 0 && latest === "late" && status.status === "present" && endsAt(i + status.length + durationAt(ws, i + status.length))) {
        // "Harsh late, present": the teacher saying Harsh is in, late. The
        // late line already says nothing was saved for Harsh, so this status
        // is theirs too: nothing is saved, and it starts no reading status
        // first. Only straight after the line, with a comma or nothing
        // between, and with a pause or the end after it: after a full stop it
        // may start the names after it ("Harsh late. Present: Meera"), as it
        // may with a colon or a name straight after it ("Harsh late, present:
        // Meera", "Harsh late, present Meera"), and any other status may
        // anywhere ("Harsh late, absent: Sakshi and Riya"), so those are read
        // as usual.
        latest = null;
        presentForLate = true;
        taken = true;
        i += status.length;
        i += durationAt(ws, i);
        continue;
      }
      const before = d;
      const from = calls.length;
      const placed: string[] = [];
      let open = false;
      // The children an order question asks about, and whether this status answered one.
      let asked: string[] | null = null;
      let answered = false;
      if (parts.length === 0 && d.redo && d.redo.length > 0) {
        // No name, straight after a correction: the children whose status was just taken back.
        for (const studentId of d.redo) {
          calls.push({ kind: "status", heard: statusWords, match: { kind: "one", studentId }, status: status.status, byCorrection: true });
          placed.push(studentId);
        }
      } else if (parts.length === 0) {
        // No name: nobody is marked.
        calls.push({ kind: "unclear", heard: statusWords });
        open = true;
      } else {
        const named = parts.map((p) => {
          const said = [...p.heard, statusWords].join(" ");
          const everyone = p.rollNo === null && p.name.every((w) => EVERYONE.has(w));
          return { said, match: everyone ? null : matchChild({ words: p.name, rollNo: p.rollNo }, kids, "strict") };
        });
        const first = d.statusFirst;
        // Only children Rahat has just asked about, said again with a status:
        // the teacher is answering, name first.
        const answers = first !== null && named.every((n) => n.match?.kind === "one" && first.asked.includes(n.match.studentId));
        // "Harsh late, present, Meera. Absent, Riya" (or with commas only):
        // that "present" was taken as Harsh's, but it may have been Meera's,
        // said before her,
        // and this status the one said before Riya. Nobody is marked; the
        // screen asks, and the names after it are read as after a status
        // said first.
        const takenList = taken && pauseSinceName && !answers;
        if (takenList || (first && first.status !== status.status && !answers)) {
          // Named after one status and before a different one, once a status
          // came before any name: "Absent: Riya and Harsh. Present: Sakshi"
          // gives Riya and Harsh absent, "Riya and Harsh present" gives them
          // present, and the words cannot tell which was meant. Nobody is
          // marked; the screen asks.
          calls.push({ kind: "order", heard: [parts.map((p) => p.heard.join(" ")).join(" and "), statusWords].join(" ") });
          asked = named.flatMap((n) => (n.match?.kind === "one" ? [n.match.studentId] : []));
          open = true;
        } else {
          for (const n of named) {
            const call: SpokenCall = n.match ? { kind: "status", heard: n.said, match: n.match, status: status.status } : { kind: "everyone", heard: n.said };
            calls.push(call);
            if (call.kind === "status" && call.match.kind === "one") placed.push(call.match.studentId);
            else open = true;
          }
          if (answers) answered = true;
        }
      }
      // A status with no name (and not a correction) starts reading status
      // first. Once started, every status is the one the names after it may
      // belong to, until the teacher answers a question about the order with
      // the very next status.
      const bare = parts.length === 0 && placed.length === 0;
      const statusFirst = answered
        ? null
        : d.statusFirst || (taken && asked)
          ? { status: status.status, asked: asked ?? [], justStarted: false }
          : bare
            ? { status: status.status, asked: [], justStarted: true }
            : null;
      d = { ...d, saved: placed.length > 0 ? [...d.saved, placed] : d.saved, open, lastSaved: placed.length > 0, redo: null, statusFirst };
      heard.push({ from, before, placed, open });
      afterACall = true;
      latest = calls.slice(from).some((c) => c.kind === "status") ? "status" : null;
      stopSinceName = false;
      pauseSinceName = false;
      taken = false;
      reset();
      i += status.length;
      i += durationAt(ws, i);
      continue;
    }

    // "Harsh late. Riya absent": Rahat has no late mark, so nothing is
    // saved for Harsh and the screen says so, and Riya is read as usual.
    // Words before "late" are dropped without a word only when they are talk
    // in the room ("the bus is running late"); any that could name a child,
    // a misheard name or a roll number included, go into the line. In a
    // register read status first, every name waiting for the next status
    // goes into the line, so none is marked and each is named there. A "no"
    // or "undo" straight after takes the line back, as it does a question.
    const late = lateAt(ws, i, nameWords, stops);
    if (late > 0) {
      const parts = [...done, part].filter((p) => !isEmpty(p));
      const lateWords = ws.slice(i, i + late).filter((w) => w !== PAUSE);
      const lateLine = (heardAs: string, heading: boolean) => {
        heard.push({ from: calls.length, before: d, placed: [], open: true });
        calls.push(heading ? { kind: "late", heard: heardAs, heading: true } : { kind: "late", heard: heardAs });
        afterACall = true;
      };
      // "Late: Harsh and Riya": a status said before the names. The names
      // after it may be late or have the next status, so they are asked
      // about, as after a status said first, and nothing is saved for them.
      const before = (heardAs: string) => {
        lateLine(heardAs, true);
        const statusFirst = d.statusFirst
          ? { ...d.statusFirst, status: "late" as const, asked: [], justStarted: false }
          : { status: "late" as const, asked: [], justStarted: true };
        d = { ...d, open: true, lastSaved: false, redo: null, statusFirst };
      };
      const said = latest;
      latest = null;
      // "Late:" with a colon says the names after it are the late ones.
      const listed = colons[i + late] === true;
      if (parts.length === 0 && d.redo && d.redo.length > 0 && said === "undo") {
        // "Riya absent, no, late": the child whose status was just taken
        // back is the one said late, as a status there would be theirs.
        const names = d.redo.map((id) => kids.find((c) => c.studentId === id)?.name.toLowerCase() ?? id);
        lateLine([names.join(" and "), ...lateWords].join(" "), false);
        const statusFirst = d.statusFirst ? { ...d.statusFirst, status: "late" as const, justStarted: false } : null;
        d = { ...d, open: true, lastSaved: false, redo: null, statusFirst };
        latest = "late";
      } else if (parts.length === 0 && said === "status" && endsAt(i + late)) {
        taken = true;
        // "Harsh present, late", "Harsh present, late by ten minutes": how
        // the child just named came, so the status stands. After a full stop,
        // or with a colon or a name straight after it, it is said before the
        // names ("Harsh present. Late: Riya", "Harsh present, late: Riya",
        // "Harsh present, late Riya").
      } else if (parts.length === 0) {
        before(lateWords.join(" "));
      } else if (talkBeforeLate(parts, nameWords)) {
        // Talk in the room, dropped without a word. A "late" after it and a
        // full stop starts the names after it ("Quiet please. Late: Sakshi").
        if (stopSinceName) before(lateWords.join(" "));
        else afterACall = false;
      } else if (stopSinceName || listed || (taken && pauseSinceName)) {
        // "Harsh. Late: Riya. Absent: Diya", "Harsh, late: Riya", and after
        // a taken status "Kabir late, present, Harsh, late Riya": the line
        // names Harsh, and the names after it are asked about, as after a
        // "Late:" said first.
        before([parts.map((p) => p.heard.join(" ")).join(" and "), ...lateWords].join(" "));
      } else {
        lateLine([parts.map((p) => p.heard.join(" ")).join(" and "), ...lateWords].join(" "), false);
        // Not the status that started reading status first, so taking this
        // line back leaves that reading on; the names after it may be late
        // too, so they are asked about before the next status.
        const statusFirst = d.statusFirst ? { ...d.statusFirst, status: "late" as const, justStarted: false } : null;
        d = { ...d, open: true, lastSaved: false, redo: null, statusFirst };
        latest = "late";
      }
      stopSinceName = false;
      pauseSinceName = false;
      if (said !== "status") taken = false;
      reset();
      i += late;
      lateEnd = i;
      continue;
    }

    // "Aarav and Riya absent": "and" starts the next child's name.
    if (ws[i] === "and") {
      if (!isEmpty(part)) {
        done.push(part);
        part = emptyPart();
      }
      i++;
      continue;
    }

    // A number that is not a name's word is a roll number: "5 present", "Aarav 5 present".
    if (!nameWords.has(nameKey(ws[i]))) {
      const n = numberAt(ws, i);
      if (n && Number.isInteger(n.value)) {
        i = rollNumber(i, n);
        continue;
      }
    }

    if (!FILLER.has(ws[i])) {
      part.name.push(ws[i]);
      part.heard.push(ws[i]);
      d = { ...d, redo: null };
      stopSinceName = false;
      pauseSinceName = false;
    }
    i++;
  }

  // A stretch that ends on "and" ("Harsh and") keeps it, so the name in the next stretch joins them as two children.
  const left = [...done, part].filter((p) => !isEmpty(p));
  const leftover = left.map((p) => p.heard.join(" ")).join(" and ") + (left.length > 0 && isEmpty(part) ? " and" : "");
  // Ended on a late line: how late said at the start of the next stretch is part of it.
  const lastLate = lateEnd > 0 && ws.slice(lateEnd).every((w) => w === PAUSE) ? ws[lateEnd - 1] : null;
  const afterLate = lastLate === null ? null : lastLate === "by" || lastLate === "for" ? lastLate : "late";
  return { calls, leftover, dictation: { ...d, lastWasCall: afterACall, afterLate, taken }, presentForLate };
}

/**
 * The spoken register once the teacher's answer to "Which Aarav?" is saved
 * for this child: kept for "undo". The screen calls it, as it calls
 * `markSaved` on the mark sheet.
 */
export function statusSaved(d: RegisterDictation, studentId: string): RegisterDictation {
  return { ...d, saved: [...d.saved, [studentId]], open: false, lastSaved: true, redo: null };
}
