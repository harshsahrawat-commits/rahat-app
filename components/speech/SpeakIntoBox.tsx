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
 *
 * A capitalised word that may be a name but fits no child stays as heard.
 * Where the page passes `asks` (the remark box and the note, with HEARD_NAMES
 * on; never a notice), a model says which child she may have meant, and the
 * line "Did you mean Prajwal?" offers it: only her press changes the word
 * (docs/voice.md, "A name Rahat could not place").
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { askMeant, type MeantPage } from "@/lib/speech/ask-meant";
import { doubtfulNames, putName, type NameChange } from "@/lib/speech/doubtful-names";
import { nameOffers, type MeantWord, type NameOffer } from "@/lib/speech/meant-offers";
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
  didYouMean: (offer: NameOffer) => `Did you mean ${offer.changes.map((c) => c.written).join(" or ")}? Rahat heard "${offer.heard}".`,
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
  /** The page to ask about a name that fits no child; left out or null, nothing is asked. */
  asks?: MeantPage | null;
  /** How much the box takes. */
  max: number;
  value: string;
  /** The box's setter; spoken words are added to what it holds at that moment, keys just typed included. */
  onChange: (update: (now: string) => string) => void;
  /** A save is running: Speak ignores presses, as the page's other buttons do (#121). */
  busy?: boolean;
};

export function useSpeakIntoBox({ voice, names, known = names, asks = null, max, value, onChange, busy = false }: Options) {
  // What the box holds with the words already added, kept between pieces that come back before the page draws again.
  const latest = useRef(value);
  const [full, setFull] = useState(false);
  const [waiting, setWaiting] = useState(false);
  // Names written differently from how they were heard, since Speak was last pressed.
  const [respelt, setRespelt] = useState<Respelt["changed"]>([]);
  // The words a model could place, since Speak was last pressed; the box as it stands decides which are still offered.
  const [meant, setMeant] = useState<MeantWord[]>([]);
  const askNow = useRef<{ schoolId: string; page: MeantPage } | null>(null);
  useEffect(() => {
    askNow.current = voice && asks ? { schoolId: voice.schoolId, page: asks } : null;
  }, [voice, asks]);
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
        const doubt = askNow.current ? doubtfulNames(words, known) : null;
        if (askNow.current && doubt) {
          void askMeant({ ...askNow.current, said: doubt.said, doubtful: doubt.words }).then((children) => {
            const placed = (children ?? []).flatMap((c, i) => (c.length > 0 ? [{ word: doubt.words[i]!, children: c.map((x) => x.name) }] : []));
            if (placed.length > 0) setMeant((before) => [...before, ...placed]);
          });
        }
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
    setMeant([]);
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
  /** Her press on an offered name: that word becomes the name, and nothing else changes. */
  const choose = useCallback(
    (change: NameChange) => {
      if (busyNow.current) return;
      latest.current = putName(latest.current, change);
      onChange((now) => putName(now, change));
    },
    [onChange],
  );
  return { on: voice !== null, speak: { ...speak, start }, full, waiting, respelt, asking: voice !== null && asks !== null, offers: nameOffers(value, meant, max), choose, stillHearing };
}

type Props = {
  box: ReturnType<typeof useSpeakIntoBox>;
  /** The button's words, "Speak" when left out. */
  label?: string;
};

export default function SpeakIntoBox({ box, label = SPEAK_BOX_WORDS.speak }: Props) {
  if (!box.on) return null;
  const W = SPEAK_BOX_WORDS;
  const { speak, full, waiting, respelt, asking, offers, choose } = box;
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
      {asking ? (
        <div aria-live="polite">
          {offers.map((offer) => (
            <div key={offer.heard} className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-[15px] text-text">{W.didYouMean(offer)}</p>
              {offer.changes.map((change) => (
                <button
                  key={change.written}
                  type="button"
                  onClick={() => choose(change)}
                  className="min-h-[44px] rounded-md border border-edge bg-bg px-3 text-[15px] font-medium text-text hover:border-muted cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                >
                  {change.written}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
