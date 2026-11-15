"use client";

/**
 * The Speak control's state, for any page that listens (docs/voice.md): the
 * mark sheet first, the bar and the boxes later. A press starts listening,
 * another stops it; each piece the teacher says between pauses is written down
 * by Rahat's speech route and handed to the page as words, in the order she
 * said them (lib/speech/listen.ts). The page decides what the words do.
 *
 * Problems are given as words to show: the microphone refused, a piece not
 * written down ("say it again"), Rahat busy ("wait a moment"). Listening stops
 * by itself when carrying on cannot help (signed out, not this school's, voice
 * not switched on), after a minute of quiet, when the page closes, and when
 * another Speak control on the page starts (one listens at a time).
 *
 * `writing` is true while a piece already sent has not had its words handed
 * to the page, so a page that shows the words for checking (the bar) can say
 * they are still coming after Stop. `finish` stops and says whether words are
 * still to come, for a page about to save or send what the box holds. `cancel` stops and drops every word not
 * yet handed over, from this listening and any before it, for a field the
 * person has closed: words still on their way never reach the next one.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechSide } from "@/lib/speech/hear";
import {
  ListenProblem,
  SPEAK_WORDS,
  currentPlace,
  inOrder,
  sendPiece,
  speechNames,
  startListening,
  type Listening,
  type PieceAnswer,
} from "@/lib/speech/listen";

export type SpeakState = "off" | "starting" | "on";

/**
 * The Speak control listening on this page now. One listens at a time:
 * starting one stops another (its words already said still reach its own
 * page), so words meant for the bar never land on a mark sheet beside it.
 */
let listeningHere: { stop: () => void } | null = null;

export type SpeakOptions = {
  /** The school's id, which the speech route checks the person belongs to. */
  schoolId: string;
  side: SpeechSide;
  /** The names on the page, as the register spells them, so Sarvam writes them that way. */
  names: readonly string[];
  /**
   * Each piece's words, in the order they were spoken. Returns true when the
   * words were for the page (a mark, "undo"): listening stops after a minute
   * without any, so the room's talk does not keep it going.
   */
  onWords: (words: string) => boolean;
};

export function useSpeak({ schoolId, side, names, onWords }: SpeakOptions) {
  const [state, setState] = useState<SpeakState>("off");
  const [problem, setProblem] = useState<string | null>(null);
  /** Pieces sent and not yet answered whose words the page still wants (not dropped by `cancel`). */
  const [inFlight, setInFlight] = useState(0);
  /** Pieces on their way, by the start they belong to. */
  const onTheirWay = useRef(new Map<number, number>());
  const listening = useRef<Listening | null>(null);
  /** Moves on at every start and stop, so a start that finishes after Stop is undone, and an old answer stops nothing. */
  const attempt = useRef(0);
  /** The latest start: an answer from an earlier one shows no problem, which would belong to a session already over. */
  const latest = useRef(0);
  const busy = useRef(false);
  /** Answers to starts up to this one are dropped: `cancel` was pressed after them. */
  const droppedUpTo = useRef(0);
  const open = useRef(true);
  /** The pieces on their way whose words the page still wants (not dropped by `cancel`). */
  const wanted = useCallback(() => {
    let n = 0;
    for (const [start, count] of onTheirWay.current) if (start > droppedUpTo.current) n += count;
    return n;
  }, []);
  /** Counts them for `writing`, so a cancelled start's pieces never show as "writing". */
  const recount = useCallback(() => setInFlight(wanted()), [wanted]);
  const piece = useCallback(
    (start: number, change: 1 | -1) => {
      const n = (onTheirWay.current.get(start) ?? 0) + change;
      if (n > 0) onTheirWay.current.set(start, n);
      else onTheirWay.current.delete(start);
      recount();
    },
    [recount],
  );
  /** This control's entry as the one listening on the page, while it is. */
  const here = useRef<{ stop: () => void } | null>(null);
  const address = useRef<{ schoolId: string; side: SpeechSide; names: string[] }>({ schoolId, side, names: [] });
  const wordsTo = useRef(onWords);

  useEffect(() => {
    address.current = { schoolId, side, names: speechNames(names) };
  }, [schoolId, side, names]);
  useEffect(() => {
    wordsTo.current = onWords;
  }, [onWords]);

  /** Stops listening; `sendLast` false when the route has just refused, so the last words are not sent to be refused again. */
  const halt = useCallback((sendLast: boolean) => {
    attempt.current++;
    busy.current = false;
    if (listeningHere === here.current) listeningHere = null;
    const l = listening.current;
    listening.current = null;
    l?.stop(sendLast);
    setState("off");
  }, []);

  /** Stop, or cancel a microphone still opening: a press during "starting" is never lost. */
  const stop = useCallback(() => halt(true), [halt]);

  const start = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    // Another control listening on this page stops first: words go to one place.
    if (listeningHere && listeningHere !== here.current) listeningHere.stop();
    here.current = { stop: () => halt(true) };
    listeningHere = here.current;
    const mine = ++attempt.current;
    latest.current = mine;
    setProblem(null);
    setState("starting");
    const deliver = inOrder<PieceAnswer>((answer) => {
      try {
        if (!open.current || mine <= droppedUpTo.current) return;
        const listeningNow = attempt.current === mine;
        if (answer.ok) {
          const used = answer.words.trim() !== "" && wordsTo.current(answer.words);
          if (listeningNow) {
            // Heard again: a "say it again" from an earlier piece no longer applies.
            setProblem(null);
            if (used) listening.current?.used();
          }
          return;
        }
        if (latest.current === mine) setProblem(answer.error);
        if (answer.stop && listeningNow) halt(false);
      } finally {
        // Counted down only once the words are with the page, so `writing` never ends before they arrive.
        piece(mine, -1);
      }
    });
    try {
      const l = await startListening({
        onPiece: (pcm) => {
          // The last piece of a page being closed is not sent: no one would see its words.
          if (!open.current) return;
          piece(mine, 1);
          deliver(sendPiece(pcm, { ...address.current, place: currentPlace() }));
        },
        onStopped: (why) => {
          if (attempt.current !== mine || !open.current) return;
          listening.current = null;
          attempt.current++;
          busy.current = false;
          if (listeningHere === here.current) listeningHere = null;
          setState("off");
          setProblem(why);
        },
      });
      if (attempt.current !== mine || !open.current) {
        l.stop(false);
        return;
      }
      listening.current = l;
      setState("on");
    } catch (error) {
      if (attempt.current !== mine) return;
      busy.current = false;
      if (listeningHere === here.current) listeningHere = null;
      setState("off");
      setProblem(error instanceof ListenProblem ? error.message : SPEAK_WORDS.cantListen);
    }
  }, [halt, piece]);

  useEffect(() => {
    open.current = true;
    return () => {
      // A start still opening the microphone sees this and stops it (above).
      open.current = false;
      busy.current = false;
      if (listeningHere === here.current) listeningHere = null;
      listening.current?.stop(false);
      listening.current = null;
    };
  }, []);

  /** Stop without sending what was said since the last pause, and drop the words of pieces still on their way. */
  const cancel = useCallback(() => {
    droppedUpTo.current = attempt.current;
    halt(false);
    recount();
  }, [halt, recount]);
  const clearProblem = useCallback(() => setProblem(null), []);
  /**
   * Stops listening, sending what was said since the last pause, and says
   * whether words are still to come: a page saving what the person typed
   * waits for them only then. Read from the hook's own counts, not from what
   * the page last drew, so a piece sent this moment counts.
   */
  const finish = useCallback((): boolean => {
    if (busy.current) halt(true);
    return wanted() > 0;
  }, [halt, wanted]);

  return { state, problem, writing: inFlight > 0, start, stop, cancel, finish, clearProblem };
}
