import { describe, expect, it, vi } from "vitest";
import { pacer, playInPieces, playRecording, speechEndMs } from "./play";
import { standInService, standInTranscriber } from "./stand-in";

/** 16 kHz samples: `loud` ms of a tone, then `quiet` ms of faint hiss. */
function recording(loud: number, quiet: number): Uint8Array {
  const samples = ((loud + quiet) * 16000) / 1000;
  const out = new Uint8Array(samples * 2);
  const view = new DataView(out.buffer);
  for (let k = 0; k < samples; k++) {
    const speaking = k < (loud * 16000) / 1000;
    view.setInt16(k * 2, speaking ? Math.round(8000 * Math.sin(k / 5)) : k % 2 === 0 ? 300 : -300, true);
  }
  return out;
}

describe("playing a recording to a speech service", () => {
  it("joins the final words and returns what was billed", async () => {
    const service = standInService({ finals: ["Aarav Sharma 42.", "Bikash absent."], partial: "Aarav" });
    const played = await playRecording(service, { names: ["Aarav Sharma"], language: "en-IN" }, recording(1000, 500), { realTime: false });
    expect(played).toEqual({ transcript: "Aarav Sharma 42. Bikash absent.", latencyMs: null, billedSeconds: 1.5, partials: 1, pieces: 1, pieceWords: ["Aarav Sharma 42.", "Bikash absent."] });
    expect(service.setups).toEqual([{ names: ["Aarav Sharma"], language: "en-IN" }]);
  });

  it("measures the delay from the end of the speech when played at real speed", async () => {
    let clock = 0;
    const service = standInService({ finals: ["Aarav 42."] });
    // A fake clock: each read moves on 10 ms, so the run takes no real time but has a pace.
    const played = await playRecording(service, { names: [], language: "en-IN" }, recording(200, 100), { realTime: true, now: () => (clock += 40) });
    expect(played.transcript).toBe("Aarav 42.");
    expect(played.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("does not count an empty final as words", async () => {
    const service = standInService({ finals: ["Aarav 42.", " "] });
    const played = await playRecording(service, { names: [], language: "en-IN" }, recording(200, 0), { realTime: false });
    expect(played.transcript).toBe("Aarav 42.");
  });

  it("passes on the service's failure", async () => {
    const service = standInService({ finals: [], failWith: "Out of credit" });
    await expect(playRecording(service, { names: [], language: "en-IN" }, recording(200, 0), { realTime: false })).rejects.toThrow("Out of credit");
  });
});

describe("where the speech in a recording ends", () => {
  it("is the end of the last loud stretch, not the quiet hiss after it", () => {
    expect(speechEndMs(recording(1000, 600))).toBe(1000);
    expect(speechEndMs(new Uint8Array(32000))).toBe(0);
  });
});

describe("playing a recording a piece at a time, as Rahat sends speech", () => {
  /** Speech stretches (tone) and pauses (hiss), in milliseconds. */
  function spoken(stretches: [number, boolean][]): Uint8Array {
    const samples = stretches.reduce((n, [ms]) => n + ms * 16, 0);
    const out = new Uint8Array(samples * 2);
    const view = new DataView(out.buffer);
    let k = 0;
    for (const [ms, speech] of stretches) for (let n = 0; n < ms * 16; n++, k++) view.setInt16(k * 2, speech ? Math.round(6000 * Math.sin(k / 4)) : n % 2 ? 60 : -60, true);
    return out;
  }

  it("sends each piece cut at a pause, joins the words, keeps each piece's words, and bills only the speech sent", async () => {
    const transcriber = standInTranscriber({ words: ["Aarav 42.", "Diya 38."] });
    let turns = 0;
    const played = await playInPieces(transcriber, { names: ["Aarav", "Diya"], language: "en-IN" }, spoken([[300, false], [800, true], [1000, false], [600, true], [1000, false]]), {
      beforeEach: async () => {
        turns++;
      },
      now: (() => {
        let clock = 0;
        return () => (clock += 150);
      })(),
    });
    expect(played.transcript).toBe("Aarav 42. Diya 38.");
    expect(played.pieces).toBe(2);
    // Each piece's words kept apart too, as the class attendance page gets them.
    expect(played.pieceWords).toEqual(["Aarav 42.", "Diya 38."]);
    expect(turns).toBe(2);
    expect(transcriber.setups).toEqual([{ names: ["Aarav", "Diya"], language: "en-IN" }, { names: ["Aarav", "Diya"], language: "en-IN" }]);
    // 1.2 s and 1.0 s sent (each piece with 200 ms either side), not the 3.7 s recorded.
    expect(played.billedSeconds).toBeCloseTo(2.2, 5);
    // The teacher waits for the pause that ends the piece, then for the answer (150 ms on the fake clock).
    expect(played.latencyMs).toBe(700 + 150);
  });

  it("sends nothing for a recording with no speech in it", async () => {
    const transcriber = standInTranscriber({ words: ["never"] });
    expect(await playInPieces(transcriber, { names: [], language: "en-IN" }, spoken([[2000, false]]))).toEqual({ transcript: "", latencyMs: null, billedSeconds: 0, partials: 0, pieces: 0, pieceWords: [] });
    expect(transcriber.pieces).toEqual([]);
  });
});

describe("pacing requests under a service's limit", () => {
  it("lets one caller through each gap, however many wait at once", async () => {
    vi.useFakeTimers();
    try {
      const turn = pacer(1200);
      const start = Date.now();
      const through: number[] = [];
      const waiting = Array.from({ length: 5 }, () => turn().then(() => through.push(Date.now() - start)));
      await vi.advanceTimersByTimeAsync(10_000);
      await Promise.all(waiting);
      expect(through).toEqual([0, 1200, 2400, 3600, 4800]);
      // A caller after a quiet spell goes straight through.
      await vi.advanceTimersByTimeAsync(5000);
      const later = Date.now();
      await turn();
      expect(Date.now() - later).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
