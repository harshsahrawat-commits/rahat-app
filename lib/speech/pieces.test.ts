import { describe, expect, it } from "vitest";
import { MAX_PIECE_MS, PieceCutter, cutIntoPieces, type Piece } from "./pieces";

/** 16 kHz samples from a list of stretches: speech is a loud tone, quiet is faint hiss at `room`. */
function audio(stretches: { ms: number; speech: boolean; room?: number }[]): Uint8Array {
  const total = stretches.reduce((n, s) => n + (s.ms * 16000) / 1000, 0);
  const out = new Uint8Array(total * 2);
  const view = new DataView(out.buffer);
  let k = 0;
  for (const s of stretches) {
    const room = s.room ?? 60;
    for (let n = 0; n < (s.ms * 16000) / 1000; n++, k++) {
      view.setInt16(k * 2, s.speech ? Math.round(6000 * Math.sin(k / 4)) : n % 2 === 0 ? room : -room, true);
    }
  }
  return out;
}

const ms = (piece: Piece) => (piece.pcm.length / 32000) * 1000;

describe("cutting speech into pieces at the pauses", () => {
  it("cuts at a pause long enough to be one, and not at the gap between words", () => {
    const pieces = cutIntoPieces(
      audio([
        { ms: 500, speech: false },
        { ms: 600, speech: true }, // "Aarav"
        { ms: 200, speech: false }, // the gap between words
        { ms: 500, speech: true }, // "forty-two"
        { ms: 1000, speech: false }, // a pause
        { ms: 700, speech: true }, // "Diya thirty-eight"
        { ms: 900, speech: false },
      ]),
    );
    expect(pieces).toHaveLength(2);
    // The first piece ends where "forty-two" ends, on the listening clock.
    expect(pieces[0].speechEndMs).toBe(1800);
    expect(pieces[1].speechEndMs).toBe(3500);
  });

  it("keeps a little quiet either side of the speech, and none of the pause", () => {
    const [piece] = cutIntoPieces(audio([{ ms: 1000, speech: false }, { ms: 600, speech: true }, { ms: 1500, speech: false }]));
    // 200 ms before, the 600 ms of speech, 200 ms after: the pause is not sent, so it is not paid for.
    expect(ms(piece)).toBe(1000);
  });

  it("hears a teacher who starts speaking the moment she presses", () => {
    const [piece] = cutIntoPieces(audio([{ ms: 2000, speech: true }, { ms: 1000, speech: false }]));
    expect(piece.speechEndMs).toBe(2000);
    expect(ms(piece)).toBe(2200);
  });

  it("sends nothing for a silent room, a fan, or a click", () => {
    expect(cutIntoPieces(audio([{ ms: 3000, speech: false }]))).toEqual([]);
    expect(cutIntoPieces(audio([{ ms: 3000, speech: false, room: 900 }]))).toEqual([]);
    expect(cutIntoPieces(audio([{ ms: 1000, speech: false }, { ms: 40, speech: true }, { ms: 1000, speech: false }]))).toEqual([]);
  });

  it("hears speech over a fan once it has the room's level", () => {
    const pieces = cutIntoPieces(audio([{ ms: 1500, speech: false, room: 900 }, { ms: 600, speech: true }, { ms: 1000, speech: false, room: 900 }]));
    expect(pieces).toHaveLength(1);
  });

  it("never sends a piece longer than Sarvam takes, cutting at a breath when there is one", () => {
    // 40 seconds of reading with a short breath every 4 seconds, never a full pause.
    const stretches = Array.from({ length: 10 }, () => [
      { ms: 3800, speech: true },
      { ms: 200, speech: false },
    ]).flat();
    const pieces = cutIntoPieces(audio(stretches));
    expect(pieces.length).toBeGreaterThan(1);
    for (const p of pieces) expect(ms(p)).toBeLessThanOrEqual(MAX_PIECE_MS);
    // Every second of speech is in some piece.
    expect(pieces.reduce((n, p) => n + ms(p), 0)).toBeGreaterThanOrEqual(38_000);
  });

  it("sends what was said when the teacher lets go, without waiting for a pause", () => {
    const pieces: Piece[] = [];
    const cutter = new PieceCutter({ onPiece: (p) => pieces.push(p) });
    const sound = audio([{ ms: 300, speech: false }, { ms: 800, speech: true }]);
    // The microphone's samples arrive in odd-sized parts.
    for (let at = 0; at < sound.length; at += 2730) cutter.push(sound.subarray(at, at + 2730));
    expect(pieces).toEqual([]);
    cutter.flush();
    expect(pieces).toHaveLength(1);
    expect(pieces[0].speechEndMs).toBe(1100);
  });
  it("does not send a cooler heard from the first moment as speech", () => {
    // Louder than a quiet classroom, so the first five seconds take it as speech until the room is known.
    expect(cutIntoPieces(audio([{ ms: 8000, speech: false, room: 1300 }]))).toEqual([]);
  });

  it("still hears a teacher who spoke in the first seconds over a cooler, and sends none of the cooler before her", () => {
    const pieces = cutIntoPieces(
      audio([
        { ms: 1000, speech: false, room: 1300 },
        { ms: 1000, speech: true }, // "Aarav forty-two"
        { ms: 6000, speech: false, room: 1300 },
      ]),
    );
    expect(pieces).toHaveLength(1);
    expect(pieces[0].speechEndMs).toBe(2000);
    // The speech and a little either side: not the second of cooler before it.
    expect(ms(pieces[0])).toBe(1400);
  });
});
