/**
 * Hearing one piece of a person's speech on Rahat's server: what
 * app/api/speech/route.ts does with each piece the browser cuts at a pause
 * (lib/speech/pieces.ts). It reads the piece, checks the person belongs to the
 * school on the side they speak from, sends it to the speech service with the
 * names on their page, and records its seconds and cost (speech_uses: numbers
 * only, never the words or the sound). The words go back to the page, which
 * does the rest (the spoken-marks reader, the bar's box); Rahat keeps no
 * recording.
 *
 * Kept apart from the route so it can be tested without a network: the route
 * hands it the person's own check, the service and the recorder.
 */
import { MAX_PIECE_MS } from "./pieces";
import { SPEECH_SAMPLE_RATE, SpeechError, type ListenSetup, type Transcriber } from "./door";
import { decodeWav } from "./wav";

export type SpeechSide = "staff" | "parent";

/** What a person is shown when a piece is refused or fails. No "AI": screens show these words as they are. */
export const SPEECH_WORDS = {
  badPiece: "That recording couldn't be read. Try again.",
  signIn: "Sign in again to use your voice.",
  notYours: "Your voice can't be used for this school.",
  tooMany: "That's a lot of speech at once. Wait a moment, then carry on.",
  notOn: "Voice isn't switched on for Rahat yet.",
  notHeard: "Rahat couldn't write that down. Say it again.",
  tryAgain: "Rahat couldn't be reached. Try again.",
} as const;

/** The most names a page sends with a piece: a big Section's children and its staff, with room to spare. */
export const MAX_NAMES = 500;
/** The longest name a piece may carry; the browser shortens longer ones before sending (lib/speech/listen.ts). */
export const MAX_NAME_LENGTH = 100;
/** The shortest piece the browser cuts: five loud 20 ms frames (lib/speech/pieces.ts). */
const MIN_PIECE_SECONDS = 0.1;
/** A WAV of MAX_PIECE_MS at 16 kHz is about 800 KB; anything far beyond is not a piece. */
export const MAX_PIECE_BYTES = 44 + (SPEECH_SAMPLE_RATE * 2 * MAX_PIECE_MS) / 1000 + 4096;

export type Piece = {
  schoolId: string;
  side: SpeechSide;
  /** The page spoken on, as the browser names it: a path, kept short. */
  place: string | null;
  names: string[];
  /** 16 kHz, 16-bit mono samples. */
  pcm: Uint8Array;
  seconds: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A page's path, with nothing the database would refuse to store (no control characters). */
const PLACE = /^\/[^\u0000-\u001f\u007f]{0,299}$/;

/**
 * The piece in a request's form, or null when it is not one: `school` (the
 * school's id), `side`, `place`, `names` (a JSON list) and `audio` (a WAV of
 * 16 kHz, 16-bit mono speech, from 0.1 seconds to MAX_PIECE_MS long).
 */
export async function readPiece(form: FormData): Promise<Piece | null> {
  const school = form.get("school");
  const side = form.get("side");
  const place = form.get("place");
  const namesField = form.get("names");
  const audio = form.get("audio");
  if (typeof school !== "string" || !UUID.test(school)) return null;
  if (side !== "staff" && side !== "parent") return null;
  if (!(audio instanceof Blob) || audio.size === 0 || audio.size > MAX_PIECE_BYTES) return null;

  let names: unknown = [];
  if (typeof namesField === "string" && namesField !== "") {
    try {
      names = JSON.parse(namesField);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(names) || names.length > MAX_NAMES) return null;
  if (!names.every((n) => typeof n === "string" && n.trim().length > 0 && n.length <= MAX_NAME_LENGTH)) return null;

  let pcm: Uint8Array;
  try {
    const wav = decodeWav(new Uint8Array(await audio.arrayBuffer()));
    if (wav.sampleRate !== SPEECH_SAMPLE_RATE || wav.channels !== 1 || wav.bitsPerSample !== 16) return null;
    // Half a sample means the recording was cut short; it is not a piece.
    if (wav.pcm.length % 2 !== 0) return null;
    pcm = wav.pcm;
  } catch {
    return null;
  }
  const seconds = pcm.length / (SPEECH_SAMPLE_RATE * 2);
  if (seconds < MIN_PIECE_SECONDS || seconds * 1000 > MAX_PIECE_MS) return null;

  return {
    schoolId: school.toLowerCase(),
    side,
    place: typeof place === "string" && PLACE.test(place) ? place : null,
    names: names.map((n: string) => n.trim()),
    pcm,
    seconds,
  };
}

export type SpeechUse = {
  schoolId: string;
  userId: string;
  side: SpeechSide;
  place: string | null;
  provider: string;
  model: string;
  seconds: number;
  costInr: number;
};

export type HearDeps = {
  /** Whether the person belongs to the school on that side today (memory_side_open), asked as them. */
  belongs: (schoolId: string, side: SpeechSide) => Promise<"yes" | "no" | "try_again">;
  /** The speech service, or null when its key is not set on this server. */
  transcriber: Transcriber | null;
  /** Writes the row in speech_uses, as Rahat's server. */
  record: (use: SpeechUse) => Promise<void>;
  /**
   * The school's own words for Sarvam (lib/speech/school-words.ts), read as
   * the person, so only what they can already see. Asked only for staff, and
   * only once they are known to belong to the school.
   */
  schoolWords?: (schoolId: string) => Promise<string[]>;
  /** For the logs when a record fails; the person still gets their words. */
  log?: (message: string) => void;
};

export type Heard = { ok: true; words: string } | { ok: false; status: number; error: string };

/** Rupees before GST for a piece of `seconds` at `perMinute`, to the paisa's hundredth. */
export function pieceCost(seconds: number, perMinute: number): number {
  return Math.round((seconds / 60) * perMinute * 10000) / 10000;
}

/** One piece, from a person already signed in: their words, or why not. */
export async function hearPiece(userId: string, piece: Piece, deps: HearDeps): Promise<Heard> {
  const belongs = await deps.belongs(piece.schoolId, piece.side);
  if (belongs === "try_again") return { ok: false, status: 502, error: SPEECH_WORDS.tryAgain };
  if (belongs === "no") return { ok: false, status: 403, error: SPEECH_WORDS.notYours };
  if (!deps.transcriber) return { ok: false, status: 503, error: SPEECH_WORDS.notOn };

  const transcriber = deps.transcriber;
  /** Counts a piece Sarvam bills: its seconds and cost, never its words. A failed count is logged, not shown. */
  const count = async (billedSeconds: number) => {
    const seconds = Math.round(billedSeconds * 100) / 100;
    if (seconds <= 0) return;
    try {
      await deps.record({
        schoolId: piece.schoolId,
        userId,
        side: piece.side,
        place: piece.place,
        provider: transcriber.provider,
        model: transcriber.model,
        seconds,
        costInr: pieceCost(seconds, transcriber.rupeesPerMinute),
      });
    } catch (error) {
      deps.log?.(`[speech] a piece's cost was not recorded: ${error instanceof Error ? error.message : "error"}`);
    }
  };

  // The school's own words help Sarvam spell a subject or a test; a failed read never stops the person being heard.
  let setup: ListenSetup = { names: piece.names, language: "en-IN" };
  if (piece.side === "staff" && deps.schoolWords) {
    let words: string[] = [];
    try {
      words = await deps.schoolWords(piece.schoolId);
    } catch (error) {
      deps.log?.(`[speech] the school's own words were not read: ${error instanceof Error ? error.message : "error"}`);
    }
    setup = { ...setup, words };
  }

  let heard: { text: string; billedSeconds: number };
  try {
    heard = await transcriber.transcribe(setup, piece.pcm);
  } catch (error) {
    // The service's own reason goes to the logs; the person is asked to say it again.
    deps.log?.(`[speech] the service did not write a piece down: ${error instanceof SpeechError ? `${error.code ?? "-"} ${error.message}` : "error"}`);
    // Sarvam answered with nothing Rahat could read (it billed the piece), or may have finished after
    // Rahat stopped waiting (it may have): the piece is counted, so the count is never below Sarvam's bill.
    if (error instanceof SpeechError && (error.code === "unreadable" || error.code === "timeout")) await count(piece.seconds);
    // Sarvam takes so many pieces a minute for the whole of Rahat (60 on pay as you go): saying it
    // again at once would only be refused again, so the person is asked to wait a moment.
    if (error instanceof SpeechError && error.code === 429) return { ok: false, status: 429, error: SPEECH_WORDS.tooMany };
    return { ok: false, status: 502, error: SPEECH_WORDS.notHeard };
  }

  await count(heard.billedSeconds);
  return { ok: true, words: heard.text.trim() };
}
