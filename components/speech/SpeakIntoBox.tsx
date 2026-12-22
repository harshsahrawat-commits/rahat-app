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
 * so a remark is never saved without the end of what was said. While a save
 * runs, Speak ignores presses.
 *
 * A child's name in the words is written as the school writes it when only
 * one child the page knows fits it ("Aadya" becomes Aadhya, #1550,
 * lib/speech/name-spelling.ts), and the line under Speak says which, so the
 * teacher sees every name Rahat wrote differently from what it heard.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { spellNamesAsTheSchoolDoes, type Respelt } from "@/lib/speech/name-spelling";
import { addToBox } from "@/lib/speech/speak-box";
import SpeakButton from "./SpeakButton";
import { useSpeak } from "./useSpeak";

export const SPEAK_BOX_WORDS = {
  speak: "Speak",
  hint: "What you say is added at the end of the box.",
  writing: "Writing down what you said…",
  wait: "Your last words are still being written down. Try again once they are in the box.",
  full: "The box is full, so Rahat stopped listening.",
  respelt: (changed: Respelt["changed"]) =>
    `Names written as the school writes them: ${changed.map((c) => `${c.written} (heard "${c.heard}")`).join(", ")}.`,
} as const;

type Options = {
  /** The school, where the server can hear; null hides the button. */
  voice: { schoolId: string } | null;
  /** Names on the page (the child's), so Sarvam spells them as the register does. */
  names: readonly string[];
  /**
   * The children the teacher can open on this page (the child's Section, the
   * sheet's children): a heard name that fits exactly one of them is written
   * as the school writes it. `names` when left out.
   */
  known?: readonly string[];
  /** How much the box takes. */
  max: number;
  value: string;
  /** The box's setter; spoken words are added to what it holds at that moment, keys just typed included. */
  onChange: (update: (now: string) => string) => void;
  /** A save is running: Speak ignores presses, as the page's other buttons do (#121). */
  busy?: boolean;
};

export function useSpeakIntoBox({ voice, names, known = names, max, value, onChange, busy = false }: Options) {
  // What the box holds with the words already added, kept between pieces that come back before the page draws again.
  const latest = useRef(value);
  const [full, setFull] = useState(false);
  const [waiting, setWaiting] = useState(false);
  // Names written differently from how they were heard, since Speak was last pressed.
  const [respelt, setRespelt] = useState<Respelt["changed"]>([]);
  useEffect(() => {
    // The person changed the box themselves: whatever "full" said may no longer be true.
    if (value !== latest.current) setFull(false);
    latest.current = value;
  }, [value]);
  const cancelRef = useRef<() => void>(() => {});
  const onWords = useCallback(
    (heard: string) => {
      const { text: words, changed } = spellNamesAsTheSchoolDoes(heard, known);
      const put = addToBox(latest.current, words, max);
      if (put.added) {
        latest.current = put.text;
        onChange((now) => addToBox(now, words, max).text);
        if (changed.length > 0) setRespelt((before) => [...before, ...changed]);
      }
      if (put.full) {
        setFull(true);
        // Nothing more fits: stop, and drop words still on their way.
        cancelRef.current();
      }
      return put.added;
    },
    [known, max, onChange],
  );
  const speak = useSpeak({ schoolId: voice?.schoolId ?? "", side: "staff", names, onWords });
  useEffect(() => {
    cancelRef.current = speak.cancel;
  }, [speak.cancel]);
  const { start: startSpeaking, finish, writing } = speak;
  const busyNow = useRef(busy);
  useEffect(() => {
    busyNow.current = busy;
  }, [busy]);
  const start = useCallback(async () => {
    // Words said while a save runs would miss it.
    if (busyNow.current) return;
    setFull(false);
    setWaiting(false);
    setRespelt([]);
    await startSpeaking();
  }, [startSpeaking]);
  // Once the words are in, the line asking to save again has done its work.
  useEffect(() => {
    if (!writing) setWaiting(false);
  }, [writing]);
  /** True when words are still to come: listening stops, and the page saves once they are in. */
  const stillHearing = useCallback(() => {
    if (!finish()) return false;
    setWaiting(true);
    return true;
  }, [finish]);
  return { on: voice !== null, speak: { ...speak, start }, full, waiting, respelt, stillHearing };
}

type Props = {
  box: ReturnType<typeof useSpeakIntoBox>;
  /** The button's words, "Speak" when left out. */
  label?: string;
};

export default function SpeakIntoBox({ box, label = SPEAK_BOX_WORDS.speak }: Props) {
  if (!box.on) return null;
  const W = SPEAK_BOX_WORDS;
  const { speak, full, waiting, respelt } = box;
  const line = waiting ? W.wait : speak.state === "off" && speak.writing ? W.writing : full && speak.state === "off" ? W.full : null;
  return (
    <div className="flex flex-col gap-1">
      <SpeakButton speak={speak} label={label} hint={W.hint} />
      {line ? (
        <p role="status" className="text-[15px] text-muted">
          {line}
        </p>
      ) : null}
      {respelt.length > 0 ? <p className="text-[15px] text-muted">{W.respelt(respelt)}</p> : null}
    </div>
  );
}
