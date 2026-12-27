"use client";

/**
 * Speaking marks onto a test's mark sheet (voice V3; docs/voice.md, "The
 * spoken-marks reader"). The owner's picture, 30 October 2026: a teacher with
 * a pile of graded papers says each child's name and mark, and Rahat fills the
 * sheet as a colleague typing for her would.
 *
 * "Speak marks" starts the Speak control (components/speech/useSpeak.ts).
 * Each piece she says is read over the sheet's rows (lib/speech/speak-marks.ts)
 * and every mark for one child is saved at once through the same saveMark a
 * typed mark uses, so it meets the same checks; nothing reaches parents until
 * Publish. A name that fits two children, or none, saves nothing: the list
 * beside the sheet asks, and she chooses or says the full name again. "Undo"
 * (or "no", "scratch that") takes the last spoken mark back. After "roll
 * order", a bare mark fills the next child without one, whose row is
 * highlighted; a name moves the place (the owner's answer 3c, 14 November).
 * After a name Rahat could not settle the place is not known: no row is
 * highlighted and a bare mark is asked about until she names a child or taps
 * one (#1624).
 *
 * Children of the class whose marks the school has someone else enter are not
 * rows, but Rahat knows their names (#1672): "Aarav" with one Aarav listed and
 * one left out is a question, and a mark for the one left out is refused with
 * the reason.
 *
 * A name that fits no child, where HEARD_NAMES is on, is also asked of a
 * model, which can only point at children of this sheet (docs/voice.md, "A
 * name Rahat could not place"): a moment later the same line asks "Did you
 * mean Souvik Das?", and only her tap saves the mark. She can go on speaking
 * meanwhile.
 *
 * Rahat never talks back (answer 2a): what it heard and did is written in
 * the list, newest first.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SpeakButton from "@/components/speech/SpeakButton";
import { useSpeak } from "@/components/speech/useSpeak";
import { formatMarks, type MarkValue } from "@/lib/marks/sheet";
import { askMeant } from "@/lib/speech/ask-meant";
import { nameHeard } from "@/lib/speech/doubtful-names";
import { markOffer, stillOffered, type MarkOffer } from "@/lib/speech/meant-offers";
import { NEW_SHEET_VOICE, freshNext, hearOnSheet, namesToHear, notSavedOnSheet, pickedOnSheet, pressedAgain, type SheetVoice } from "@/lib/speech/speak-marks";
import type { SheetChild, SpokenEntry } from "@/lib/speech/spoken-marks";
import type { LeftOut, SheetRow } from "../../read";
import { MARKS_COPY } from "../../copy";

const S = MARKS_COPY.speak;
const R = MARKS_COPY.refusals;
/** Lines kept in the list: enough to look back over the last few papers. */
const KEPT_LINES = 8;

type Line = {
  id: number;
  tone: "done" | "ask" | "problem" | "info";
  text: string;
  /** For a question: the children it could be, and the mark to save for the one she chooses. */
  ask?: { studentIds: string[]; mark: string };
  /** For a name no child matched: what was heard, and the children a model thinks she meant. */
  offer?: MarkOffer & { heard: string; notYours: string[] };
};

type SpokenMark = Extract<SpokenEntry, { kind: "mark" }>;

type Props = {
  schoolId: string;
  /** The test, where a name that fits no child is asked about (HEARD_NAMES); null asks nothing. */
  asksAbout: string | null;
  /** The rows to draw (the names on the choice buttons, and the names sent with each piece). */
  rows: SheetRow[];
  /** The children of the class who aren't rows, because someone else enters their marks. */
  leftOut: LeftOut[];
  /** The rows as they stand this moment, for reading words: two pieces can be answered before React draws the first. */
  currentRows: () => SheetRow[];
  maxMarks: number;
  /** Saves a mark ("42", "absent", or "" for none) as a typed one is saved: shown at once, put back if refused. The error, or null. */
  save: (studentId: string, mark: string) => Promise<string | null>;
  /** The child roll order fills next, to highlight on the sheet, or null. */
  onNext: (studentId: string | null) => void;
};

/** The rows in the sheet's order, then the children left out of it, who have no place in that order. */
function childrenOf(rows: SheetRow[], leftOut: LeftOut[]): SheetChild[] {
  return [
    ...rows.map((r) => ({ studentId: r.studentId, name: r.name, rollNo: r.rollNo, hasMark: r.mark.kind !== "none", mark: markInput(r.mark) })),
    ...leftOut.map((c) => ({ ...c, elsewhere: true as const })),
  ];
}

/** The children a spoken name points to. */
const pointedAt = (match: SpokenMark["match"]): string[] => (match.kind === "one" ? [match.studentId] : match.kind === "several" ? match.studentIds : []);

/** A mark as the sheet shows it in words: "42" or "Absent". */
function markText(mark: string): string {
  return mark === "absent" ? MARKS_COPY.sheet.absent : formatMarks(Number(mark));
}

/** A mark the sheet held, as saveMark takes it back. */
function markInput(mark: MarkValue): string {
  return mark.kind === "absent" ? "absent" : mark.kind === "marks" ? formatMarks(mark.value) : "";
}

function refusal({ problem, mark }: SpokenMark, outOf: string): string {
  if (problem === "not_whole") return S.notWhole(mark);
  return problem === "over_max" ? R.overMax(outOf) : problem === "negative" ? R.negative : problem === "too_precise" ? R.tooPrecise : R.notANumber;
}

export default function SpeakMarks({ schoolId, asksAbout, rows, leftOut, currentRows, maxMarks, save, onNext }: Props) {
  const [lines, setLines] = useState<Line[]>([]);
  /** The list as it stands now, for the words of the next piece, which can come before React draws the last. */
  const linesNow = useRef<Line[]>([]);
  const [heard, setHeard] = useState<string | null>(null);
  const voice = useRef<SheetVoice>(NEW_SHEET_VOICE);
  /** The spoken marks saved and not taken back, newest last, with what each child had before (for "undo"). */
  const spoken = useRef<{ studentId: string; before: MarkValue }[]>([]);
  const lineId = useRef(0);
  /** The line of the latest thing heard while it is a question or a refusal, whatever was written above it since. */
  const latestAsked = useRef<number | null>(null);
  const outOf = formatMarks(maxMarks);

  const names = useMemo(() => namesToHear(rows.map((r) => r.name), leftOut.map((c) => c.name)), [rows, leftOut]);
  const nameOf = useCallback((id: string) => currentRows().find((r) => r.studentId === id)?.name ?? "", [currentRows]);
  /** The names of those of these children who are left out of the sheet. */
  const notYours = useCallback((ids: readonly (string | null)[]) => leftOut.filter((c) => ids.includes(c.studentId)).map((c) => c.name), [leftOut]);

  const change = useCallback((next: (ls: Line[]) => Line[]) => {
    linesNow.current = next(linesNow.current);
    setLines(linesNow.current);
  }, []);
  const add = useCallback(
    (line: Omit<Line, "id">): number => {
      const id = ++lineId.current;
      change((ls) => [{ ...line, id }, ...ls].slice(0, KEPT_LINES));
      return id;
    },
    [change],
  );

  /** Asks who she meant by a name no child matched; the line turns into an offer if there is one, and stays as it is if not. */
  const askWho = useCallback(
    (line: number, heard: string, mark: string) => {
      const said = asksAbout === null ? null : nameHeard(heard);
      if (asksAbout === null || said === null) return;
      const then = currentRows();
      void askMeant({ schoolId, page: { kind: "marks", testId: asksAbout }, said, doubtful: [said] }).then((children) => {
        const meant = children?.[0] ?? [];
        const offer = markOffer(mark, meant, then);
        const others = notYours(meant.map((c) => c.id));
        if (offer) change((ls) => ls.map((l) => (l.id === line ? { ...l, offer: { ...offer, heard, notYours: others } } : l)));
      });
    },
    [asksAbout, change, currentRows, notYours, schoolId],
  );

  /** Keeps where the dictation stands now, and says so when a child who left the sheet has ended roll order: only that ends it. */
  const keep = useCallback(
    (now: SheetVoice) => {
      if (voice.current.dictation.rollOrder && !now.dictation.rollOrder) add({ tone: "info", text: S.rollOrderStopped });
      voice.current = now;
    },
    [add],
  );

  const showNext = useCallback(() => {
    const d = voice.current.dictation;
    onNext(d.rollOrder && !d.held ? d.next : null);
  }, [onNext]);

  /**
   * Saves one child's spoken mark, remembering what the child had for "undo".
   * A mark that is not saved after all is not one "undo" takes back, and roll
   * order comes back to the child.
   */
  const saveSpoken = useCallback(
    (studentId: string, mark: string) => {
      const row = currentRows().find((r) => r.studentId === studentId);
      const entry = { studentId, before: row?.mark ?? ({ kind: "none" } as MarkValue) };
      spoken.current.push(entry);
      const name = row?.name ?? "";
      void save(studentId, mark).then((error) => {
        if (!error) return;
        // The marks spoken for the same child since stand: all there are, when she took this one back meanwhile.
        const since = spoken.current.slice(spoken.current.indexOf(entry) + 1).filter((s) => s.studentId === studentId).length;
        spoken.current = spoken.current.filter((s) => s !== entry);
        voice.current = notSavedOnSheet(voice.current, studentId, since);
        showNext();
        add({ tone: "problem", text: S.notSaved(name, error) });
      });
    },
    [add, currentRows, save, showNext],
  );

  const onWords = useCallback(
    (words: string): boolean => {
      setHeard(words.trim());
      const children = childrenOf(currentRows(), leftOut);
      const result = hearOnSheet(voice.current, words, children, maxMarks);
      keep(result.voice);
      for (const e of result.entries) {
        if (e.kind === "mark") {
          if (e.match.kind === "none") {
            latestAsked.current = add({ tone: "problem", text: S.notOnSheet(e.heard) });
            // A mark the sheet would refuse whoever it was for is not asked about.
            if (!e.problem) askWho(latestAsked.current, e.heard, e.mark);
          } else if (e.problem === "elsewhere") {
            latestAsked.current = add({ tone: "problem", text: S.notYoursSaved(notYours(pointedAt(e.match))) });
          } else if (e.problem) {
            // Refused whoever it was for, so not asked about first.
            latestAsked.current = add({ tone: "problem", text: S.refused(e.match.kind === "one" ? nameOf(e.match.studentId) : e.heard, refusal(e, outOf)) });
          } else if (e.match.kind === "one") {
            latestAsked.current = null;
            saveSpoken(e.match.studentId, e.mark);
            add({ tone: "done", text: S.saved(nameOf(e.match.studentId), markText(e.mark)) });
          } else {
            // Only a child on the sheet can be chosen; the others are named, with the reason.
            const question = S.asked(S.which(e.heard), notYours(e.match.studentIds));
            const studentIds = e.match.studentIds.filter((id) => !leftOut.some((c) => c.studentId === id));
            latestAsked.current = add({ tone: "ask", text: question, ask: { studentIds, mark: e.mark } });
          }
        } else if (e.kind === "undo") {
          if (e.studentId) {
            const at = spoken.current.map((s) => s.studentId).lastIndexOf(e.studentId);
            if (at >= 0) {
              const [taken] = spoken.current.splice(at, 1);
              const name = nameOf(taken.studentId);
              void save(taken.studentId, markInput(taken.before)).then((error) => {
                if (error) add({ tone: "problem", text: S.notSaved(name, error) });
              });
              add({ tone: "info", text: S.undone(name) });
            }
          } else {
            // The latest thing heard was a question or a refusal still showing: it goes.
            const open = linesNow.current.find((l) => l.id === latestAsked.current) ?? linesNow.current.find((l) => l.tone === "ask" || l.tone === "problem");
            if (open) change((ls) => ls.filter((l) => l.id !== open.id));
            add({ tone: "info", text: open ? S.cleared : S.nothingToUndo });
          }
          latestAsked.current = null;
        } else if (e.kind === "roll order") {
          latestAsked.current = null;
          add({ tone: "info", text: S.rollOrder });
        } else {
          latestAsked.current = add({ tone: "problem", text: S.unclear(e.heard) });
        }
      }
      if (result.entries.some((e) => e.kind === "roll order") && !result.voice.dictation.held) {
        const next = result.voice.dictation.next;
        add({ tone: "info", text: next ? S.nextIs(nameOf(next)) : S.allDone });
      }
      showNext();
      return result.used;
    },
    [add, askWho, change, currentRows, keep, leftOut, maxMarks, nameOf, notYours, outOf, save, saveSpoken, showNext],
  );

  const speak = useSpeak({ schoolId, side: "staff", names, onWords });

  // A mark typed into the row roll order fills next moves the place on (roll order never changes a mark already
  // entered), and a child who leaves the sheet ends it.
  useEffect(() => {
    const fresh = freshNext(voice.current, childrenOf(rows, leftOut));
    if (fresh === voice.current) return;
    keep(fresh);
    showNext();
  }, [rows, leftOut, keep, showNext]);

  // A name left hanging, or a mark's whole number, when she stopped is not joined to what she says after pressing again.
  useEffect(() => {
    if (speak.state === "starting") voice.current = pressedAgain(voice.current);
  }, [speak.state]);

  function pick(line: Line, studentId: string, mark: string) {
    const latest = latestAsked.current === line.id;
    voice.current = pickedOnSheet(voice.current, childrenOf(currentRows(), leftOut), studentId, latest);
    saveSpoken(studentId, mark);
    change((ls) => ls.filter((l) => l.id !== line.id));
    add({ tone: "done", text: S.saved(nameOf(studentId), markText(mark)) });
    showNext();
  }

  /** A line as it reads now, with the children to choose from: an offer stands only while its child's mark is as it was. */
  function shown(line: Line): { text: string; question?: { studentIds: string[]; mark: string } } {
    if (line.ask) return { text: line.text, question: line.ask };
    const studentIds = line.offer ? stillOffered(line.offer, rows) : [];
    if (!line.offer || studentIds.length === 0) return { text: line.text };
    const { heard, mark, notYours: others } = line.offer;
    return { text: S.asked(studentIds.length === 1 ? S.didYouMean(nameOf(studentIds[0]!), heard) : S.which(heard), others), question: { studentIds, mark } };
  }

  return (
    <div className="mt-6 rounded-md border border-border bg-sheet px-4 py-4 lg:px-5">
      <SpeakButton speak={speak} label={S.button} hint={S.hint} />
      {lines.length > 0 || heard ? (
        <div className="mt-4">
          <h2 className="text-[15px] font-medium text-muted">{S.recent}</h2>
          {heard ? <p className="mt-1 text-[15px] text-muted">{S.heard(heard)}</p> : null}
          <ul aria-live="polite" className="mt-2 space-y-2">
            {lines.map((line) => {
              const { text, question } = shown(line);
              return (
                <li key={line.id} className={`text-[16px] ${line.tone === "problem" && !question ? "text-primary-hover" : "text-text"}`}>
                  <p>{text}</p>
                  {question ? (
                    <div className="mt-1 flex flex-wrap gap-2">
                      {question.studentIds.map((id) => {
                        const row = rows.find((r) => r.studentId === id);
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => pick(line, id, question.mark)}
                            className="min-h-[44px] rounded-md border border-edge bg-bg px-3 text-[15px] font-medium text-text hover:border-muted cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                          >
                            {S.pick(row?.name ?? "", row?.rollNo ?? null)}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
