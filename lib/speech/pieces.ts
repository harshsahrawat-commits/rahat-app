/**
 * Cutting a teacher's speech into pieces at her pauses. Rahat sends Sarvam one
 * piece at a time (lib/speech/sarvam.ts, `sarvamTranscriber`): Sarvam offers no
 * short-lived pass a browser could open its live connection with, and its
 * one-request speech-to-text takes the names list for certain and pieces under
 * 30 seconds. So the browser listens, cuts a piece when she pauses (or lets go
 * of the key, or presses Stop), and Rahat's server writes each piece down while
 * she carries on. The voice trial cuts its recordings with this same code, so
 * it measures what a school will get.
 *
 * A 20 ms frame counts as speech when it is clearly louder than the room: three
 * times the room's level, and never below a floor so a silent room is not
 * "speech". The room's level is the quietest frame of the last five seconds:
 * speech always dips between words, so a fan or a TV becomes the room's level
 * within five seconds and a long sentence never does. For the first five
 * seconds, before that window is full, the room is taken as no louder than a
 * quiet classroom, so a teacher who starts speaking the moment she presses is
 * heard from her first word. Once the room's own level is known, what those
 * first seconds took as speech is judged again against it, so a cooler or
 * traffic heard from the first moment is not sent to Sarvam, and paid for, as
 * speech.
 */
import { SPEECH_SAMPLE_RATE } from "./door";

/** How long a quiet stretch ends a piece: longer than the gap between words, about a breath between marks. */
export const PIECE_PAUSE_MS = 700;

/** The longest piece: Sarvam's one-request speech-to-text takes under 30 seconds. */
export const MAX_PIECE_MS = 25_000;

const FRAME_MS = 20;
const FRAME_BYTES = (SPEECH_SAMPLE_RATE * 2 * FRAME_MS) / 1000;
/** Kept before the first loud frame and after the last, so the first and last sounds of a word are not clipped. */
const LEAD_FRAMES = 10;
const TAIL_FRAMES = 10;
/** Below this level (16-bit RMS, about -47 dBFS) a frame is never speech. */
const SPEECH_FLOOR = 150;
/** A frame is speech when this many times louder than the room. */
const OVER_ROOM = 3;
/** A piece with less speech than this is a click or a cough, and is dropped. */
const MIN_SPEECH_FRAMES = 5;
/** The room's level is the quietest frame in this many (five seconds). */
const ROOM_FRAMES = 250;
/** Until ROOM_FRAMES are heard, the room is taken as no louder than this (about -38 dBFS). */
const QUIET_ROOM = 400;

export type Piece = {
  /** The samples: 16 kHz, 16-bit mono. */
  pcm: Uint8Array;
  /** Milliseconds from the start of listening to the end of the piece's last loud frame. */
  speechEndMs: number;
};

type Frame = { bytes: Uint8Array; loudness: number; speech: boolean };

function level(frame: Uint8Array): number {
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  let sum = 0;
  for (let at = 0; at < frame.length; at += 2) {
    const v = view.getInt16(at, true);
    sum += v * v;
  }
  return Math.sqrt(sum / (frame.length / 2));
}

function join(frames: Frame[]): Uint8Array {
  const out = new Uint8Array(frames.length * FRAME_BYTES);
  frames.forEach((f, k) => out.set(f.bytes, k * FRAME_BYTES));
  return out;
}

export class PieceCutter {
  private readonly pauseFrames: number;
  private readonly maxFrames: number;
  private readonly onPiece: (piece: Piece) => void;
  /** Bytes short of a whole frame, kept for the next push. */
  private rest = new Uint8Array(0);
  /** Frames heard so far, counted from the start of listening. */
  private heard = 0;
  /** The levels of the last ROOM_FRAMES frames. */
  private levels: number[] = [];
  /** The last few quiet frames before speech starts. */
  private lead: Frame[] = [];
  /** The piece being heard, or null between pieces. */
  private piece: Frame[] | null = null;
  /** In the piece: the index after its last loud frame. */
  private speechEnd = 0;

  constructor(options: { onPiece: (piece: Piece) => void; pauseMs?: number; maxMs?: number }) {
    this.onPiece = options.onPiece;
    this.pauseFrames = Math.max(1, Math.round((options.pauseMs ?? PIECE_PAUSE_MS) / FRAME_MS));
    this.maxFrames = Math.max(this.pauseFrames + 1, Math.floor((options.maxMs ?? MAX_PIECE_MS) / FRAME_MS));
  }

  /** The next samples from the microphone, any length. */
  push(pcm: Uint8Array): void {
    let bytes = pcm;
    if (this.rest.length > 0) {
      bytes = new Uint8Array(this.rest.length + pcm.length);
      bytes.set(this.rest);
      bytes.set(pcm, this.rest.length);
    }
    let at = 0;
    for (; at + FRAME_BYTES <= bytes.length; at += FRAME_BYTES) this.frame(bytes.slice(at, at + FRAME_BYTES));
    this.rest = bytes.slice(at);
  }

  /** She let go of the key or pressed Stop: the piece being heard is sent as it is. */
  flush(): void {
    if (this.piece) this.send(this.piece.length);
    this.piece = null;
    this.lead = [];
  }

  private frame(bytes: Uint8Array): void {
    this.heard++;
    const loudness = level(bytes);
    this.levels.push(loudness);
    if (this.levels.length > ROOM_FRAMES) this.levels.shift();
    let room = Math.min(...this.levels);
    if (this.heard <= ROOM_FRAMES) room = Math.min(room, QUIET_ROOM);
    const over = Math.max(SPEECH_FLOOR, room * OVER_ROOM);
    if (this.heard === ROOM_FRAMES + 1) this.judgeAgain(over);
    const speech = loudness >= over;
    const frame = { bytes, loudness, speech };

    if (!this.piece) {
      if (!speech) {
        this.lead.push(frame);
        if (this.lead.length > LEAD_FRAMES) this.lead.shift();
        return;
      }
      this.piece = [...this.lead];
      this.lead = [];
    }
    this.piece.push(frame);
    if (speech) this.speechEnd = this.piece.length;
    if (this.piece.length - this.speechEnd >= this.pauseFrames) {
      // A pause: send what was said, and keep the quiet as the lead of whatever comes next.
      const quiet = this.piece.slice(this.speechEnd);
      this.send(this.piece.length);
      this.piece = null;
      this.lead = quiet.slice(-LEAD_FRAMES);
    } else if (this.piece.length >= this.maxFrames) {
      // Too long for one request: cut at the last quiet frame in its second half, or here if she never paused.
      let cut = this.piece.length;
      for (let k = this.piece.length - 1; k >= this.piece.length / 2; k--) {
        if (!this.piece[k].speech) {
          cut = k + 1;
          break;
        }
      }
      const carried = this.piece.slice(cut);
      this.send(cut);
      this.piece = carried.length > 0 ? carried : null;
      this.speechEnd = carried.reduce((end, f, k) => (f.speech ? k + 1 : end), 0);
    }
  }

  /**
   * The first five seconds were judged against a quiet classroom. Now the
   * room's own level is known: a frame heard then stays speech only if it is
   * louder than this room too. A piece left with no speech is dropped, and one
   * that kept some starts a little before its first loud frame.
   */
  private judgeAgain(over: number): void {
    if (!this.piece) return;
    for (const f of this.piece) f.speech = f.speech && f.loudness >= over;
    const first = this.piece.findIndex((f) => f.speech);
    if (first < 0) {
      this.lead = this.piece.slice(-LEAD_FRAMES);
      this.piece = null;
      return;
    }
    this.piece = this.piece.slice(Math.max(0, first - LEAD_FRAMES));
    this.speechEnd = this.piece.reduce((end, f, k) => (f.speech ? k + 1 : end), 0);
  }

  /** Sends the piece's first `upTo` frames, ending a little after its last loud frame. */
  private send(upTo: number): void {
    const piece = this.piece!;
    const frames = piece.slice(0, upTo);
    const loud = frames.reduce((end, f, k) => (f.speech ? k + 1 : end), 0);
    const speechFrames = frames.filter((f) => f.speech).length;
    if (speechFrames < MIN_SPEECH_FRAMES) return;
    const kept = frames.slice(0, Math.min(frames.length, loud + TAIL_FRAMES));
    // Frames heard before this piece's first frame, plus its loud part: where the speech ended on the listening clock.
    const firstFrame = this.heard - piece.length;
    this.onPiece({ pcm: join(kept), speechEndMs: (firstFrame + loud) * FRAME_MS });
  }
}

/** A whole recording cut as Rahat would cut it live: what the voice trial sends. */
export function cutIntoPieces(pcm: Uint8Array, options: { pauseMs?: number; maxMs?: number } = {}): Piece[] {
  const pieces: Piece[] = [];
  const cutter = new PieceCutter({ ...options, onPiece: (p) => pieces.push(p) });
  cutter.push(pcm);
  cutter.flush();
  return pieces;
}
