import { describe, expect, it } from "vitest";
import { encodeWav as encodeWavInBrowser, toPcm16 } from "@/scripts/speech/record-page.mjs";
import { decodeWav, encodeWav, wavSeconds } from "./wav";

function pcmOf(values: number[]): Uint8Array {
  const out = new Uint8Array(values.length * 2);
  const view = new DataView(out.buffer);
  values.forEach((v, k) => view.setInt16(k * 2, v, true));
  return out;
}

describe("WAV files", () => {
  it("reads back what it writes", () => {
    const pcm = pcmOf([0, 1000, -1000, 32767, -32768]);
    const wav = decodeWav(encodeWav(pcm, 16000));
    expect(wav).toMatchObject({ sampleRate: 16000, channels: 1, bitsPerSample: 16 });
    expect([...wav.pcm]).toEqual([...pcm]);
  });

  it("steps over chunks it does not use, as macOS's own voice writes them", () => {
    const plain = encodeWav(pcmOf([5, 6, 7]), 16000);
    // Put an odd-sized "FLLR" chunk (padded to even) between "fmt " and "data".
    const extra = new Uint8Array([..."FLLR"].map((c) => c.charCodeAt(0)).concat([3, 0, 0, 0, 9, 9, 9, 0]));
    const withExtra = new Uint8Array([...plain.subarray(0, 36), ...extra, ...plain.subarray(36)]);
    expect([...decodeWav(withExtra).pcm]).toEqual([...pcmOf([5, 6, 7])]);
  });

  it("refuses what is not a plain PCM WAV file", () => {
    expect(() => decodeWav(new Uint8Array(20))).toThrow("Not a WAV file.");
    const compressed = encodeWav(pcmOf([1]), 16000);
    new DataView(compressed.buffer).setUint16(20, 3, true);
    expect(() => decodeWav(compressed)).toThrow("not plain PCM");
  });

  it("knows how long a recording lasts", () => {
    expect(wavSeconds(decodeWav(encodeWav(new Uint8Array(32000), 16000)))).toBe(1);
  });

  it("reads the recording page's own files", () => {
    const wav = decodeWav(encodeWavInBrowser(new Int16Array([10, -10, 300]), 16000));
    expect(wav.sampleRate).toBe(16000);
    expect([...wav.pcm]).toEqual([...pcmOf([10, -10, 300])]);
  });

  it("turns the microphone's samples into 16 kHz samples, from 16 kHz or 48 kHz", () => {
    expect([...toPcm16([new Float32Array([0, 0.5, -0.5, 1, -1])], 16000, 16000)]).toEqual([0, 16384, -16384, 32767, -32768]);
    // Three samples at 48 kHz make one at 16 kHz: their average.
    expect([...toPcm16([new Float32Array([0.3, 0.3, 0.3]), new Float32Array([-0.6, -0.6, -0.6])], 48000, 16000)]).toEqual([9830, -19661]);
  });
});
