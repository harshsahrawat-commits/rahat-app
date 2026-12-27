/**
 * What the words of one spoken piece do on a Section's register (voice V5,
 * docs/voice.md, "Speak the register"): the screen's half of the spoken
 * register reader (lib/speech/spoken-register.ts), kept out of the screen so
 * a test can read it, as lib/speech/speak-marks.ts is for the mark sheet.
 *
 * Each piece's words arrive on their own, cut at the teacher's pauses, so a
 * name can end one piece and its status start the next ("... Riya" |
 * "absent"): the name left over is put in front of the next piece's words.
 * Words left over that were only talk in the room must not spoil the next
 * name, so when the joined words name no child, none of the left-over words
 * is a word of any child's name or a roll number, and the piece's own words
 * name one, the piece is read on its own. A status is never put against the
 * wrong child, so a bare status read on its own that way never counts.
 *
 * It also says whether the words were for the register: a status for a
 * child, a question about one (which child, or which status when the
 * register is read status first), "all present" (answered, never marked), a
 * child said late (Rahat has no late mark, so the screen says so) or "undo". Talk in the room that names no child is not, so it does not keep
 * the microphone listening (lib/speech/listen.ts, QUIET_STOP_MS).
 *
 * Pure: no React, no Supabase.
 */
import { matchChild, numberAt, words as wordsOf } from "./spoken-marks";
import {
  NEW_REGISTER_DICTATION,
  readSpokenRegister,
  statusSaved,
  type RegisterChild,
  type RegisterDictation,
  type SpokenCall,
} from "./spoken-register";

export type RegisterVoice = { dictation: RegisterDictation; leftover: string };

export const NEW_REGISTER_VOICE: RegisterVoice = { dictation: NEW_REGISTER_DICTATION, leftover: "" };

export type HeardOnRegister = {
  voice: RegisterVoice;
  calls: SpokenCall[];
  /** True when the words were for the register; false for talk that names no child on it. */
  used: boolean;
};

/** One piece's words read over the register's rows (in roll-number order), from where the dictation stands. */
export function hearOnRegister(voice: RegisterVoice, words: string, children: readonly RegisterChild[]): HeardOnRegister {
  let reading = voice.leftover
    ? readSpokenRegister(`${voice.leftover} ${words}`, children, voice.dictation, wordsOf(voice.leftover).length)
    : readSpokenRegister(words, children, voice.dictation);
  const first = reading.calls[0];
  if (voice.leftover && onlyTalk(voice.leftover, children)) {
    // Only when the piece itself names a child who fits: "Harsh" | "Kaur
    // absent" must not become Riya Kaur's absence, and "17" | "Riya absent"
    // keeps the roll number. Nor a bare status read on its own, which would
    // be the corrected child's. A "late" at the piece's start is read on its
    // own too: after a child's name ("quiet please" | "Harsh late") the late
    // line names the child and not the talk, and said before any name
    // ("quiet please" | "Late: Sakshi. Absent: Riya") it may start the names
    // after it, as after a full stop, so they are asked about rather than
    // saved with the next status (the second reading of #2000).
    const alone = readSpokenRegister(words, children, voice.dictation);
    const own = alone.calls[0];
    const named = own?.kind === "status" && own.match.kind !== "none" && !own.byCorrection;
    if ((namesNoChild(first) && named) || own?.kind === "late") reading = alone;
  }
  const used =
    reading.presentForLate ||
    reading.calls.some((c) => c.kind === "undo" || c.kind === "everyone" || c.kind === "order" || c.kind === "late" || (c.kind === "status" && c.match.kind !== "none"));
  return { voice: { dictation: reading.dictation, leftover: reading.leftover }, calls: reading.calls, used };
}

function namesNoChild(call: SpokenCall | undefined): boolean {
  return call?.kind === "status" && call.match.kind === "none";
}

/** True when no word left over could be part of a child's name or a roll number, so it was talk in the room. */
function onlyTalk(leftover: string, children: readonly RegisterChild[]): boolean {
  const ws = wordsOf(leftover);
  return ws.every((w, i) => w === "and" || (numberAt(ws, i) === null && matchChild({ words: [w], rollNo: null }, [...children], "strict").kind === "none"));
}

/**
 * The dictation once a spoken status turned out not to be saved (the register
 * refused it, or the connection failed): "undo" no longer takes it back.
 * `later` is how many of the child's spoken statuses came after it and still
 * stand, so the group naming the child that far from the end is the one.
 */
export function notSavedOnRegister(voice: RegisterVoice, studentId: string, later = 0): RegisterVoice {
  const saved = voice.dictation.saved;
  const naming = saved.flatMap((group, k) => (group.includes(studentId) ? [k] : []));
  const at = naming.at(-1 - later) ?? -1;
  if (at < 0) return voice;
  const group = saved[at].filter((id) => id !== studentId);
  const next = group.length > 0 ? saved.map((g, k) => (k === at ? group : g)) : saved.filter((_, k) => k !== at);
  // The newest group gone, the newest left is not the one named beside a question still showing, so "undo" leaves it.
  const lastSaved = voice.dictation.lastSaved && !(group.length === 0 && at === saved.length - 1);
  return { ...voice, dictation: { ...voice.dictation, saved: next, lastSaved } };
}

/** The dictation once the teacher chose a child for "Which Aarav?": kept for "undo". */
export function pickedOnRegister(voice: RegisterVoice, studentId: string): RegisterVoice {
  return { ...voice, dictation: statusSaved(voice.dictation, studentId) };
}
