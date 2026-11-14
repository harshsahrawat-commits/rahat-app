/**
 * Reading and writing the WAV files the voice trial keeps: one per line a
 * person read on the recording page (scripts/speech/record.mjs writes them),
 * and the short spoken sample `npm run speech:check` sends. A speech service
 * takes the raw samples inside, so reading one means finding its "fmt " and
 * "data" chunks, stepping over any others (macOS `say` adds its own).
 */

export type Wav = {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  /** The raw samples: little-endian, interleaved if more than one channel. */
  pcm: Uint8Array;
};

/** A WAV file around 16-bit mono samples. */
export function encodeWav(pcm: Uint8Array, sampleRate: number): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const view = new DataView(out.buffer);
  const text = (at: number, s: string) => {
    for (let k = 0; k < s.length; k++) out[at + k] = s.charCodeAt(k);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + pcm.length, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

/** The samples and format of a PCM WAV file; throws on anything else. */
export function decodeWav(bytes: Uint8Array): Wav {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 12 || text(0) !== "RIFF" || text(8) !== "WAVE") throw new Error("Not a WAV file.");
  let format: Omit<Wav, "pcm"> | null = null;
  let at = 12;
  while (at + 8 <= bytes.length) {
    const id = text(at);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (id === "fmt ") {
      if (view.getUint16(body, true) !== 1) throw new Error("The WAV file is not plain PCM.");
      format = { channels: view.getUint16(body + 2, true), sampleRate: view.getUint32(body + 4, true), bitsPerSample: view.getUint16(body + 14, true) };
    } else if (id === "data") {
      if (!format) throw new Error("The WAV file has its samples before its format.");
      // A recorder that stopped early can leave the size too large: keep what is there.
      return { ...format, pcm: bytes.subarray(body, Math.min(body + size, bytes.length)) };
    }
    at = body + size + (size % 2); // chunks are padded to an even length
  }
  throw new Error("The WAV file has no samples.");
}

/** How long the samples last, in seconds. */
export function wavSeconds(wav: Wav): number {
  return wav.pcm.length / (wav.sampleRate * wav.channels * (wav.bitsPerSample / 8));
}
