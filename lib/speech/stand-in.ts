/**
 * A scripted speech service for tests (lib/speech/door.ts): it "hears" the
 * words it is given, whatever audio arrives, and bills the seconds of audio
 * it was sent. It lets the trial's runner and later Rahat's voice screens be
 * tested with no paid call.
 */
import { SPEECH_SAMPLE_RATE, SpeechError, type HeardWords, type ListenSetup, type Listening, type SpeechService } from "./door";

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
