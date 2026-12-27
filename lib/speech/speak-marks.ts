/**
 * What the words of one spoken piece do on a test's mark sheet (voice V3,
 * docs/voice.md): the screen's half of the spoken-marks reader
 * (lib/speech/spoken-marks.ts), kept out of the screen so a test can read it.
 *
 * Each piece's words arrive on their own, cut at the teacher's pauses, so a
 * name can end one piece and its mark start the next ("... Harsh" | "forty-
 * two"): the name left over is put in front of the next piece's words. Words
 * left over that were only talk in the room ("... people in the hall") must
 * not spoil the next name, so when the joined words name no child, none of
 * the left-over words is a word of any child's name, and the piece's own
 * words name one, the piece is read on its own. Where the dictation stands
 * (roll order, the place, what "undo" takes back) is carried from piece to
 * piece, and checked against the rows as they stand, because the teacher can
 * type a mark between two pieces.
 *
 * It also says whether the words were for the sheet: a mark for a child, a
 * question about one, "undo" or "roll order". Talk in the room that names no
 * child on the sheet is not, so it does not keep the microphone listening
 * (lib/speech/listen.ts, QUIET_STOP_MS).
 *
 * Pure: no React, no Supabase.
 */
import { MAX_KEYTERMS } from "./door";
import { NEW_DICTATION, markSaved, matchChild, nextWithoutMark, readSpokenMarks, type Dictation, type SheetChild, type SpokenEntry } from "./spoken-marks";

export type SheetVoice = {
  dictation: Dictation;
  leftover: string;
  /** The children listed on the sheet when it was last looked at, so that roll order ends once one of them has left it. */
  listed: string[];
};

export const NEW_SHEET_VOICE: SheetVoice = { dictation: NEW_DICTATION, leftover: "", listed: [] };

/** The children the sheet lists: all but those whose marks someone else enters. */
function listedOn(children: SheetChild[]): string[] {
  return children.filter((c) => !c.elsewhere).map((c) => c.studentId);
}

/**
 * The names the speech service is told to expect on a mark sheet: the listed children's, then those of the children
 * whose marks someone else enters (#1672), only while there is room beside "Rahat". Past the limit every full name is
 * cut into words (lib/speech/sarvam.ts), so the others must never push the listed children over it.
 */
export function namesToHear(listed: readonly string[], leftOut: readonly string[]): string[] {
  return [...listed, ...leftOut.slice(0, Math.max(0, MAX_KEYTERMS - 1 - listed.length))];
}

export type HeardOnSheet = {
  voice: SheetVoice;
  entries: SpokenEntry[];
  /** True when the words were for the sheet; false for talk that names no child on it. */
  used: boolean;
};

/** One piece's words read over the sheet's rows (in the sheet's order), from where the dictation stands. */
export function hearOnSheet(voice: SheetVoice, words: string, children: SheetChild[], maxMarks: number): HeardOnSheet {
  const now = freshNext(voice, children);
  let reading = readSpokenMarks(now.leftover ? `${now.leftover} ${words}` : words, children, maxMarks, now.dictation);
  if (now.leftover && namesNoChild(reading.entries[0]) && !now.leftover.split(" ").some((w) => matchChild({ words: [w], rollNo: null }, children).kind !== "none")) {
    // Only when the piece itself says a name that fits, and nothing left over
    // could be part of a name ("Harsh" | "Kumar thirty" must not become Rohit
    // Kumar's thirty): a mark against the wrong child is the one thing this
    // must never do. Nor a bare mark read on its own, which could land on the
    // roll-order child.
    const alone = readSpokenMarks(words, children, maxMarks, now.dictation);
    const first = alone.entries[0];
    if (first?.kind === "mark" && first.match.kind !== "none" && !first.byRollOrder) reading = alone;
  }
  const used = reading.entries.some((e) => e.kind === "undo" || e.kind === "roll order" || (e.kind === "mark" && e.match.kind !== "none"));
  return { voice: { dictation: reading.dictation, leftover: reading.leftover, listed: listedOn(children) }, entries: reading.entries, used };
}

/**
 * The dictation with roll order's place moved on past a child who has a mark
 * by now, typed by hand since the place was set: roll order never changes a
 * mark already entered. Roll order ends once a child has left the sheet since
 * (left the class, or someone else enters the marks now): that paper may still
 * be in the teacher's pile, so a bare mark may be that child's and is asked
 * about, until she says "roll order" again and reads who is next. The same
 * voice when nothing changed.
 */
export function freshNext(voice: SheetVoice, children: SheetChild[]): SheetVoice {
  const d = voice.dictation;
  if (!d.rollOrder) return voice;
  const listed = listedOn(children);
  const left = (id: string | null) => id !== null && !listed.includes(id);
  if (voice.listed.some(left) || left(d.next)) return { ...voice, dictation: { ...d, rollOrder: false, next: null } };
  // Nobody left, so as many children means the same children.
  const now = listed.length === voice.listed.length ? voice : { ...voice, listed };
  const at = children.findIndex((c) => c.studentId === d.next);
  if (!children[at]?.hasMark) return now;
  return { ...now, dictation: { ...d, next: nextWithoutMark(children, at, d) } };
}

/**
 * The dictation once a spoken mark turned out not to be saved (the sheet
 * refused it, or the connection failed): "undo" no longer takes it back, and
 * if it was the latest, roll order's place goes back to where it was, so the
 * child is filled next again. `since` is how many marks were spoken for the
 * same child after it: those stand.
 */
export function notSavedOnSheet(voice: SheetVoice, studentId: string, since = 0): SheetVoice {
  const d = voice.dictation;
  const at = d.saved.flatMap((s, k) => (s.studentId === studentId ? [k] : [])).at(-1 - since);
  if (at === undefined) return voice;
  const latest = at === d.saved.length - 1;
  const next = latest && d.rollOrder ? (d.saved[at].nextBefore ?? d.next) : d.next;
  // Where the place was not known before that mark, it is not known now, whatever was said since.
  const held = d.held || d.saved[at].heldBefore;
  return { ...voice, dictation: { ...d, saved: d.saved.filter((_, k) => k !== at), next, held } };
}

/**
 * The voice when she presses "Speak marks" again: neither a name left hanging
 * nor the last whole number is joined to what she says now.
 */
export function pressedAgain(voice: SheetVoice): SheetVoice {
  return { ...voice, leftover: "", dictation: { ...voice.dictation, lastWhole: null } };
}

/** A mark whose name fits no child on the sheet. */
function namesNoChild(e: SpokenEntry | undefined): boolean {
  return e?.kind === "mark" && e.match.kind === "none";
}

/**
 * The dictation once the teacher has answered "Which Aarav?" by choosing a
 * child and that child's mark is saved: "undo" then takes it back, and in roll
 * order the place moves on as it would for a named mark. `latest` is false
 * when more was heard since the question: what she said since has put the place
 * where it is, known or not (`Dictation.held`), so her tap leaves it there,
 * and only steps past the child she tapped when the place was that child's.
 */
export function pickedOnSheet(voice: SheetVoice, children: SheetChild[], studentId: string, latest = true): SheetVoice {
  const before = voice.dictation;
  const saved = markSaved(before, children, studentId);
  // "Aarav twenty", the tap, "and a half": the half belongs to the mark she tapped for.
  const picked = latest && before.lastWhole !== null ? { ...saved, lastWhole: { ...before.lastWhole, studentId, saved: saved.saved.at(-1)! } } : saved;
  if (latest) return { ...voice, dictation: picked };
  return { ...voice, dictation: { ...picked, next: before.next === studentId ? picked.next : before.next, held: before.held } };
}
