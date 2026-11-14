import { describe, expect, it } from "vitest";
import { playRecording, speechEndMs } from "./play";
import { standInService } from "./stand-in";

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
    expect(played).toEqual({ transcript: "Aarav Sharma 42. Bikash absent.", latencyMs: null, billedSeconds: 1.5, partials: 1 });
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
