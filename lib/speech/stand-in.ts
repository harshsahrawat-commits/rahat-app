/**
 * Scripted speech services for tests (lib/speech/door.ts): they "hear" the
 * words they are given, whatever audio arrives, and bill the seconds of audio
 * they were sent. They let the trial's runner and Rahat's voice screens be
 * tested with no paid call: `standInService` live, `standInTranscriber` a
 * piece at a time.
 */
import { SPEECH_SAMPLE_RATE, SpeechError, type HeardWords, type ListenSetup, type Listening, type SpeechService, type Transcriber } from "./door";

type StandInOptions = {
  /** The final words to report when the teacher stops, chosen from the setup if a function. */
  finals: string[] | ((setup: ListenSetup) => string[]);
  /** A partial guess to report on the first samples, as a real service does while someone speaks. */
  partial?: string;
  /** When set, the service fails on `finish` with this message, as a service out of credit would. */
  failWith?: string;
};

export function standInService(options: StandInOptions): SpeechService & { setups: ListenSetup[] } {
  const setups: ListenSetup[] = [];
  return {
    id: "stand-in",
    rupeesPerMinute: 0,
    setups,
    async listen(setup, onWords: (w: HeardWords) => void) {
      setups.push(setup);
      let bytes = 0;
      let closed = false;
      const listening: Listening = {
        send(pcm) {
          if (closed) return;
          if (bytes === 0 && pcm.length > 0 && options.partial) onWords({ final: false, text: options.partial });
          bytes += pcm.length;
        },
        async finish() {
          if (closed) throw new SpeechError("The stand-in's connection is already closed.", true);
          closed = true;
          if (options.failWith) throw new SpeechError(options.failWith, true, "stand-in");
          const finals = typeof options.finals === "function" ? options.finals(setup) : options.finals;
          for (const text of finals) onWords({ final: true, text });
          return { billedSeconds: bytes / (SPEECH_SAMPLE_RATE * 2) };
        },
        close() {
          closed = true;
        },
      };
      return listening;
    },
  };
}

/** A piece-at-a-time stand-in: each piece it is sent is "heard" as the next of `words`, then as "". */
export function standInTranscriber(options: { words: string[]; failWith?: string }): Transcriber & { setups: ListenSetup[]; pieces: Uint8Array[] } {
  const setups: ListenSetup[] = [];
  const pieces: Uint8Array[] = [];
  return {
    id: "stand-in, in pieces",
    provider: "stand-in",
    model: "stand-in",
    rupeesPerMinute: 0,
    setups,
    pieces,
    async transcribe(setup, pcm) {
      if (options.failWith) throw new SpeechError(options.failWith, true, "stand-in");
      setups.push(setup);
      pieces.push(pcm);
      return { text: options.words[pieces.length - 1] ?? "", billedSeconds: pcm.length / (SPEECH_SAMPLE_RATE * 2) };
    },
  };
}
