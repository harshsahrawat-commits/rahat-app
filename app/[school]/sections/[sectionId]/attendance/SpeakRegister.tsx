"use client";

/**
 * Speaking a Section's register (voice V5; docs/voice.md, "Speak the
 * register"). A teacher calls the register aloud ("Aarav Sharma present,
 * roll 12 absent, Riya on leave") and Rahat marks each child as a colleague
 * tapping for her would.
 *
 * "Speak the register" starts the Speak control (components/speech/
 * useSpeak.ts). Each piece she says is read over the register's rows
 * (lib/speech/speak-register.ts), and each child's status is saved at once
 * through the same markAttendance a tap uses, so it meets the same checks and
 * is put back if refused. A name that fits two children, or none, marks
 * nobody: the list beside the register asks, and she chooses or says the full
 * name again. "All present" marks nobody either: a teacher calls each child's
 * name (docs/school-architecture.md). "Undo" (or "no", "scratch that") takes
 * the last spoken status back, every child of it when several were named
 * together: the child's earlier mark is put back, or a first mark is taken
 * back as Rahat's Undo takes one back (takeBackAttendanceMark).
 *
 * Rahat never talks back (answer 2a): what it heard and did is written in
 * the list, newest first.
 *
 * A child the school was told is on leave (docs/children-leave.md, "The
 * register") is named under the hint with how to say it ("Aarav on leave").
 * "Aarav absent" is still saved as said, since Rahat never changes a mark by
 * itself; the list then says the school was told, and how to change it.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SpeakButton from "@/components/speech/SpeakButton";
import { useSpeak } from "@/components/speech/useSpeak";
import type { AttendanceStatus } from "@/lib/attendance/register";
import { namesList } from "@/lib/attendance/register";
import { leaveOffer, leaveToSave, namesOnRegister } from "@/lib/children-leave/on-register";
import { firstNameOf } from "@/lib/requests/absence";
import { NEW_REGISTER_VOICE, hearOnRegister, notSavedOnRegister, pickedOnRegister, type RegisterVoice } from "@/lib/speech/speak-register";
import type { RegisterChild } from "@/lib/speech/spoken-register";
import type { RegisterRow } from "./AttendanceRegister";
import { ATTENDANCE_COPY as COPY } from "./copy";

const S = COPY.speak;
/** Lines kept in the list: enough to look back over the last few children. */
const KEPT_LINES = 8;

type Line = {
  id: number;
  tone: "done" | "ask" | "problem" | "info";
  text: string;
  /** A question about what was just heard ("Which child?", a name not in the class, a status with no name): what "undo" clears with it. */
  question?: true;
  /** For a question: the children it could be, and the status to save for the one she chooses. */
  ask?: { studentIds: string[]; status: AttendanceStatus };
};

/**
 * What a save answers: the register's refusal or null; the mark's id (null when nothing was saved, or the child
 * already had that status); and the status the child held just before it, as the database held it, for "undo".
 */
export type Saved = { error: string | null; markId: string | null; before: AttendanceStatus | null };

/**
 * What "undo" did for one child: put them back; found the spoken status had changed nothing; found it was never
 * saved (its own line says so); or was refused, with the reason.
 */
export type Undone = { outcome: "taken_back" | "unchanged" | "not_saved" } | { outcome: "refused"; error: string };

type Props = {
  schoolId: string;
  /** Whether the school is open on the day: a closed day names no child on leave to save. */
  schoolOpen: boolean;
  /** The rows to draw (the names on the choice buttons, and the names sent with each piece). */
  rows: RegisterRow[];
  /** The rows as they stand this moment, for reading words: two pieces can be answered before React draws the first. */
  currentRows: () => RegisterRow[];
  /** Saves a status as a tap saves it: shown at once, put back if refused. The error or null, and the mark's id. */
  save: (studentId: string, status: AttendanceStatus) => Promise<Saved>;
  /**
   * Puts a child back as they were before a spoken status (the earlier status, or none: the spoken mark taken back),
   * showing `guess` at once. Nothing to do when the spoken status was never saved; unchanged when the child already
   * had it; refused when the mark was changed since.
   */
  restore: (studentId: string, spoken: AttendanceStatus, saved: Promise<Saved>, guess: AttendanceStatus | null) => Promise<Undone>;
};

function childrenOf(rows: RegisterRow[]): RegisterChild[] {
  return rows.map((r) => ({ studentId: r.studentId, name: r.name, rollNo: r.rollNo }));
}

export default function SpeakRegister({ schoolId, schoolOpen, rows, currentRows, save, restore }: Props) {
  const [lines, setLines] = useState<Line[]>([]);
  /** The list as it stands now, for the words of the next piece, which can come before React draws the last. */
  const linesNow = useRef<Line[]>([]);
  const [heard, setHeard] = useState<string | null>(null);
  const voice = useRef<RegisterVoice>(NEW_REGISTER_VOICE);
  /**
   * The spoken statuses saved and not taken back, newest last, for "undo": what the row showed before each (shown
   * at once when it is taken back) and, once its save has answered, the answer.
   */
  const spoken = useRef<{ studentId: string; status: AttendanceStatus; shown: AttendanceStatus | null; saved: Promise<Saved>; answer?: Saved }[]>([]);
  const lineId = useRef(0);

  const names = useMemo(() => rows.map((r) => r.name), [rows]);
  const nameOf = useCallback((id: string) => currentRows().find((r) => r.studentId === id)?.name ?? "", [currentRows]);

  const change = useCallback((next: (ls: Line[]) => Line[]) => {
    linesNow.current = next(linesNow.current);
    setLines(linesNow.current);
  }, []);
  const add = useCallback((line: Omit<Line, "id">) => change((ls) => [{ ...line, id: ++lineId.current }, ...ls].slice(0, KEPT_LINES)), [change]);

  /** Saves one child's spoken status, remembering what the child held for "undo". A status not saved after all is not one "undo" takes back. */
  const saveSpoken = useCallback(
    (studentId: string, status: AttendanceStatus) => {
      const row = currentRows().find((r) => r.studentId === studentId);
      const saving = save(studentId, status);
      const entry: (typeof spoken.current)[number] = { studentId, status, shown: row?.status ?? null, saved: saving };
      spoken.current.push(entry);
      const name = row?.name ?? "";
      add({ tone: "done", text: S.saved(name, COPY.statuses[status]) });
      void saving.then((answer) => {
        entry.answer = answer;
        const { error } = answer;
        // Saved as said; a child the school was told is on leave gets the other mark offered, never made. Not when
        // she has since undone it or said another status: the row no longer shows the absence to change.
        const now = currentRows().find((r) => r.studentId === studentId);
        if (!error && spoken.current.includes(entry) && now && leaveOffer(now.onLeave, now.status) === "change" && status === "absent") {
          add({ tone: "info", text: S.toldOnLeave(firstNameOf(name) || name) });
        }
        if (!error) return;
        // Not yet taken back by "undo": forget it, and its place in the dictation. A child's spoken statuses and
        // the dictation's groups naming the child are in the same order, so it is the group as far from the end.
        const at = spoken.current.indexOf(entry);
        if (at >= 0) {
          const later = spoken.current.slice(at + 1).filter((s) => s.studentId === studentId).length;
          spoken.current = spoken.current.filter((s) => s !== entry);
          voice.current = notSavedOnRegister(voice.current, studentId, later);
        }
        add({ tone: "problem", text: S.notSaved(name, error) });
      });
    },
    [add, currentRows, save],
  );

  /** Takes back the latest spoken status of each child named. */
  const takeBack = useCallback(
    (studentIds: string[]) => {
      let any = false;
      for (const studentId of studentIds) {
        const at = spoken.current.map((s) => s.studentId).lastIndexOf(studentId);
        if (at < 0) continue;
        any = true;
        const [taken] = spoken.current.splice(at, 1);
        const name = nameOf(studentId);
        // The row shows at once what the child had before (once the save has answered; until then, what the row
        // showed). The line waits for the register's answer, so it never says a mark was taken back that was not.
        const guess = taken.answer ? taken.answer.before : taken.shown;
        void restore(studentId, taken.status, taken.saved, guess).then((undone) => {
          if (undone.outcome === "refused") add({ tone: "problem", text: S.notTakenBack(name, undone.error) });
          else if (undone.outcome === "taken_back") add({ tone: "info", text: S.undone(name) });
          else if (undone.outcome === "unchanged") add({ tone: "info", text: S.unchanged(name, COPY.statuses[taken.status]) });
        });
      }
      return any;
    },
    [add, nameOf, restore],
  );

  const onWords = useCallback(
    (words: string): boolean => {
      setHeard(words.trim());
      const result = hearOnRegister(voice.current, words, childrenOf(currentRows()));
      voice.current = result.voice;
      for (const c of result.calls) {
        if (c.kind === "status") {
          if (c.match.kind === "one") saveSpoken(c.match.studentId, c.status);
          else if (c.match.kind === "several") add({ tone: "ask", text: S.which(c.heard), ask: { studentIds: c.match.studentIds, status: c.status }, question: true });
          else add({ tone: "problem", text: S.notInClass(c.heard), question: true });
        } else if (c.kind === "undo") {
          let cleared = false;
          if (c.clearsQuestion) {
            // The question asked last goes with it; one asked earlier stays.
            const open = linesNow.current.find((l) => l.question);
            if (open) {
              change((ls) => ls.filter((l) => l.id !== open.id));
              cleared = true;
            }
          }
          const undone = takeBack(c.studentIds);
          if (!undone) add({ tone: "info", text: cleared ? S.cleared : S.nothingToUndo });
        } else if (c.kind === "everyone") {
          add({ tone: "problem", text: S.everyone, question: true });
        } else if (c.kind === "order") {
          add({ tone: "problem", text: S.order(c.heard), question: true });
        } else if (c.kind === "late") {
          add({ tone: "problem", text: S.late(c.heard), question: true });
        } else {
          add({ tone: "problem", text: S.unclear(c.heard), question: true });
        }
      }
      return result.used;
    },
    [add, change, currentRows, saveSpoken, takeBack],
  );

  const speak = useSpeak({ schoolId, side: "staff", names, onWords });

  // A name left hanging when she stopped is not joined to what she says after pressing again.
  useEffect(() => {
    if (speak.state === "starting") voice.current = { ...voice.current, leftover: "" };
  }, [speak.state]);

  function pick(line: Line, studentId: string) {
    if (!line.ask) return;
    voice.current = pickedOnRegister(voice.current, studentId);
    change((ls) => ls.filter((l) => l.id !== line.id));
    saveSpoken(studentId, line.ask.status);
  }

  // The children on leave and not marked yet, by first name (the whole name when two share it), with the first as the example to say.
  const away = namesOnRegister(leaveToSave(rows, schoolOpen), rows);

  return (
    <div className="mt-6 rounded-md border border-border bg-sheet px-4 py-4 lg:px-5">
      <SpeakButton speak={speak} label={S.button} hint={S.hint} />
      {away.length > 0 ? <p className="mt-2 text-[15px] text-muted">{S.onLeave(namesList(away), away[0]!)}</p> : null}
      {lines.length > 0 || heard ? (
        <div className="mt-4">
          <h3 className="text-[15px] font-medium text-muted">{S.recent}</h3>
          {heard ? <p className="mt-1 text-[15px] text-muted">{S.heard(heard)}</p> : null}
          <ul aria-live="polite" className="mt-2 space-y-2">
            {lines.map((line) => (
              <li key={line.id} className={`text-[16px] ${line.tone === "problem" ? "text-primary-hover" : "text-text"}`}>
                <p>{line.text}</p>
                {line.ask ? (
                  <div className="mt-1 flex flex-wrap gap-2">
                    {line.ask.studentIds.map((id) => {
                      const row = rows.find((r) => r.studentId === id);
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => pick(line, id)}
                          className="min-h-[44px] rounded-md border border-edge bg-bg px-3 text-[15px] font-medium text-text hover:border-muted cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                        >
                          {S.pick(row?.name ?? "", row?.rollNo ?? null)}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
