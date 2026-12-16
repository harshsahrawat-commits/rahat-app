"use client";

/**
 * One voice for the actions of cover (#856): only the latest action's words
 * show, as on School set-up's timetable lists (#847). An action whose row,
 * card or list item goes once it is done (Call off, Cancel absence) says
 * its words on the voice's line, which stays on the
 * page; an action whose form stays (Confirm, Mark absent, "I can't come
 * today") says them beside its button. Either way a new action clears what
 * an earlier one said, so "1 cover confirmed." never sits beside a cover just
 * called off, nor "Sent." beside an absence just taken back.
 */

import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { SetupResult } from "@/lib/school/setup-result";
import { FormMessage } from "../admin/ui/fields";
import { useSetupAction } from "../admin/ui/useSetupAction";
import { keepPlace } from "./keep-place";

type Voice = {
  /** The latest turn: an action takes the next number as it starts, and again as it answers. */
  latest: number;
  begin: () => number;
  /** Words for the line, from an action whose own place on the page is gone. */
  say: (turn: number, words: string) => void;
  said: string | null;
  /** The line itself, which takes the keyboard when the button pressed has gone with its row (#861). */
  line: RefObject<HTMLDivElement | null>;
};

const VoiceContext = createContext<Voice | null>(null);

/** Gives the actions inside it one voice. */
export function CoverVoice({ children }: { children: ReactNode }) {
  const count = useRef(0);
  const [latest, setLatest] = useState(0);
  const [said, setSaid] = useState<{ turn: number; words: string } | null>(null);
  const line = useRef<HTMLDivElement | null>(null);
  const voice: Voice = {
    latest,
    begin: () => {
      count.current += 1;
      setLatest(count.current);
      return count.current;
    },
    // An answer that comes after a later one has spoken never talks over it.
    say: (turn, words) => setSaid((was) => (was && was.turn > turn ? was : { turn, words })),
    said: said && said.turn === latest ? said.words : null,
    line,
  };
  return <VoiceContext.Provider value={voice}>{children}</VoiceContext.Provider>;
}

/**
 * The line where an action whose place has gone speaks; it is on the page
 * before it speaks, so a screen reader hears it. When its words change it
 * scrolls into view only if it sits outside the window (#926), because the
 * browser keeps the person's place when the card they pressed disappears, and
 * on a long list the line would otherwise stay out of sight. The top margin
 * keeps it clear of the header and the bars fixed at the top of the page.
 */
export function VoiceLine({ className }: { className: string }) {
  const voice = useContext(VoiceContext);
  const said = voice?.said ?? null;
  const line = useRef<HTMLDivElement | null>(null);
  const setLine = (el: HTMLDivElement | null) => {
    line.current = el;
    if (voice) voice.line.current = el;
  };
  useEffect(() => {
    if (said) line.current?.scrollIntoView?.({ block: "nearest" });
  }, [said]);
  return (
    <div ref={setLine} tabIndex={-1} className={said ? `${className} scroll-mt-28 outline-none` : "outline-none"}>
      <FormMessage done={said} />
    </div>
  );
}

/**
 * useSetupAction() with the page's one voice: the action takes a turn as it
 * starts, which quiets what earlier actions said, and another as it answers,
 * so the latest answer always speaks, a refusal that comes back after a
 * later press included. Its words and error show only while they are the
 * latest. With `aloud`, its words go to the voice's line, for an action whose
 * place on the page goes once it is done. Outside a CoverVoice it speaks in
 * its own place, as useSetupAction() does.
 */
export function useCoverAction() {
  const voice = useContext(VoiceContext);
  const action = useSetupAction();
  const [turn, setTurn] = useState(0);
  const latest = voice === null || turn === voice.latest;

  function take(): number {
    const next = voice ? voice.begin() : 0;
    setTurn(next);
    return next;
  }

  function run<R extends SetupResult>(
    fn: () => Promise<R>,
    options: {
      /** A quiet confirmation, fixed or built from what the action returned (an application approved at once). */
      doneMessage?: string | ((result: Extract<R, { ok: true }>) => string);
      onDone?: (result: Extract<R, { ok: true }>) => void;
      aloud?: boolean;
      /** The button pressed goes once this is done: its place passes to the row's next button, or the voice's line (#861). */
      keepPlace?: boolean;
    } = {},
  ) {
    take();
    const { doneMessage, onDone, aloud, keepPlace: keep } = options;
    let answered = 0;
    const answer = async () => {
      const result = await fn();
      answered = take();
      return result;
    };
    if (aloud && voice) {
      const pressed = keep && typeof document !== "undefined" ? document.activeElement : null;
      // Its neighbours, nearest first: the cells beside it, then the next and the earlier row, then the next and the earlier teacher's block.
      const rows: Element[] = [];
      for (let at = pressed?.parentElement ?? null, up = 0; at && up < 5; at = at.parentElement, up++) {
        if (at.nextElementSibling) rows.push(at.nextElementSibling);
        if (at.previousElementSibling) rows.push(at.previousElementSibling);
      }
      action.run(answer, {
        onDone: (result) => {
          const words = typeof doneMessage === "function" ? doneMessage(result) : doneMessage;
          if (words) voice.say(answered, words);
          onDone?.(result);
          keepPlace({
            pressed,
            places: () => rows.map((r) => (r.isConnected ? r.querySelector<HTMLElement>("button:not([disabled]), a[href]") : null)),
            line: () => voice.line.current,
            active: () => document.activeElement,
            body: document.body,
            frame: (next) => requestAnimationFrame(next),
            now: () => performance.now(),
          });
        },
      });
      return;
    }
    action.run(answer, { doneMessage, onDone });
  }

  return {
    pending: action.pending,
    error: latest ? action.error : null,
    done: latest ? action.done : null,
    run,
    /** A refusal found before anything is sent; it is the latest action's words too. */
    setError: (message: string) => {
      take();
      action.setError(message);
    },
  };
}
