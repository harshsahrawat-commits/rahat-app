/**
 * Plays one recording to a speech service the way Rahat would send a teacher's
 * speech, and collects the words: what the voice trial and the ten-second
 * check (`npm run speech:trial`, `npm run speech:check`) do with each
 * recording. `playInPieces` cuts it at the pauses exactly as Rahat's screens
 * do (lib/speech/pieces.ts) and sends one piece at a time; `playRecording`
 * streams it live, 100 ms at a time, at real speed. Either way the delay
 * measured is the one a teacher would see after she stops speaking.
 */
import { CHUNK_BYTES, SPEECH_SAMPLE_RATE, SpeechError, type ListenSetup, type SpeechService, type Transcriber } from "./door";
import { PIECE_PAUSE_MS, cutIntoPieces } from "./pieces";

export type Played = {
  /** The final words, joined in the order they came. */
  transcript: string;
  /**
   * The delay a teacher would see after her last word, in milliseconds. Live:
   * from the end of the last loud stretch of the recording, sent at real
   * speed, to the last final words; null when nothing came back or the play
   * was not at real speed. In pieces: the pause that ends the last piece plus
   * Sarvam's answer to it; null when the recording had no speech to send.
   */
  latencyMs: number | null;
  billedSeconds: number | null;
  /** The partial guesses seen, for the check's report (none in pieces). */
  partials: number;
  /** How many requests the recording took: 1 live, one per piece in pieces. */
  pieces: number;
  /**
   * The words of each piece that came back with words, in order (live: each final), as a screen gets them one
   * piece at a time: the voice trial reads the class attendance page's lines this way (lib/speech/trial.ts).
   */
  pieceWords: string[];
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
 * A turnstile that lets one caller through every `gapMs`, however many wait
 * at once: the trial's workers share one so their requests stay under a
 * service's limit for a minute (Sarvam's one-request speech-to-text takes 60
 * a minute on pay as you go), or its connections stay spread out.
 */
export function pacer(gapMs: number, now: () => number = Date.now): () => Promise<void> {
  let last = -Infinity;
  return async () => {
    const at = Math.max(now(), last + gapMs);
    last = at;
    const wait = at - now();
    if (wait > 0) await sleep(wait);
  };
}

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
    return { transcript: finals.join(" "), latencyMs, billedSeconds, partials, pieces: 1, pieceWords: finals };
  } finally {
    listening.close();
  }
}

type PieceOptions = {
  /** The pause that ends a piece; Rahat's own by default. */
  pauseMs?: number;
  /** Awaited before each request, so a caller can spread requests out. */
  beforeEach?: () => Promise<void>;
  timeoutMs?: number;
  now?: () => number;
};

/**
 * Cuts a recording into pieces as Rahat would and sends them one at a time.
 * The delay is the one a teacher sees after her last word: Rahat waits for the
 * pause that ends the piece, then for Sarvam's answer to that last piece.
 * A recording with no speech in it sends nothing.
 */
export async function playInPieces(transcriber: Transcriber, setup: ListenSetup, pcm: Uint8Array, options: PieceOptions = {}): Promise<Played> {
  const now = options.now ?? (() => performance.now());
  const pauseMs = options.pauseMs ?? PIECE_PAUSE_MS;
  const pieces = cutIntoPieces(pcm, { pauseMs });
  const words: string[] = [];
  let billedSeconds = 0;
  let lastAnswerMs: number | null = null;
  for (const piece of pieces) {
    await options.beforeEach?.();
    const sent = now();
    const heard = await transcriber.transcribe(setup, piece.pcm, options.timeoutMs);
    lastAnswerMs = now() - sent;
    billedSeconds += heard.billedSeconds;
    if (heard.text.trim()) words.push(heard.text.trim());
  }
  return {
    transcript: words.join(" "),
    latencyMs: lastAnswerMs === null ? null : Math.round(pauseMs + lastAnswerMs),
    billedSeconds,
    partials: 0,
    pieces: pieces.length,
    pieceWords: words,
  };
}
