import { describe, expect, it } from "vitest";
import { SpeechError } from "./door";
import { MAX_PIECE_MS } from "./pieces";
import { SPEECH_WORDS, hearPiece, pieceCost, readPiece, type HearDeps, type Piece, type SpeechUse } from "./hear";
import { standInTranscriber } from "./stand-in";
import { encodeWav } from "./wav";

const SCHOOL = "0A1B2C3D-4E5F-4a6b-8c7d-9e0f1a2b3c4d";
const second = new Uint8Array(32000);

/** A WAV header and samples as given, for the formats Rahat refuses. */
function wavOf(pcm: Uint8Array, sampleRate: number, channels: number, bits: number): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const view = new DataView(out.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, k) => view.setUint8(at + k, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + pcm.length, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, (sampleRate * channels * bits) / 8, true);
  view.setUint16(32, (channels * bits) / 8, true);
  view.setUint16(34, bits, true);
  text(36, "data");
  view.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

function form(fields: Partial<Record<"school" | "side" | "place" | "names", string>> & { audio?: Uint8Array | null } = {}): FormData {
  const f = new FormData();
  const all = { school: SCHOOL, side: "staff", place: "/s/dev/marks/4-a", names: JSON.stringify(["Aarav Sharma", " Diya Rao "]), ...fields };
  for (const key of ["school", "side", "place", "names"] as const) if (all[key] !== undefined) f.set(key, all[key]!);
  const audio = fields.audio === undefined ? encodeWav(second, 16000) : fields.audio;
  if (audio) f.set("audio", new Blob([audio as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "piece.wav");
  return f;
}

describe("reading a piece of speech from the browser's form", () => {
  it("reads the school, the side, the page, the names and a second of speech", async () => {
    const piece = await readPiece(form());
    expect(piece).toMatchObject({
      schoolId: SCHOOL.toLowerCase(),
      side: "staff",
      place: "/s/dev/marks/4-a",
      names: ["Aarav Sharma", "Diya Rao"],
      seconds: 1,
    });
    expect(piece!.pcm.length).toBe(32000);
  });

  it("takes a page only when it is a short path, and no names at all", async () => {
    expect((await readPiece(form({ place: "https://elsewhere.test/" })))!.place).toBeNull();
    expect((await readPiece(form({ place: "/" + "a".repeat(300) })))!.place).toBeNull();
    expect((await readPiece(form({ place: "/marks\u0000x" })))!.place).toBeNull();
    expect((await readPiece(form({ place: "/" + "a".repeat(299) })))!.place).toHaveLength(300);
    expect((await readPiece(form({ names: "" })))!.names).toEqual([]);
    expect(await readPiece(form({ side: "parent" }))).toMatchObject({ side: "parent" });
  });

  it("refuses a form that is not a piece: the school, the side or the names wrong", async () => {
    for (const bad of [
      { school: "dev-school" },
      { side: "admin" },
      { names: "Aarav, Diya" },
      { names: JSON.stringify({ name: "Aarav" }) },
      { names: JSON.stringify(["Aarav", 7]) },
      { names: JSON.stringify(["Aarav", "  "]) },
      { names: JSON.stringify(["a".repeat(101)]) },
      { names: JSON.stringify(Array.from({ length: 501 }, (_, k) => `Child ${k}`)) },
    ]) {
      expect(await readPiece(form(bad))).toBeNull();
    }
  });

  it("refuses sound that is missing, empty, not a WAV, in another format, or longer than a piece", async () => {
    const tooLong = new Uint8Array(((MAX_PIECE_MS + 100) / 1000) * 32000);
    for (const audio of [
      null,
      new Uint8Array(0),
      new TextEncoder().encode("not a recording"),
      wavOf(second, 44100, 1, 16),
      wavOf(second, 16000, 2, 16),
      wavOf(second, 16000, 1, 8),
      encodeWav(new Uint8Array(0), 16000),
      encodeWav(new Uint8Array(3000), 16000), // under a tenth of a second
      wavOf(new Uint8Array(32001), 16000, 1, 16), // half a sample at the end
      encodeWav(tooLong, 16000),
      new Uint8Array(2_000_000),
    ]) {
      expect(await readPiece(form({ audio }))).toBeNull();
    }
  });
});

describe("hearing a piece", () => {
  const piece: Piece = { schoolId: SCHOOL.toLowerCase(), side: "staff", place: "/s/dev/marks/4-a", names: ["Aarav Sharma"], pcm: second, seconds: 1 };

  function deps(over: Partial<HearDeps> = {}) {
    const recorded: SpeechUse[] = [];
    const logged: string[] = [];
    const transcriber = { ...standInTranscriber({ words: ["  Aarav forty-two. "] }), provider: "sarvam", model: "saaras:v4", rupeesPerMinute: 0.49 };
    const d: HearDeps = {
      belongs: async () => "yes",
      transcriber,
      record: async (use) => {
        recorded.push(use);
      },
      log: (m) => logged.push(m),
      ...over,
    };
    return { d, recorded, logged, transcriber };
  }

  it("writes the piece down with the page's names and records its seconds and cost, never its words", async () => {
    const { d, recorded, transcriber } = deps();
    expect(await hearPiece("user-1", piece, d)).toEqual({ ok: true, words: "Aarav forty-two." });
    expect(transcriber.setups).toEqual([{ names: ["Aarav Sharma"], language: "en-IN" }]);
    expect(recorded).toEqual([
      { schoolId: piece.schoolId, userId: "user-1", side: "staff", place: "/s/dev/marks/4-a", provider: "sarvam", model: "saaras:v4", seconds: 1, costInr: 0.0082 },
    ]);
    expect(JSON.stringify(recorded)).not.toMatch(/Aarav/);
  });

  it("tells Sarvam the school's own words after the page's names, read only once the person belongs to the school", async () => {
    const asked: string[] = [];
    const { d, transcriber } = deps({
      schoolWords: async (schoolId) => {
        asked.push(schoolId);
        return ["Sanskrit", "Unit Test 2"];
      },
    });
    expect(await hearPiece("user-1", piece, d)).toEqual({ ok: true, words: "Aarav forty-two." });
    expect(asked).toEqual([piece.schoolId]);
    expect(transcriber.setups).toEqual([{ names: ["Aarav Sharma"], words: ["Sanskrit", "Unit Test 2"], language: "en-IN" }]);

    const refused = deps({ belongs: async () => "no", schoolWords: async (schoolId) => (asked.push(schoolId), []) });
    await hearPiece("user-1", piece, refused.d);
    expect(asked).toHaveLength(1);
  });

  it("still hears the teacher when the school's own words cannot be read, and logs it", async () => {
    const { d, transcriber, logged } = deps({
      schoolWords: async () => {
        throw new Error("permission denied for table subjects");
      },
    });
    expect(await hearPiece("user-1", piece, d)).toEqual({ ok: true, words: "Aarav forty-two." });
    expect(transcriber.setups).toEqual([{ names: ["Aarav Sharma"], words: [], language: "en-IN" }]);
    expect(logged).toEqual(["[speech] the school's own words were not read: permission denied for table subjects"]);
  });

  it("reads no school words for a parent, who speaks only on the family side", async () => {
    const asked: string[] = [];
    const { d, transcriber } = deps({ schoolWords: async (schoolId) => (asked.push(schoolId), ["Sanskrit"]) });
    await hearPiece("user-1", { ...piece, side: "parent" }, d);
    expect(asked).toEqual([]);
    expect(transcriber.setups).toEqual([{ names: ["Aarav Sharma"], language: "en-IN" }]);
  });

  it("refuses someone who does not belong to the school on that side, before Sarvam hears anything", async () => {
    const { d, recorded, transcriber } = deps({ belongs: async () => "no" });
    expect(await hearPiece("user-1", piece, d)).toEqual({ ok: false, status: 403, error: SPEECH_WORDS.notYours });
    expect(transcriber.pieces).toEqual([]);
    expect(recorded).toEqual([]);
  });

  it("asks to try again when the school does not answer, and says when voice is not switched on", async () => {
    expect(await hearPiece("user-1", piece, deps({ belongs: async () => "try_again" }).d)).toEqual({ ok: false, status: 502, error: SPEECH_WORDS.tryAgain });
    expect(await hearPiece("user-1", piece, deps({ transcriber: null }).d)).toEqual({ ok: false, status: 503, error: SPEECH_WORDS.notOn });
  });

  it("asks the person to say it again when Sarvam fails, records nothing, and logs Sarvam's reason", async () => {
    const failing = standInTranscriber({ words: [], failWith: "Sarvam refused the key" });
    const { d, recorded, logged } = deps({ transcriber: failing });
    expect(await hearPiece("user-1", piece, d)).toEqual({ ok: false, status: 502, error: SPEECH_WORDS.notHeard });
    expect(recorded).toEqual([]);
    expect(logged[0]).toMatch(/stand-in Sarvam refused the key/);
  });

  it("counts a piece Sarvam answered unreadably or too late, which it bills, but not one it never got", async () => {
    for (const [code, counted] of [["unreadable", 1], ["timeout", 1], ["network", 0], [400, 0], [429, 0]] as const) {
      const failing = { ...standInTranscriber({ words: [] }), provider: "sarvam", model: "saaras:v4", rupeesPerMinute: 0.49, transcribe: async () => Promise.reject(new SpeechError("no words", true, code)) };
      const { d, recorded } = deps({ transcriber: failing });
      expect((await hearPiece("user-1", piece, d)).ok).toBe(false);
      expect(recorded.map((r) => r.seconds), String(code)).toEqual(counted ? [1] : []);
    }
  });

  it("asks the person to wait a moment when Sarvam has had too many pieces this minute", async () => {
    const busy = { ...standInTranscriber({ words: [] }), transcribe: async () => Promise.reject(new SpeechError("Sarvam had too many requests.", true, 429)) };
    const { d, recorded } = deps({ transcriber: busy });
    expect(await hearPiece("user-1", piece, d)).toEqual({ ok: false, status: 429, error: SPEECH_WORDS.tooMany });
    expect(recorded).toEqual([]);
  });

  it("still gives the words when the cost cannot be recorded, and logs it", async () => {
    const { d, logged } = deps({
      record: async () => {
        throw new Error("permission denied for table speech_uses");
      },
    });
    expect(await hearPiece("user-1", piece, d)).toEqual({ ok: true, words: "Aarav forty-two." });
    expect(logged[0]).toMatch(/not recorded: permission denied/);
  });

  it("prices a piece by the minute, to four places", () => {
    expect(pieceCost(60, 0.49)).toBe(0.49);
    expect(pieceCost(30, 0.49)).toBe(0.245);
    expect(pieceCost(25, 0.49)).toBe(0.2042);
  });
});
