"use client";

/**
 * The Speak control's button (components/speech/useSpeak.ts gives it its
 * state): "Speak marks" or the page's own words to start, "Stop listening"
 * while it listens, with a quiet line saying it is listening and the page's
 * hint ("Say a name, then the mark"), and any problem in words beneath.
 *
 * While the microphone is opening, a press cancels, so a browser that never
 * answers (a permission prompt closed without a choice) cannot leave the
 * button stuck. The button then reads "Opening…", and the quiet line beside
 * it says what is opening and that a press cancels.
 */

import { Mic, Square } from "lucide-react";
import { SPEAK_BUTTON_WORDS } from "./speak-words";
import type { useSpeak } from "./useSpeak";

export { SPEAK_BUTTON_WORDS };

type Props = {
  speak: ReturnType<typeof useSpeak>;
  /** The words on the button: "Speak marks". */
  label: string;
  /** Shown while listening, after "Listening.": what to say. */
  hint?: string;
};

export default function SpeakButton({ speak, label, hint }: Props) {
  const { state, problem, start, stop } = speak;
  const on = state === "on";
  const starting = state === "starting";
  const W = SPEAK_BUTTON_WORDS;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-pressed={on || starting}
          onClick={() => {
            // While the microphone is opening, a press cancels: a browser that never answers cannot leave it stuck.
            if (on || starting) stop();
            else void start();
          }}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-md border px-4 py-2 text-[15px] font-medium transition-colors cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
            on ? "border-primary bg-primary text-on-primary hover:bg-primary-hover" : "border-edge bg-bg text-text hover:border-muted"
          }`}
        >
          {on ? <Square aria-hidden="true" className="h-4 w-4" /> : <Mic aria-hidden="true" className="h-4 w-4" />}
          {on ? W.stop : starting ? W.starting : label}
        </button>
        {on ? (
          <p role="status" className="flex items-center gap-2 text-[15px] text-muted">
            <span aria-hidden="true" className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-primary" />
            {hint ? `${W.listening} ${hint}` : W.listening}
          </p>
        ) : starting ? (
          <p role="status" className="text-[15px] text-muted">
            {W.startingLine}
          </p>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
