/**
 * The speech door: the one shape every speech service Rahat listens through
 * takes, so the rest of Rahat (the spoken-marks reader, the bar, the boxes)
 * never names a vendor. A service only turns a teacher's speech into words;
 * Claude does all the thinking (the owner's answer 1a, 14 November 2026). The
 * owner chose Sarvam alone (14 November 2026: "I don't want to spend my money
 * across ElevenLabs or any other voice models"), so lib/speech/sarvam.ts is
 * the one real service, with a scripted stand-in (lib/speech/stand-in.ts) for
 * tests. Keeping the door means a later change of service touches one file.
 */

/** Every service is sent 16 kHz, 16-bit, mono samples, little-endian. */
export const SPEECH_SAMPLE_RATE = 16000;

/** 100 ms of audio at SPEECH_SAMPLE_RATE: the chunk size services are fed. */
export const CHUNK_BYTES = (SPEECH_SAMPLE_RATE * 2) / 10;

/** How many terms the service can be told to expect (Sarvam's limit), "Rahat" being the first. */
export const MAX_KEYTERMS = 50;

/** What a service heard: a partial guess while the teacher speaks, then the final words of a stretch of speech. */
export type HeardWords = { final: boolean; text: string };

export type ListenSetup = {
  /**
   * The names on the page (the children of the open mark sheet, the staff),
   * for a service that can be told which words to expect. Spellings as the
   * page shows them.
   */
  names: string[];
  /**
   * The school's own words (its subjects, its Classes, the codes in its
   * tests' names such as "UT-2"), told after the names while there is room.
   * None comes from a table about a person, and a test gives only its codes,
   * so a test a teacher named after a child does not send the child's name
   * (lib/speech/school-words.ts).
   */
  words?: string[];
  /** The language the teacher speaks: Indian English for now. */
  language: "en-IN";
};

/** One open conversation with a service. */
export interface Listening {
  /** Sends the next samples (any length; services are fed CHUNK_BYTES at a time). */
  send(pcm: Uint8Array): void;
  /**
   * Says the teacher has stopped and waits for the last words. Resolves with
   * the seconds of audio the service will bill for, or null when it did not
   * say. Rejects with a SpeechError when the service fails or takes longer
   * than `timeoutMs`.
   */
  finish(timeoutMs: number): Promise<{ billedSeconds: number | null }>;
  /** Hangs up without waiting. */
  close(): void;
}

export interface SpeechService {
  /** Which service and model, for reports: "sarvam saaras:v4". */
  id: string;
  /** What a minute of listening costs, in rupees before GST. */
  rupeesPerMinute: number;
  /** Opens a conversation; resolves once the service is ready for samples. */
  listen(setup: ListenSetup, onWords: (words: HeardWords) => void, onError: (error: SpeechError) => void): Promise<Listening>;
}

/**
 * The other way in, a piece at a time: one stretch of speech, cut at a pause
 * (lib/speech/pieces.ts), written down in one request. Rahat's screens use
 * this, because a browser cannot be handed a service's live connection
 * without its key (lib/speech/sarvam.ts says why).
 */
export interface Transcriber {
  /** Which service and model, for reports: "sarvam saaras:v4, in pieces". */
  id: string;
  /** The company and its model, as Rahat's record of speech time keeps them: "sarvam", "saaras:v4". */
  provider: string;
  model: string;
  /** What a minute of speech costs, in rupees before GST. */
  rupeesPerMinute: number;
  /**
   * Writes down one piece (16 kHz, 16-bit mono, at most MAX_PIECE_MS long).
   * Resolves with the words and the seconds of audio sent, which is what the
   * service bills; rejects with a SpeechError when the service refuses or
   * takes longer than `timeoutMs`.
   */
  transcribe(setup: ListenSetup, pcm: Uint8Array, timeoutMs?: number): Promise<{ text: string; billedSeconds: number }>;
}

/** A service's refusal or failure, with its own code, said in words a teacher could be shown. */
export class SpeechError extends Error {
  constructor(
    message: string,
    /** True when the conversation is over and must be opened again. */
    readonly fatal: boolean,
    /** The service's own code (a WebSocket close code, an error code), for the logs. */
    readonly code: string | number | null = null,
  ) {
    super(message);
    this.name = "SpeechError";
  }
}
