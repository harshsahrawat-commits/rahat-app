/**
 * Plays one recording to a speech service as a live microphone would, 100 ms
 * at a time, and collects the final words: what the voice trial and the
 * ten-second check (`npm run speech:trial`, `npm run speech:check`) do with
 * each recording. At real speed the service hears it as it would hear a
 * teacher, so the time from the end of the speech to the last words is the
 * delay a teacher would see.
 */
import { CHUNK_BYTES, SPEECH_SAMPLE_RATE, SpeechError, type ListenSetup, type SpeechService } from "./door";

export type Played = {
  /** The final words, joined in the order they came. */
  transcript: string;
  /**
   * From the moment the speaker stopped speaking (the end of the last loud
   * stretch of the recording, sent at real speed) to the last final words, in
   * milliseconds; null when nothing came back or the play was not at real speed.
   */
  latencyMs: number | null;
  billedSeconds: number | null;
  /** The partial guesses seen, for the check's report. */
  partials: number;
};

type PlayOptions = {
  /** Send at the pace of speech (the trial) or as fast as possible (tests). */
  realTime: boolean;
  /** How long to wait for the last words once the samples are sent. */
  finishTimeoutMs?: number;
  now?: () => number;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Where the speech in a recording ends, in milliseconds from its start: the
 * end of the last 20 ms frame at least a tenth as loud as the loudest frame,
 * so a fan or a TV behind the speaker does not count as speech. 16-bit mono.
 */
export function speechEndMs(pcm: Uint8Array): number {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const frameSamples = SPEECH_SAMPLE_RATE / 50;
  const levels: number[] = [];
  for (let at = 0; at + frameSamples * 2 <= pcm.length; at += frameSamples * 2) {
    let sum = 0;
    for (let k = 0; k < frameSamples; k++) {
      const v = view.getInt16(at + k * 2, true);
      sum += v * v;
    }
    levels.push(Math.sqrt(sum / frameSamples));
  }
  const loudest = Math.max(0, ...levels);
  if (loudest === 0) return 0;
  let last = levels.length - 1;
  while (last >= 0 && levels[last] < loudest / 10) last--;
  return (last + 1) * 20;
}

export async function playRecording(service: SpeechService, setup: ListenSetup, pcm: Uint8Array, options: PlayOptions): Promise<Played> {
  const now = options.now ?? (() => performance.now());
  const finals: string[] = [];
  let partials = 0;
  let lastFinalAt: number | null = null;
  let failure: SpeechError | null = null;
  const listening = await service.listen(
    setup,
    (words) => {
      if (words.final) {
        // An empty final (some services send one when the stream ends) is not words, and does not count towards the delay.
        if (words.text.trim()) {
          finals.push(words.text.trim());
          lastFinalAt = now();
        }
      } else partials++;
    },
    (error) => {
      if (error.fatal) failure = error;
    },
  );
  try {
    const started = now();
    const chunkMs = (CHUNK_BYTES / (SPEECH_SAMPLE_RATE * 2)) * 1000;
    for (let at = 0, k = 0; at < pcm.length; at += CHUNK_BYTES, k++) {
      if (failure) throw failure;
      listening.send(pcm.subarray(at, at + CHUNK_BYTES));
      if (options.realTime) {
        // Keep to the clock rather than adding up delays, so a long recording does not drift slow.
        const due = started + (k + 1) * chunkMs;
        const wait = due - now();
        if (wait > 0) await sleep(wait);
      }
    }
    const { billedSeconds } = await listening.finish(options.finishTimeoutMs ?? 15000);
    if (failure) throw failure;
    const last: number | null = lastFinalAt;
    const stoppedAt = started + speechEndMs(pcm);
    const latencyMs = options.realTime && last !== null ? Math.max(0, Math.round(last - stoppedAt)) : null;
    return { transcript: finals.join(" "), latencyMs, billedSeconds, partials };
  } finally {
    listening.close();
  }
}
