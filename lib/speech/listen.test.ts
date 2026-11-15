import { describe, expect, it } from "vitest";
import { MAX_NAMES, SPEECH_WORDS, readPiece } from "./hear";
import { Resampler, SPEAK_WORDS, inOrder, listenProblem, sendPiece, speechNames, type PieceAnswer } from "./listen";

const SCHOOL = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const second = new Uint8Array(32000);

function samples(bytes: Uint8Array): number[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: bytes.length / 2 }, (_, k) => view.getInt16(k * 2, true));
}

describe("the names a page sends with a piece", () => {
  it("tidies spaces, drops blanks and repeats, and keeps the register's order", () => {
    expect(speechNames(["  Aarav   Sharma ", "", "   ", "Diya Rao", "Aarav Sharma", "Lalremruata"])).toEqual(["Aarav Sharma", "Diya Rao", "Lalremruata"]);
  });

  it("shortens a name over 100 characters at a word, or cuts a single long word", () => {
    const long = `${"Venkata ".repeat(12)}Lakshmi`; // 103 characters
    const short = speechNames([long])[0];
    expect(short.length).toBeLessThanOrEqual(100);
    expect(short.endsWith("Venkata")).toBe(true);
    expect(speechNames(["a".repeat(120)])).toEqual(["a".repeat(100)]);
    expect(speechNames([`${"b".repeat(100)} Rao`])).toEqual(["b".repeat(100)]);
  });

  it("sends at most as many names as the route takes", () => {
    expect(speechNames(Array.from({ length: 700 }, (_, k) => `Child ${k}`))).toHaveLength(MAX_NAMES);
  });
});

describe("turning the microphone's samples into 16 kHz speech", () => {
  it("only converts when the browser already hears at 16 kHz", () => {
    const r = new Resampler(16000);
    expect(samples(r.push(new Float32Array([0, 0.5, -0.5, 1, -1, 2])))).toEqual([0, 16384, -16384, 32767, -32768, 32767]);
  });

  it("averages every three samples at 48 kHz, across blocks of any size", () => {
    const r = new Resampler(48000);
    const out = [...samples(r.push(new Float32Array([0.3, 0.3]))), ...samples(r.push(new Float32Array([0.3, 0.6, 0.6, 0.6, 0.9])))];
    expect(out).toEqual([Math.round(0.3 * 32767), Math.round(0.6 * 32767)]);
    expect(samples(r.push(new Float32Array([0.9, 0.9])))).toEqual([Math.round(0.9 * 32767)]);
  });

  it("gives 16,000 samples a second from 44.1 kHz, however it arrives", () => {
    const r = new Resampler(44100);
    let made = 0;
    for (let k = 0; k < Math.floor(44100 / 128); k++) made += r.push(new Float32Array(128)).length / 2;
    made += r.push(new Float32Array(44100 % 128)).length / 2;
    expect(Math.abs(made - 16000)).toBeLessThanOrEqual(1);
  });
});

describe("sending a piece to Rahat's speech route", () => {
  const to = { schoolId: SCHOOL, side: "staff" as const, place: "/dev-school/marks/tests/t1", names: speechNames(["Aarav Sharma", " Diya Rao "]) };

  function answering(status: number, body: unknown, sent: FormData[] = []): typeof fetch {
    return (async (_url: RequestInfo | URL, init?: RequestInit) => {
      sent.push(init!.body as FormData);
      return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
    }) as typeof fetch;
  }

  it("sends a form the route reads as a piece, and gives back its words", async () => {
    const sent: FormData[] = [];
    expect(await sendPiece(second, to, answering(200, { ok: true, words: "Aarav forty-two." }, sent))).toEqual({ ok: true, words: "Aarav forty-two." });
    const piece = await readPiece(sent[0]);
    expect(piece).toMatchObject({ schoolId: SCHOOL, side: "staff", place: to.place, names: ["Aarav Sharma", "Diya Rao"], seconds: 1 });
  });

  it("sends no page when there is none", async () => {
    const sent: FormData[] = [];
    await sendPiece(second, { ...to, place: null }, answering(200, { ok: true, words: "" }, sent));
    expect(sent[0].get("place")).toBeNull();
    expect(await readPiece(sent[0])).toMatchObject({ place: null });
  });

  it("shows the route's own words, and stops listening only when carrying on cannot help", async () => {
    const cases: [number, boolean][] = [
      [401, true],
      [403, true],
      [503, true],
      [429, false],
      [502, false],
      [400, false],
    ];
    for (const [status, stop] of cases) {
      expect(await sendPiece(second, to, answering(status, { ok: false, error: `words for ${status}` })), String(status)).toEqual({ ok: false, error: `words for ${status}`, stop });
    }
  });

  it("asks to try again when the answer is not the route's, and says when Rahat cannot be reached", async () => {
    expect(await sendPiece(second, to, answering(504, "<html>Gateway Timeout</html>"))).toEqual({ ok: false, error: SPEECH_WORDS.tryAgain, stop: false });
    expect(await sendPiece(second, to, answering(200, { ok: true }))).toEqual({ ok: false, error: SPEECH_WORDS.tryAgain, stop: false });
    const offline = (async () => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch;
    expect(await sendPiece(second, to, offline)).toEqual({ ok: false, error: SPEAK_WORDS.offline, stop: false });
  });
});

describe("answers in the order they were spoken", () => {
  it("holds a quick answer until the slower one sent before it has come", async () => {
    const shown: string[] = [];
    const take = inOrder<PieceAnswer>((a) => shown.push(a.ok ? a.words : a.error));
    let first!: (a: PieceAnswer) => void;
    take(new Promise((resolve) => (first = resolve)));
    take(Promise.resolve({ ok: true, words: "forty-two" }));
    await new Promise((r) => setTimeout(r, 0));
    expect(shown).toEqual([]);
    first({ ok: true, words: "Aarav" });
    await new Promise((r) => setTimeout(r, 0));
    expect(shown).toEqual(["Aarav", "forty-two"]);
  });

  it("carries on after a page's handler throws", async () => {
    const shown: string[] = [];
    const take = inOrder<string>((w) => {
      if (w === "bad") throw new Error("boom");
      shown.push(w);
    });
    const quiet = console.error;
    console.error = () => undefined;
    take(Promise.resolve("bad"));
    take(Promise.resolve("next"));
    await new Promise((r) => setTimeout(r, 0));
    console.error = quiet;
    expect(shown).toEqual(["next"]);
  });
});

describe("a microphone the browser would not open", () => {
  it("says what to do, by the browser's reason", () => {
    expect(listenProblem({ name: "NotAllowedError" })).toBe(SPEAK_WORDS.notAllowed);
    expect(listenProblem({ name: "NotFoundError" })).toBe(SPEAK_WORDS.noMicrophone);
    expect(listenProblem({ name: "NotReadableError" })).toBe(SPEAK_WORDS.micBusy);
    expect(listenProblem(new Error("odd"))).toBe(SPEAK_WORDS.cantListen);
    expect(listenProblem(null)).toBe(SPEAK_WORDS.cantListen);
  });
});
