"use client";

/**
 * Speaking into a box (voice V5, docs/voice.md "Speak into a box"): the
 * remark box, a notice's words, the note beside a mark. The page keeps its
 * own box; `useSpeakIntoBox` adds each piece's words at the end of it
 * (lib/speech/speak-box.ts), for the teacher to read and change before she
 * saves, and `SpeakIntoBox` draws the Speak button with what is happening
 * beneath it. A box that is full stops the listening and says so.
 *
 * Saving waits for words still on their way: the page asks `stillHearing()`
 * first, which stops listening, and saves only once the words are in the box,
 * so a remark is never saved without the end of what was said.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { addToBox } from "@/lib/speech/speak-box";
import SpeakButton from "./SpeakButton";
import { useSpeak } from "./useSpeak";

export const SPEAK_BOX_WORDS = {
  speak: "Speak",
  hint: "What you say is added at the end of the box.",
  writing: "Writing down what you said…",
  wait: "Your last words are still being written down. Save again once they are in the box.",
  full: "The box is full, so Rahat stopped listening.",
} as const;

type Options = {
  /** The school, where the server can hear; null hides the button. */
  voice: { schoolId: string } | null;
  /** Names on the page (the child's), so Sarvam spells them as the register does. */
  names: readonly string[];
  /** How much the box takes. */
  max: number;
  value: string;
  onChange: (text: string) => void;
};

export function useSpeakIntoBox({ voice, names, max, value, onChange }: Options) {
  // What the box holds, kept current between pieces that come back before the page draws again.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  const [full, setFull] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const cancelRef = useRef<() => void>(() => {});
  const onWords = useCallback(
    (words: string) => {
      const put = addToBox(latest.current, words, max);
      if (put.added) {
        latest.current = put.text;
        onChange(put.text);
      }
      if (put.full) {
        setFull(true);
        // Nothing more fits: stop, and drop words still on their way.
        cancelRef.current();
      }
      return put.added;
    },
    [max, onChange],
  );
  const speak = useSpeak({ schoolId: voice?.schoolId ?? "", side: "staff", names, onWords });
  useEffect(() => {
    cancelRef.current = speak.cancel;
  }, [speak.cancel]);
  const { start: startSpeaking, stop, state, writing } = speak;
  const start = useCallback(async () => {
    setFull(false);
    setWaiting(false);
    await startSpeaking();
  }, [startSpeaking]);
  // Once the words are in, the line asking to save again has done its work.
  useEffect(() => {
    if (!writing) setWaiting(false);
  }, [writing]);
  /** True when words may still come: listening stops, and the page saves later. */
  const stillHearing = useCallback(() => {
    if (state === "off" && !writing) return false;
    // A microphone still opening has heard nothing: it closes and the save goes ahead.
    const nothingHeard = state === "starting" && !writing;
    stop();
    if (nothingHeard) return false;
    setWaiting(true);
    return true;
  }, [state, writing, stop]);
  return { on: voice !== null, speak: { ...speak, start }, full, waiting, stillHearing };
}

type Props = {
  box: ReturnType<typeof useSpeakIntoBox>;
  /** The button's words, "Speak" when left out. */
  label?: string;
};

export default function SpeakIntoBox({ box, label = SPEAK_BOX_WORDS.speak }: Props) {
  if (!box.on) return null;
  const W = SPEAK_BOX_WORDS;
  const { speak, full, waiting } = box;
  const line = waiting ? W.wait : speak.state === "off" && speak.writing ? W.writing : full && speak.state === "off" ? W.full : null;
  return (
    <div className="flex flex-col gap-1">
      <SpeakButton speak={speak} label={label} hint={W.hint} />
      {line ? (
        <p role="status" className="text-[15px] text-muted">
          {line}
        </p>
      ) : null}
    </div>
  );
}
