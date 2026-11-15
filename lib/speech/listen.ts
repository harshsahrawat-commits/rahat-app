/**
 * Listening in the browser: what the Speak control (components/speech/useSpeak.ts)
 * does between the teacher pressing it and the words coming back. It opens
 * the microphone with Rahat's settings (lib/speech/microphone.json), turns
 * what it hears into 16 kHz, 16-bit mono samples, cuts them into pieces at
 * her pauses (lib/speech/pieces.ts) and sends each piece to Rahat's speech
 * route (app/api/speech/route.ts), which has Sarvam write it down. Nothing is
 * kept: a piece lives in the page only until it is sent.
 *
 * The answers come back in the order she spoke, even when a later piece is
 * written down first, because the spoken-marks reader needs her words in
 * order ("Aarav" at the end of one piece, "forty-two" at the start of the
 * next).
 *
 * Listening stops by itself after a minute without words the page could
 * use (the page says which words were for it), so a microphone left on in a
 * staff room does not keep sending the room's talk to be written down, and
 * when the microphone goes away (unplugged, or taken by another app).
 *
 * The parts that need no microphone (names, samples, answers, order) are
 * plain functions, tested in listen.test.ts; `startListening` needs a real
 * browser and is checked in Chrome on the Mac.
 */
import { SPEECH_SAMPLE_RATE } from "./door";
import { MAX_NAMES, MAX_NAME_LENGTH, SPEECH_WORDS, type SpeechSide } from "./hear";
import { MICROPHONE } from "./microphone";
import { PieceCutter } from "./pieces";
import { encodeWav } from "./wav";

/** Where pieces go. */
export const SPEECH_ROUTE = "/api/speech";

/** The audio worklet that hands the page each block of the microphone's samples (public/listener-worklet.js). */
export const LISTENER_WORKLET_URL = "/listener-worklet.js";

/**
 * Listening stops after this long without words the page could use: nothing
 * said, or only the room's own talk, which a staff room has plenty of.
 */
export const QUIET_STOP_MS = 60_000;

/** What the page shows for a problem in the browser itself. No "AI": these are shown as they are. */
export const SPEAK_WORDS = {
  unsupported: "This browser can't listen. Open Rahat in Chrome, Edge or Safari.",
  notAllowed: "Rahat wasn't allowed to use the microphone. Allow it from the icon in the address bar, then press the button again.",
  noMicrophone: "No microphone was found. Connect one, then press the button again.",
  micBusy: "Another app is using the microphone. Close it, then press the button again.",
  cantListen: "The microphone couldn't be opened. Press the button again.",
  quiet: "Stopped listening after a minute with nothing for this page.",
  lost: "The microphone stopped. Press the button to listen again.",
  offline: "Rahat couldn't be reached. Check the connection, then say it again.",
} as const;

/** A problem opening the microphone, in the words the page shows. */
export class ListenProblem extends Error {}

/** The words for a microphone the browser would not open, by the error's name (MDN, getUserMedia exceptions). */
export function listenProblem(error: unknown): string {
  const name = error && typeof error === "object" && "name" in error ? String((error as { name: unknown }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError") return SPEAK_WORDS.notAllowed;
  if (name === "NotFoundError" || name === "OverconstrainedError") return SPEAK_WORDS.noMicrophone;
  if (name === "NotReadableError" || name === "AbortError") return SPEAK_WORDS.micBusy;
  return SPEAK_WORDS.cantListen;
}

/**
 * The page's names as the speech route takes them: spaces tidied, blank ones
 * dropped, each at most MAX_NAME_LENGTH characters (cut at a word where it
 * can be), no repeats, and at most MAX_NAMES. The route refuses a whole piece
 * over one blank or over-long name, and a child's name can be up to 120
 * characters at admission, so the page shortens rather than sends it as it is.
 */
export function speechNames(names: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of names) {
    let name = raw.replace(/\s+/g, " ").trim();
    if (name.length > MAX_NAME_LENGTH) {
      const cut = name.slice(0, MAX_NAME_LENGTH + 1);
      const space = cut.lastIndexOf(" ");
      name = (space > 0 ? cut.slice(0, space) : name.slice(0, MAX_NAME_LENGTH)).trim();
    }
    if (name === "" || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
    if (out.length === MAX_NAMES) break;
  }
  return out;
}

/**
 * The microphone's samples (floats from -1 to 1, at the browser's rate) as
 * 16-bit little-endian samples at 16 kHz, a block at a time. Chrome hears at
 * 16 kHz itself when asked, and then this only converts; a browser that
 * cannot hears at its own rate (often 48 kHz), and each sample out is the
 * average of the samples in it covers, as the recording page does
 * (scripts/speech/record-page.mjs, toPcm16), which keeps the high hiss out.
 */
export class Resampler {
  private readonly ratio: number;
  /** Samples heard but not yet used, and the index (from the start of listening) of the first. */
  private held = new Float32Array(0);
  private heldFrom = 0;
  /** Samples made so far. */
  private made = 0;

  constructor(fromRate: number, toRate: number = SPEECH_SAMPLE_RATE) {
    this.ratio = fromRate / toRate;
  }

  push(block: Float32Array): Uint8Array {
    const all = new Float32Array(this.held.length + block.length);
    all.set(this.held);
    all.set(block, this.held.length);
    const values: number[] = [];
    for (;;) {
      const start = Math.floor(this.made * this.ratio);
      const end = Math.max(start + 1, Math.floor((this.made + 1) * this.ratio));
      if (end > this.heldFrom + all.length) break;
      let sum = 0;
      for (let k = start; k < end; k++) sum += all[k - this.heldFrom];
      values.push(sum / (end - start));
      this.made++;
    }
    const keep = Math.floor(this.made * this.ratio) - this.heldFrom;
    this.held = all.slice(keep);
    this.heldFrom += keep;

    const out = new Uint8Array(values.length * 2);
    const view = new DataView(out.buffer);
    values.forEach((value, k) => {
      const v = Math.max(-1, Math.min(1, value));
      view.setInt16(k * 2, v < 0 ? Math.round(v * 32768) : Math.round(v * 32767), true);
    });
    return out;
  }
}

/** Who is speaking, from where: the fields the speech route reads with each piece. */
export type PieceAddress = { schoolId: string; side: SpeechSide; place: string | null; names: string[] };

/**
 * What came back for a piece: its words, or what to show. `stop` is true when
 * carrying on cannot help (signed out, not this school's, voice not switched
 * on), so the page stops listening.
 */
export type PieceAnswer = { ok: true; words: string } | { ok: false; error: string; stop: boolean };

const STOP_STATUSES = new Set([401, 403, 503]);

/** Sends one piece to the speech route and reads its answer. Never throws: a failure is an answer with words to show. */
export async function sendPiece(pcm: Uint8Array, to: PieceAddress, post: typeof fetch = fetch): Promise<PieceAnswer> {
  const form = new FormData();
  form.set("school", to.schoolId);
  form.set("side", to.side);
  if (to.place) form.set("place", to.place);
  form.set("names", JSON.stringify(to.names));
  const wav = encodeWav(pcm, SPEECH_SAMPLE_RATE);
  form.set("audio", new Blob([wav as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "piece.wav");

  let response: Response;
  try {
    response = await post(SPEECH_ROUTE, { method: "POST", body: form, credentials: "same-origin" });
  } catch {
    return { ok: false, error: SPEAK_WORDS.offline, stop: false };
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Not the route's answer (a proxy's error page, say): the words below.
  }
  const answer = body && typeof body === "object" ? (body as { ok?: unknown; words?: unknown; error?: unknown }) : {};
  if (response.ok && answer.ok === true && typeof answer.words === "string") return { ok: true, words: answer.words };
  const error = typeof answer.error === "string" && answer.error.trim() !== "" ? answer.error : SPEECH_WORDS.tryAgain;
  return { ok: false, error, stop: STOP_STATUSES.has(response.status) };
}

/**
 * Hands answers on in the order their pieces were sent, each as soon as it
 * and every piece before it have come back.
 */
export function inOrder<T>(deliver: (value: T) => void): (answer: Promise<T>) => void {
  let last: Promise<void> = Promise.resolve();
  return (answer) => {
    last = last
      .then(() => answer)
      .then(deliver)
      .catch((error) => console.error("A spoken answer could not be shown:", error));
  };
}

/** The current page's path, as the speech route keeps it (it ignores anything longer than 300 characters). */
export function currentPlace(): string | null {
  return typeof window === "undefined" ? null : window.location.pathname;
}

export type Listening = {
  /**
   * Stops listening. What she said since her last pause is sent as a last
   * piece, unless `sendLast` is false (the route has just refused, so it would
   * refuse that too). Safe to call twice.
   */
  stop: (sendLast?: boolean) => void;
  /** The page used the words of a piece: the minute without anything for it starts again. */
  used: () => void;
};

export type ListenHandlers = {
  /** A piece of speech, cut at a pause: 16 kHz, 16-bit mono samples. */
  onPiece: (pcm: Uint8Array) => void;
  /** Listening stopped by itself, with the words to show: a minute with nothing for the page, or the microphone went away. */
  onStopped: (why: string) => void;
};

/**
 * Opens the microphone and listens until `stop` is called, or until it stops
 * by itself (`onStopped`). Throws a ListenProblem, in words to show, when the
 * browser cannot listen or the microphone will not open. Call it from a press
 * of a button: browsers open the microphone and start sound only after one.
 */
export async function startListening(handlers: ListenHandlers): Promise<Listening> {
  if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") {
    throw new ListenProblem(SPEAK_WORDS.unsupported);
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: MICROPHONE });
  } catch (error) {
    throw new ListenProblem(listenProblem(error));
  }

  let context: AudioContext | null = null;
  const closeContext = (c: AudioContext | null) => void c?.close().catch(() => undefined);
  try {
    let source: MediaStreamAudioSourceNode;
    try {
      context = new AudioContext({ sampleRate: SPEECH_SAMPLE_RATE });
      source = context.createMediaStreamSource(stream);
    } catch {
      // This browser cannot hear at 16 kHz itself (Firefox will not join a
      // microphone to a context at another rate): hear at its own rate and convert.
      closeContext(context);
      context = new AudioContext();
      source = context.createMediaStreamSource(stream);
    }
    await context.audioWorklet.addModule(LISTENER_WORKLET_URL);
    await context.resume();

    const audio = context;
    const node = new AudioWorkletNode(audio, "rahat-listener");
    // Joined to the speakers through a silent gain, so every browser keeps the
    // worklet running; nothing is heard.
    const silent = audio.createGain();
    silent.gain.value = 0;
    const resampler = new Resampler(audio.sampleRate);
    // When the page last used words, not when a piece was last cut: talk in
    // the room is cut into pieces too, and must not keep listening going.
    let lastUsed = Date.now();
    const cutter = new PieceCutter({ onPiece: (piece) => handlers.onPiece(piece.pcm) });
    node.port.onmessage = (event: MessageEvent<Float32Array>) => cutter.push(resampler.push(event.data));
    source.connect(node);
    node.connect(silent);
    silent.connect(audio.destination);

    let stopped = false;
    const stop = (sendLast = true) => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(watch);
      node.port.onmessage = null;
      if (sendLast) cutter.flush();
      source.disconnect();
      node.disconnect();
      silent.disconnect();
      for (const track of stream.getTracks()) track.stop();
      closeContext(audio);
    };
    const stopBy = (why: string, sendLast: boolean) => {
      if (stopped) return;
      stop(sendLast);
      handlers.onStopped(why);
    };
    // After a minute with nothing for the page, what is being heard is the room: it is not sent.
    const watch = window.setInterval(() => {
      if (Date.now() - lastUsed >= QUIET_STOP_MS) stopBy(SPEAK_WORDS.quiet, false);
    }, 1000);
    for (const track of stream.getAudioTracks()) track.addEventListener("ended", () => stopBy(SPEAK_WORDS.lost, true));
    return {
      stop,
      used: () => {
        lastUsed = Date.now();
      },
    };
  } catch (error) {
    for (const track of stream.getTracks()) track.stop();
    closeContext(context);
    throw error instanceof ListenProblem ? error : new ListenProblem(SPEAK_WORDS.cantListen);
  }
}
