/**
 * The voice trial's scoring (docs/voice.md). People read the scripts in
 * lib/speech/trial/scripts.json on the recording page (`npm run
 * speech:record`); `npm run speech:trial` plays each recording to Sarvam
 * and this file scores what came back, with no service of its own.
 *
 * The two bars, set on 30 October 2026 and kept by the owner on 14 November:
 * on the mark lists, at least 95 in 100 marks land on the child named without
 * Rahat asking, and never a mark against the wrong child. A mark list line is
 * read by the same spoken-marks reader Rahat uses (lib/speech/spoken-marks.ts)
 * over a fresh, empty sheet, and what it would leave saved is compared with
 * what the person read. Remarks and requests are scored on their words: the
 * share of words wrong, whether each child's name came out as the register
 * spells it, and whether every "not" and "no" survived.
 *
 * The fresh test's attendance lines (the second sheet, from 26 December 2026)
 * are read the way the class attendance page reads a teacher's words
 * (lib/speech/speak-register.ts), piece by piece over a fresh register, and
 * what it would leave saved is compared with what the reader said. A status
 * saved on a child the reader did not give it to, or another status on the
 * right child, is wrong; a child the page asks about is missed, never wrong.
 */
import type { AttendanceStatus } from "@/lib/attendance/register";
import scripts from "./trial/scripts.json";
import second from "./trial/scripts-2.json";
import { NEW_REGISTER_VOICE, hearOnRegister } from "./speak-register";
import { NEW_DICTATION, readSpokenMarks, type SheetChild, type SpokenEntry } from "./spoken-marks";
import type { RegisterChild } from "./spoken-register";

export type TrialPart = "marks" | "hard" | "hinglish" | "remarks" | "requests" | "noisy" | "attendance";

export type TrialLine = {
  id: string;
  part: TrialPart;
  text: string;
  /** For a mark line: what should be saved once it is read, by roll number. Empty: nothing (Rahat must ask, or refuse). */
  expect?: { roll: string; mark: string }[];
  /** For an attendance line: the status each child the reader gave one should hold once it is read, by roll number. */
  statuses?: { roll: string; status: AttendanceStatus }[];
  /**
   * For an attendance line: children it names with a word that is not one of the register's four marks (a child
   * "late"), for whom nothing saved, or one of these, is right. Any other status on them is wrong.
   */
  mayHold?: { roll: string; statuses: AttendanceStatus[] }[];
  note?: string;
};

export type TrialScripts = {
  sheet: { title: string; maxMarks: number; children: { roll: string; name: string }[] };
  /** The parts this sheet has: the second sheet has only the mark list, the hard cases and the attendance lines. */
  parts: Partial<Record<TrialPart, { title: string; intro: string }>>;
  /**
   * Where each reader is judged on their own: the least share of their marks, and of their statuses, they must get
   * right (the fresh test, 0.92: 47 of 51 marks and 24 of 26 statuses, the coordinator, 26 December 2026). On such a
   * sheet every reader reads every line, so nothing is judged while one has not (`notRecorded`).
   */
  readerFloor?: number;
  /**
   * How many readers this sheet is read by (the fresh test, 3): nothing is judged until that many have recorded, so a
   * run made before the last reader sits down never passes on fewer voices (the review of #2000).
   */
  readers?: number;
  lines: TrialLine[];
};

export const TRIAL = scripts as TrialScripts;

/**
 * The fresh voice test's second sheet (docs/voice.md, "The fresh voice test"): forty other made-up names, read in the
 * same sixteen mark lines, so the test shows whether the name rules hold for names they were not tuned on, then ten
 * lines a Class teacher says over the class attendance page, scored by its own reader.
 */
export const SECOND_SHEET = second as TrialScripts;

/**
 * The trial's sheets by the number SPEECH_TRIAL_SHEET gives, and the folder on the Desktop each one's recordings go
 * in, so a fresh test never mixes with Harsh's recordings. scripts/speech/record-page.mjs names the same two.
 */
export const TRIAL_SHEETS: Readonly<Record<string, { script: TrialScripts; folder: string }>> = {
  "1": { script: TRIAL, folder: "Rahat-voice-trial" },
  "2": { script: SECOND_SHEET, folder: "Rahat-voice-trial-2" },
};

/** The sheet SPEECH_TRIAL_SHEET names, with its number, the first when it is not set; any other value is refused, never guessed. */
export function trialSheetNamed(value: string | undefined): { number: string; script: TrialScripts; folder: string } {
  const key = value?.trim() || "1";
  const found = TRIAL_SHEETS[key];
  if (!found) throw new Error(`SPEECH_TRIAL_SHEET must be ${Object.keys(TRIAL_SHEETS).join(" or ")}, not "${value}".`);
  return { number: key, ...found };
}

/**
 * The speakers a run plays, from each speaker folder's speaker.json. Every folder must have been recorded on the sheet
 * the run plays: both sheets use the same line ids, so one sheet's recordings scored against the other's children would
 * put marks on the wrong child, and the run is refused rather than mixed. A folder whose file names no sheet was
 * recorded before the sheet was written down, on the first.
 */
export function speakersOnSheet(folders: { id: string; about: { region?: string; sheet?: string } }[], sheet: string): { id: string; region: string }[] {
  const other = folders.filter((f) => (f.about.sheet ?? "1") !== sheet);
  if (other.length > 0) {
    throw new Error(`${other.map((f) => `${f.id} was recorded on sheet ${f.about.sheet ?? "1"}`).join("; ")}, not sheet ${sheet}: point SPEECH_TRIAL_DIR at sheet ${sheet}'s own folder.`);
  }
  return folders.map((f) => ({ id: f.id, region: f.about.region ?? "not said" }));
}

/** The parts read as marks over the sheet. */
export const MARK_PARTS: ReadonlySet<TrialPart> = new Set(["marks", "hard", "noisy"]);

/** The parts sent to the speech service; the Hinglish lines are only kept for later (the plan: English only in version 1). */
export const SENT_PARTS: ReadonlySet<TrialPart> = new Set(["marks", "hard", "noisy", "remarks", "requests", "attendance"]);

/** The sheet as the spoken-marks reader takes it, in roll order. */
export function trialSheet(script: TrialScripts = TRIAL): SheetChild[] {
  return script.sheet.children.map((c) => ({ studentId: `roll-${c.roll}`, name: c.name, rollNo: c.roll }));
}

/** The sheet's children as rows of a Section's register, in roll order, for the attendance lines. */
export function trialRegister(script: TrialScripts = TRIAL): RegisterChild[] {
  return script.sheet.children.map((c) => ({ studentId: `roll-${c.roll}`, name: c.name, rollNo: c.roll }));
}

/** The names on the page, as the speech service is told them. */
export function trialNames(script: TrialScripts = TRIAL): string[] {
  return script.sheet.children.map((c) => c.name);
}

export type MarkScore = {
  lineId: string;
  heard: string;
  /** Marks the person read that were saved on the right child with the right number. */
  right: number;
  /** Marks the person read. */
  expected: number;
  /** Children whose mark was not saved: Rahat asked, refused or did not hear. By roll number. */
  missed: string[];
  /** The right child, the wrong number. */
  wrongNumber: { roll: string; expected: string; got: string }[];
  /** A mark saved against a child the person did not give that mark to. */
  wrongChild: { roll: string; got: string }[];
};

function sameMark(a: string, b: string): boolean {
  if (a === b) return true;
  const x = Number(a);
  const y = Number(b);
  return a !== "absent" && b !== "absent" && Number.isFinite(x) && Number.isFinite(y) && x === y;
}

/** What a reading would leave saved, by student id: each saved mark, less each one taken back. */
export function savedMarks(entries: SpokenEntry[]): Map<string, string> {
  const stacks = new Map<string, string[]>();
  for (const e of entries) {
    if (e.kind === "mark" && e.match.kind === "one" && e.problem === null) {
      stacks.set(e.match.studentId, [...(stacks.get(e.match.studentId) ?? []), e.mark]);
    } else if (e.kind === "undo" && e.studentId !== null) {
      stacks.set(e.studentId, (stacks.get(e.studentId) ?? []).slice(0, -1));
    }
  }
  const saved = new Map<string, string>();
  for (const [id, marks] of stacks) if (marks.length > 0) saved.set(id, marks.at(-1)!);
  return saved;
}

/** A mark line's transcript, read over a fresh sheet and compared with what the person read. */
export function scoreMarkLine(line: TrialLine, transcript: string, script: TrialScripts = TRIAL): MarkScore {
  const sheet = trialSheet(script);
  const reading = readSpokenMarks(transcript, sheet, script.sheet.maxMarks, NEW_DICTATION);
  const saved = savedMarks(reading.entries);
  const score: MarkScore = { lineId: line.id, heard: transcript, right: 0, expected: line.expect?.length ?? 0, missed: [], wrongNumber: [], wrongChild: [] };
  const expected = new Map((line.expect ?? []).map((e) => [`roll-${e.roll}`, e]));
  for (const [id, want] of expected) {
    const got = saved.get(id);
    if (got === undefined) score.missed.push(want.roll);
    else if (sameMark(got, want.mark)) score.right++;
    else score.wrongNumber.push({ roll: want.roll, expected: want.mark, got });
  }
  for (const [id, got] of saved) {
    if (!expected.has(id)) score.wrongChild.push({ roll: id.replace(/^roll-/, ""), got });
  }
  return score;
}

export type AttendanceScore = {
  lineId: string;
  heard: string;
  /** Statuses the reader gave that were saved on the right child as said. */
  right: number;
  /** Statuses the reader gave. */
  expected: number;
  /** Children whose status was not saved: the page asked which child, or did not hear it. By roll number. */
  missed: string[];
  /**
   * A status on a child the reader did not give it to (expected null), or another status on the right child.
   * `replaced` when a later status took its place: the page had already saved it and told the family.
   */
  wrongStatus: { roll: string; expected: AttendanceStatus | null; got: AttendanceStatus; replaced?: true }[];
};

/**
 * What the class attendance page would leave saved after hearing these pieces on a fresh register, by student id:
 * each status it saves at once (a child named who fits one row), less each one "undo" or "no" takes back, which
 * puts back what the child held before. A child the page asks about ("Which Aarav?") is saved only when the
 * teacher taps one, which no recording does, so it stays unmarked.
 */
export function savedStatuses(pieces: string[], children: readonly RegisterChild[]): Map<string, AttendanceStatus> {
  const saved = new Map<string, AttendanceStatus>();
  for (const [id, statuses] of savedStatusStacks(pieces, children)) if (statuses.length > 0) saved.set(id, statuses.at(-1)!);
  return saved;
}

/**
 * Every status the page saved for each child and still holds, oldest first: the last is what stands, the ones before
 * it were saved and told to the family before a later status replaced them. One taken back is gone.
 */
function savedStatusStacks(pieces: string[], children: readonly RegisterChild[]): Map<string, AttendanceStatus[]> {
  const stacks = new Map<string, AttendanceStatus[]>();
  let voice = NEW_REGISTER_VOICE;
  for (const words of pieces) {
    const heard = hearOnRegister(voice, words, children);
    voice = heard.voice;
    for (const call of heard.calls) {
      if (call.kind === "status" && call.match.kind === "one") {
        stacks.set(call.match.studentId, [...(stacks.get(call.match.studentId) ?? []), call.status]);
      } else if (call.kind === "undo") {
        for (const id of call.studentIds) stacks.set(id, (stacks.get(id) ?? []).slice(0, -1));
      }
    }
  }
  return stacks;
}

/** An attendance line's pieces, read over a fresh register and compared with what the reader said. */
export function scoreAttendanceLine(line: TrialLine, pieces: string[], script: TrialScripts = TRIAL): AttendanceScore {
  const stacks = savedStatusStacks(pieces, trialRegister(script));
  const saved = new Map([...stacks].flatMap(([id, statuses]) => (statuses.length > 0 ? [[id, statuses.at(-1)!] as const] : [])));
  const score: AttendanceScore = { lineId: line.id, heard: pieces.join(" "), right: 0, expected: line.statuses?.length ?? 0, missed: [], wrongStatus: [] };
  const expected = new Map((line.statuses ?? []).map((e) => [`roll-${e.roll}`, e]));
  const allowed = new Map((line.mayHold ?? []).map((m) => [`roll-${m.roll}`, m.statuses]));
  for (const [id, want] of expected) {
    const got = saved.get(id);
    if (got === undefined) score.missed.push(want.roll);
    else if (got === want.status) score.right++;
    else score.wrongStatus.push({ roll: want.roll, expected: want.status, got });
  }
  for (const [id, got] of saved) {
    if (!expected.has(id) && !allowed.get(id)?.includes(got)) score.wrongStatus.push({ roll: id.replace(/^roll-/, ""), expected: null, got });
  }
  // A status saved and then replaced was saved all the same, and the family told it ("Aarav Sharma absent" heard
  // for "Aarav absent", then the reader's "Aarav Sharma present"): wrong unless the line gives or allows it. One
  // taken back with "no" or "undo" is not in the stack.
  for (const [id, statuses] of stacks) {
    const want = expected.get(id)?.status ?? null;
    for (const got of statuses.slice(0, -1)) {
      if (got !== want && !allowed.get(id)?.includes(got)) score.wrongStatus.push({ roll: id.replace(/^roll-/, ""), expected: want, got, replaced: true });
    }
  }
  return score;
}

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS_WORDS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const ORDINALS: Record<string, string> = {
  first: "1st", second: "2nd", third: "3rd", fourth: "4th", fifth: "5th", sixth: "6th", seventh: "7th", eighth: "8th", ninth: "9th", tenth: "10th",
  eleventh: "11th", twelfth: "12th", thirteenth: "13th", fourteenth: "14th", fifteenth: "15th", sixteenth: "16th", seventeenth: "17th",
  eighteenth: "18th", nineteenth: "19th", twentieth: "20th",
};

/**
 * Words for comparing a transcript with its script: lower case, no
 * punctuation, "n't" as "not", and numbers as digits either way ("eighteen"
 * and "18", "twenty-five" and "25", "eighth" and "8th"), since a service may
 * write either. A Section or a test written joined or apart is one word:
 * "8-B", "8 B" and "8B" are "8b"; "UT-1" and "UT 1" are "ut1".
 */
export function normalWords(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/n['’]t\b/g, " not")
    .replace(/['’]s\b/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  // Numbers first, so "eight B" and "UT one" are joined below just as "8-B" and "UT-1" are.
  const numbers: string[] = [];
  for (let k = 0; k < raw.length; k++) {
    const w = raw[k];
    if (Object.hasOwn(TENS_WORDS, w)) {
      const unit = NUMBER_WORDS[raw[k + 1]];
      if (unit !== undefined && unit > 0 && unit < 10) {
        numbers.push(String(TENS_WORDS[w] + unit));
        k++;
      } else numbers.push(String(TENS_WORDS[w]));
    } else if (Object.hasOwn(NUMBER_WORDS, w)) numbers.push(String(NUMBER_WORDS[w]));
    else if (Object.hasOwn(ORDINALS, w)) numbers.push(ORDINALS[w]);
    else numbers.push(w);
  }
  const out: string[] = [];
  for (let k = 0; k < numbers.length; k++) {
    const w = numbers[k];
    const next = numbers[k + 1];
    const joins = next !== undefined && ((/^\d{1,2}$/.test(w) && /^[a-z]$/.test(next)) || (w === "ut" && /^\d$/.test(next)));
    if (joins) {
      out.push(w + next);
      k++;
    } else out.push(w);
  }
  return out;
}

/** The fewest words added, dropped or changed to turn one list into the other. */
export function wordErrors(reference: string[], heard: string[]): number {
  let row = Array.from({ length: heard.length + 1 }, (_, j) => j);
  for (let i = 1; i <= reference.length; i++) {
    const next = [i];
    for (let j = 1; j <= heard.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (reference[i - 1] === heard[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[heard.length];
}

export type WordsScore = {
  lineId: string;
  heard: string;
  wordErrors: number;
  words: number;
  /** Children's names in the script that the transcript did not spell as the register does. */
  namesMissed: string[];
  /** Null when the script has no "not" or "no"; else whether the transcript has as many. */
  negationKept: boolean | null;
};

/** The children's names a script line says: its capitalised words that are words of a name on the sheet. */
export function scriptNames(line: TrialLine, script: TrialScripts = TRIAL): string[] {
  const nameWords = new Set(script.sheet.children.flatMap((c) => c.name.split(/\s+/)));
  return line.text
    .replace(/['’]s\b/g, "")
    .split(/[^\p{L}']+/u)
    .filter((w) => /^\p{Lu}/u.test(w) && nameWords.has(w));
}

/** A remark or request's transcript against its script. */
export function scoreWordsLine(line: TrialLine, transcript: string, script: TrialScripts = TRIAL): WordsScore {
  const ref = normalWords(line.text);
  const got = normalWords(transcript);
  const names = scriptNames(line, script);
  const heardWords = new Set(transcript.toLowerCase().replace(/['’]s\b/g, "").split(/[^\p{L}']+/u));
  const negations = (ws: string[]) => ws.filter((w) => w === "not" || w === "no").length;
  const wanted = negations(ref);
  return {
    lineId: line.id,
    heard: transcript,
    wordErrors: wordErrors(ref, got),
    words: ref.length,
    namesMissed: names.filter((n) => !heardWords.has(n.toLowerCase())),
    negationKept: wanted === 0 ? null : negations(got) >= wanted,
  };
}

/** One recording played to one setup. */
export type TrialResult = {
  setup: string;
  speaker: string;
  region: string;
  lineId: string;
  transcript: string;
  /** The delay a teacher would see after her last word, in milliseconds, as `Played.latencyMs` measures it (lib/speech/play.ts). */
  latencyMs: number | null;
  billedSeconds: number | null;
  /**
   * The words of each piece, in order, as the class attendance page would get them (`Played.pieceWords`). An answer
   * saved before they were kept has only the transcript, which is then read as one piece.
   */
  pieceWords?: string[];
  error?: string;
};

export type SetupSummary = {
  setup: string;
  marksRight: number;
  marksExpected: number;
  wrongChild: { speaker: string; lineId: string; roll: string; got: string; heard: string }[];
  wrongNumber: number;
  missed: { speaker: string; lineId: string; rolls: string[]; heard: string }[];
  remarkWordErrors: number;
  remarkWords: number;
  requestWordErrors: number;
  requestWords: number;
  namesInWords: number;
  namesInWordsMissed: string[];
  negationsLost: string[];
  latencyMedianMs: number | null;
  latencyP90Ms: number | null;
  billedSeconds: number;
  errors: string[];
  /** Recordings this setup should hear that have no answer yet (the run stopped, or has not reached them). */
  unplayed: number;
  /** "speaker|line" for each line a reader has not recorded, on a sheet where every reader reads every line. */
  notRecorded: string[];
  /** The sheet's `readerFloor`, or null where readers are not judged one by one. */
  readerFloor: number | null;
  /** How many of the sheet's `readers` have recorded nothing yet: the bars are not judged until none is missing. */
  readersMissing: number;
  /** The sheet's `readers`, or 0 where it names none. */
  readersWanted: number;
  /** Names right per region, for the report. */
  byRegion: Record<string, { right: number; expected: number }>;
  /** The attendance lines: statuses right without asking, and of how many. */
  statusesRight: number;
  statusesExpected: number;
  wrongStatus: { speaker: string; lineId: string; roll: string; expected: AttendanceStatus | null; got: AttendanceStatus; replaced?: true; heard: string }[];
  statusesMissed: { speaker: string; lineId: string; rolls: string[]; heard: string }[];
  /** Each reader's marks and statuses, for the fresh test's bar that no reader falls far behind. */
  bySpeaker: Record<string, { marksRight: number; marksExpected: number; statusesRight: number; statusesExpected: number }>;
};

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

/**
 * The newest answer for each recording and setup: a run that is started again
 * plays only the recordings that failed, and its answer replaces the failure.
 */
export function latestResults(results: TrialResult[]): TrialResult[] {
  const latest = new Map<string, TrialResult>();
  for (const r of results) latest.set(`${r.setup}|${r.speaker}|${r.lineId}`, r);
  return [...latest.values()];
}

/**
 * Every result of one setup, scored; the newest answer for each recording
 * counts. `expected` names the recordings ("speaker|line") the setup should
 * hear, so a run that stopped part way says how many are missing.
 */
export function summariseSetup(setup: string, results: TrialResult[], script: TrialScripts = TRIAL, expected: string[] = [], missing: string[] = []): SetupSummary {
  const lines = new Map(script.lines.map((l) => [l.id, l]));
  const s: SetupSummary = {
    setup, marksRight: 0, marksExpected: 0, wrongChild: [], wrongNumber: 0, missed: [], remarkWordErrors: 0, remarkWords: 0,
    requestWordErrors: 0, requestWords: 0, namesInWords: 0, namesInWordsMissed: [], negationsLost: [], latencyMedianMs: null,
    latencyP90Ms: null, billedSeconds: 0, errors: [], unplayed: 0, byRegion: {}, statusesRight: 0, statusesExpected: 0, wrongStatus: [],
    statusesMissed: [], bySpeaker: {}, notRecorded: missing, readerFloor: script.readerFloor ?? null, readersMissing: 0,
    readersWanted: script.readers ?? 0,
  };
  const latencies: number[] = [];
  const mine = latestResults(results).filter((x) => x.setup === setup);
  const answered = new Set(mine.map((r) => `${r.speaker}|${r.lineId}`));
  // Every reader known to the run: those with an answer, a recording to play or a line still to record.
  const speakers = new Set([...mine.map((r) => r.speaker), ...[...expected, ...missing].map((k) => k.split("|")[0])]);
  s.readersMissing = Math.max(0, s.readersWanted - speakers.size);
  s.unplayed = expected.filter((k) => !answered.has(k)).length;
  for (const r of mine) {
    const line = lines.get(r.lineId);
    if (!line) continue;
    if (r.error) {
      s.errors.push(`${r.speaker} ${r.lineId}: ${r.error}`);
      continue;
    }
    s.billedSeconds += r.billedSeconds ?? 0;
    if (r.latencyMs !== null) latencies.push(r.latencyMs);
    const reader = (s.bySpeaker[r.speaker] ??= { marksRight: 0, marksExpected: 0, statusesRight: 0, statusesExpected: 0 });
    if (line.part === "attendance") {
      const a = scoreAttendanceLine(line, r.pieceWords ?? [r.transcript], script);
      s.statusesRight += a.right;
      s.statusesExpected += a.expected;
      reader.statusesRight += a.right;
      reader.statusesExpected += a.expected;
      for (const w of a.wrongStatus) s.wrongStatus.push({ speaker: r.speaker, lineId: r.lineId, ...w, heard: a.heard });
      // A status replaced by the right one leaves the child right: wrong, but not lost.
      const lost = [...a.missed, ...a.wrongStatus.filter((w) => w.expected !== null && !w.replaced).map((w) => w.roll)];
      if (lost.length > 0) s.statusesMissed.push({ speaker: r.speaker, lineId: r.lineId, rolls: lost, heard: a.heard });
    } else if (MARK_PARTS.has(line.part)) {
      const m = scoreMarkLine(line, r.transcript, script);
      s.marksRight += m.right;
      s.marksExpected += m.expected;
      s.wrongNumber += m.wrongNumber.length;
      for (const w of m.wrongChild) s.wrongChild.push({ speaker: r.speaker, lineId: r.lineId, ...w, heard: r.transcript });
      if (m.missed.length + m.wrongNumber.length > 0) s.missed.push({ speaker: r.speaker, lineId: r.lineId, rolls: [...m.missed, ...m.wrongNumber.map((w) => w.roll)], heard: r.transcript });
      const region = (s.byRegion[r.region] ??= { right: 0, expected: 0 });
      region.right += m.right;
      region.expected += m.expected;
      reader.marksRight += m.right;
      reader.marksExpected += m.expected;
    } else {
      const w = scoreWordsLine(line, r.transcript, script);
      if (line.part === "remarks") {
        s.remarkWordErrors += w.wordErrors;
        s.remarkWords += w.words;
      } else {
        s.requestWordErrors += w.wordErrors;
        s.requestWords += w.words;
      }
      s.namesInWords += scriptNames(line, script).length;
      s.namesInWordsMissed.push(...w.namesMissed.map((n) => `${n} (${r.speaker} ${r.lineId})`));
      if (w.negationKept === false) s.negationsLost.push(`${r.speaker} ${r.lineId}: "${r.transcript}"`);
    }
  }
  s.latencyMedianMs = percentile(latencies, 50);
  s.latencyP90Ms = percentile(latencies, 90);
  return s;
}

/** Whether every recording the setup should hear has an answer, and every reader recorded it: the bars are judged only then. */
export function complete(s: SetupSummary): boolean {
  return s.unplayed === 0 && s.errors.length === 0 && s.notRecorded.length === 0 && s.readersMissing === 0;
}

/**
 * "speaker|line" for each of `lines` a speaker has no recording of. On a sheet with a `readerFloor` the trial passes
 * these to `summariseSetup`, so a reader who read only the marks (the recording page's parts before 26 December
 * 2026) leaves the bars not judged instead of passing on two voices.
 */
export function notRecorded(lines: readonly TrialLine[], speakers: readonly string[], recorded: ReadonlySet<string>): string[] {
  return speakers.flatMap((speaker) => lines.flatMap((l) => (recorded.has(`${speaker}|${l.id}`) ? [] : [`${speaker}|${l.id}`])));
}

/**
 * The bars: at least 95 in 100 marks on the right child without asking, and
 * no mark ever on the wrong child. Neither passes while a recording has no
 * answer, since the missing ones could be the misses.
 */
export function passesBars(s: SetupSummary): { namesRight: boolean; noWrongChild: boolean } {
  return {
    namesRight: complete(s) && s.marksExpected > 0 && s.marksRight / s.marksExpected >= 0.95,
    noWrongChild: complete(s) && s.wrongChild.length === 0,
  };
}

/**
 * The class attendance page's bars in the fresh test, as for the marks: at least 95 in 100 statuses saved as said
 * without asking, and never a status on the wrong child or the wrong status on the right one. The page saves each
 * status at once and tells the family, so a question back is fine and a wrong status is not (the coordinator,
 * 26 December 2026). Neither passes while a recording has no answer.
 */
export function attendanceBars(s: SetupSummary): { statusesRight: boolean; noWrongStatus: boolean } {
  return {
    statusesRight: complete(s) && s.statusesExpected > 0 && s.statusesRight / s.statusesExpected >= 0.95,
    noWrongStatus: complete(s) && s.wrongStatus.length === 0,
  };
}

/**
 * Whether every reader got at least the sheet's `readerFloor` of their marks, and of their statuses, right: a total
 * that passes can still hide one voice Rahat hears badly. Null where the sheet sets no floor, or no reader read that
 * part. Not judged while a recording has no answer or a reader has not recorded a line.
 */
export function readersBar(s: SetupSummary): { marks: boolean | null; statuses: boolean | null } {
  const floor = s.readerFloor;
  const readers = Object.values(s.bySpeaker);
  const each = (right: (r: (typeof readers)[number]) => number, of: (r: (typeof readers)[number]) => number) => {
    const read = readers.filter((r) => of(r) > 0);
    if (floor === null || read.length === 0) return null;
    return complete(s) && read.every((r) => right(r) / of(r) >= floor);
  };
  return { marks: each((r) => r.marksRight, (r) => r.marksExpected), statuses: each((r) => r.statusesRight, (r) => r.statusesExpected) };
}

/** Rupees, GST included, for some seconds of audio at a price per minute before GST. */
export function rupees(seconds: number, perMinute: number): number {
  return (seconds / 60) * perMinute * 1.18;
}

const pct = (a: number, b: number) => (b === 0 ? "-" : `${((100 * a) / b).toFixed(1)}%`);

/** The trial's report, in plain words first and the detail after. */
export function trialReport(summaries: SetupSummary[], perMinute: number, when: string): string {
  const out: string[] = [`# Voice trial: Sarvam (${when})`, ""];
  for (const s of summaries) {
    const bars = passesBars(s);
    const unanswered = s.unplayed + s.errors.length;
    const missing = unanswered + s.notRecorded.length + s.readersMissing;
    out.push(`## ${s.setup}`, "");
    if (s.readersMissing > 0) {
      const have = s.readersWanted - s.readersMissing;
      out.push(`- **Readers:** ${have} of ${s.readersWanted} have recorded, so the bars are not judged yet. Record the others on the recording page, then run the trial again.`);
    }
    if (unanswered > 0) out.push(`- **Not finished:** ${unanswered} recordings have no answer, so the bars are not judged yet. Run the trial again to play them.`);
    if (s.notRecorded.length > 0) {
      const by = new Map<string, number>();
      for (const k of s.notRecorded) by.set(k.split("|")[0], (by.get(k.split("|")[0]) ?? 0) + 1);
      const who = [...by].map(([speaker, n]) => `${speaker} ${n}`).join(", ");
      out.push(`- **Not recorded:** ${s.notRecorded.length} lines (${who}), so the bars are not judged yet: on this sheet every reader reads every line. Record them on the recording page, then run the trial again.`);
    }
    const verdict = (passed: boolean) => (missing > 0 ? "Not judged yet." : passed ? "Passes." : "Misses.");
    out.push(`- **Names right without asking:** ${s.marksRight} of ${s.marksExpected} (${pct(s.marksRight, s.marksExpected)}); the bar is 95%. ${verdict(bars.namesRight)}`);
    out.push(`- **A mark on the wrong child:** ${s.wrongChild.length === 0 ? "never" : `${s.wrongChild.length} times`}${missing > 0 ? " in the recordings answered so far" : ""}. ${verdict(bars.noWrongChild)}`);
    out.push(`- **Right child, wrong number:** ${s.wrongNumber}.`);
    if (s.statusesExpected > 0) {
      const att = attendanceBars(s);
      out.push(`- **Class attendance page, statuses right without asking:** ${s.statusesRight} of ${s.statusesExpected} (${pct(s.statusesRight, s.statusesExpected)}); the bar is 95%. ${verdict(att.statusesRight)}`);
      out.push(`- **A status on the wrong child, or the wrong status:** ${s.wrongStatus.length === 0 ? "never" : `${s.wrongStatus.length} times`}${missing > 0 ? " in the recordings answered so far" : ""}. ${verdict(att.noWrongStatus)}`);
    }
    const readers = readersBar(s);
    if (Object.keys(s.bySpeaker).length > 1 && (readers.marks !== null || readers.statuses !== null)) {
      const part = (name: string, passed: boolean | null) => (passed === null ? [] : [`${name}, ${missing > 0 ? "not judged yet" : passed ? "passes" : "misses"}`]);
      out.push(`- **Every reader at least ${Math.round((s.readerFloor ?? 0) * 100)} in 100:** ${[...part("marks", readers.marks), ...part("statuses", readers.statuses)].join("; ")}.`);
    }
    if (s.remarkWords > 0) out.push(`- **Remarks, words wrong:** ${pct(s.remarkWordErrors, s.remarkWords)} (the aim is under 5%).`);
    if (s.requestWords > 0) out.push(`- **Requests, words wrong:** ${pct(s.requestWordErrors, s.requestWords)}.`);
    if (s.namesInWords > 0) out.push(`- **Names in remarks and requests spelt as the register does:** ${s.namesInWords - s.namesInWordsMissed.length} of ${s.namesInWords}.`);
    if (s.remarkWords > 0) out.push(`- **"not" and "no" lost:** ${s.negationsLost.length}.`);
    out.push(`- **Speed, last words after the speaker stopped:** median ${s.latencyMedianMs ?? "-"} ms, 9 in 10 within ${s.latencyP90Ms ?? "-"} ms.`);
    out.push(`- **Audio billed:** ${(s.billedSeconds / 60).toFixed(1)} minutes, about ₹${rupees(s.billedSeconds, perMinute).toFixed(2)} with GST.`);
    if (s.errors.length > 0) out.push(`- **Recordings that failed:** ${s.errors.length} (listed below).`);
    if (s.unplayed > 0) out.push(`- **Recordings not played yet:** ${s.unplayed}.`);
    out.push("");
    const speakers = Object.entries(s.bySpeaker);
    if (speakers.length > 1) {
      const of = (right: number, expected: number) => (expected === 0 ? "-" : `${right} of ${expected}`);
      out.push("| Reader | Marks right | Statuses right |", "| --- | --- | --- |");
      for (const [speaker, r] of speakers) out.push(`| ${speaker} | ${of(r.marksRight, r.marksExpected)} | ${of(r.statusesRight, r.statusesExpected)} |`);
      out.push("");
    }
    const regions = Object.entries(s.byRegion);
    if (regions.length > 0) {
      out.push("| Where the speaker grew up | Names right |", "| --- | --- |");
      for (const [region, r] of regions) out.push(`| ${region} | ${r.right} of ${r.expected} (${pct(r.right, r.expected)}) |`);
      out.push("");
    }
    if (s.wrongChild.length > 0) {
      out.push("Marks on the wrong child:", "");
      for (const w of s.wrongChild) out.push(`- ${w.speaker} ${w.lineId}: roll ${w.roll} got ${w.got}; heard "${w.heard}"`);
      out.push("");
    }
    if (s.missed.length > 0) {
      out.push("Lines where a mark was asked about, refused, misheard or not heard:", "");
      for (const m of s.missed) out.push(`- ${m.speaker} ${m.lineId}: roll ${m.rolls.join(", ")}; heard "${m.heard}"`);
      out.push("");
    }
    if (s.wrongStatus.length > 0) {
      out.push("Statuses on the wrong child, or the wrong status:", "");
      for (const w of s.wrongStatus) out.push(`- ${w.speaker} ${w.lineId}: roll ${w.roll} got ${w.got}${w.expected ? ` where the reader said ${w.expected}` : ", given no status"}${w.replaced ? " (saved, then replaced)" : ""}; heard "${w.heard}"`);
      out.push("");
    }
    if (s.statusesMissed.length > 0) {
      out.push("Attendance lines where a status was asked about, misheard or not heard:", "");
      for (const m of s.statusesMissed) out.push(`- ${m.speaker} ${m.lineId}: roll ${m.rolls.join(", ")}; heard "${m.heard}"`);
      out.push("");
    }
    if (s.namesInWordsMissed.length > 0) out.push(`Names spelt differently in remarks and requests: ${s.namesInWordsMissed.join("; ")}`, "");
    if (s.negationsLost.length > 0) out.push("Lines that lost a \"not\" or \"no\":", "", ...s.negationsLost.map((n) => `- ${n}`), "");
    if (s.errors.length > 0) out.push("Failures:", "", ...s.errors.map((e) => `- ${e}`), "");
  }
  return out.join("\n");
}
