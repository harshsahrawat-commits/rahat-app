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
 * not switched on), after a minute of quiet, and when the page closes.
 *
 * `writing` is true while a piece already sent has not come back, so a page
 * that shows the words for checking (the bar) can say they are still coming
 * after Stop. `cancel` stops without sending what was said since the last
 * pause, for a page being closed by the person.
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
  /** Pieces sent and not yet answered. */
  const [inFlight, setInFlight] = useState(0);
  const listening = useRef<Listening | null>(null);
  /** Moves on at every start and stop, so a start that finishes after Stop is undone, and an old answer stops nothing. */
  const attempt = useRef(0);
  /** The latest start: an answer from an earlier one shows no problem, which would belong to a session already over. */
  const latest = useRef(0);
  const busy = useRef(false);
  const open = useRef(true);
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
    const mine = ++attempt.current;
    latest.current = mine;
    setProblem(null);
    setState("starting");
    const deliver = inOrder<PieceAnswer>((answer) => {
      if (!open.current) return;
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
    });
    try {
      const l = await startListening({
        onPiece: (pcm) => {
          // The last piece of a page being closed is not sent: no one would see its words.
          if (!open.current) return;
          const answer = sendPiece(pcm, { ...address.current, place: currentPlace() });
          setInFlight((n) => n + 1);
          void answer.finally(() => setInFlight((n) => n - 1));
          deliver(answer);
        },
        onStopped: (why) => {
          if (attempt.current !== mine || !open.current) return;
          listening.current = null;
          attempt.current++;
          busy.current = false;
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
      setState("off");
      setProblem(error instanceof ListenProblem ? error.message : SPEAK_WORDS.cantListen);
    }
  }, [halt]);

  useEffect(() => {
    open.current = true;
    return () => {
      // A start still opening the microphone sees this and stops it (above).
      open.current = false;
      busy.current = false;
      listening.current?.stop(false);
      listening.current = null;
    };
  }, []);

  /** Stop without sending what was said since the last pause. */
  const cancel = useCallback(() => halt(false), [halt]);

  return { state, problem, writing: inFlight > 0, start, stop, cancel, clearProblem: () => setProblem(null) };
}
