import { describe, expect, it } from "vitest";
import { SPEECH_MODEL } from "@/lib/ai-models";
import { SPEECH_SAMPLE_RATE, SpeechError } from "./door";
import { loadKey } from "./live-env";
import { cutIntoPieces } from "./pieces";
import { SARVAM_RUPEES_PER_MINUTE, sarvamKeyterms, sarvamTranscriber } from "./sarvam";
import { rupees, trialNames } from "./trial";

/**
 * The echo check (idea 3 of the voice verdict, 22 December 2026): some speech
 * services, told a list of words to expect, write that list back when they
 * hear only silence or noise. If Saaras v4 did, a cough in a quiet classroom
 * could put a child's name in the Rahat bar or on the marks sheet. This sends
 * five made-up sounds of three seconds (silence, a quiet room's hiss, a fan, a
 * cough, three knocks on a desk) to Saaras v4 the way Rahat sends a piece,
 * once told the 40 trial names and once told nothing, and says for each what
 * Sarvam wrote and whether any of the names came back. It also says whether
 * Rahat's own piece cutter (lib/speech/pieces.ts) would have sent that sound
 * at all. Ten requests, 30 seconds of audio, about ₹0.29 with GST.
 *
 * SKIPPED BY DEFAULT: it makes paid calls with SARVAM_API_KEY, read from the
 * shell or `.env.local`, and prints only the key's length. `SKIP_ECHO_CHECK=dry`
 * makes the sounds and runs the cutter without calling Sarvam.
 */

const MODE = process.env.SKIP_ECHO_CHECK;
const SECONDS = 3;

/** A seeded random number in [-1, 1), so every run sends the same sounds. */
function noise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 31 - 1;
  };
}

function toPcm(samples: Float64Array): Uint8Array {
  const pcm = new Uint8Array(samples.length * 2);
  const view = new DataView(pcm.buffer);
  samples.forEach((v, i) => view.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(v))), true));
  return pcm;
}

/** Scales a sound so its loudness (16-bit RMS) over the whole clip is `rms`. */
function atLevel(samples: Float64Array, rms: number): Float64Array {
  const now = Math.sqrt(samples.reduce((a, v) => a + v * v, 0) / samples.length) || 1;
  return samples.map((v) => (v * rms) / now);
}

function sounds(): { name: string; pcm: Uint8Array }[] {
  const n = SPEECH_SAMPLE_RATE * SECONDS;
  const silence = new Float64Array(n);

  const r1 = noise(1);
  const hiss = atLevel(new Float64Array(n).map(() => r1()), 200);

  // A fan: brown noise (a slow random walk) with a 100 Hz hum.
  const r2 = noise(2);
  let walk = 0;
  const fan = atLevel(
    new Float64Array(n).map((_, i) => {
      walk = 0.98 * walk + r2();
      return walk + 3 * Math.sin((2 * Math.PI * 100 * i) / SPEECH_SAMPLE_RATE);
    }),
    700,
  );

  // A cough: 400 ms of loud noise that fades, one second in, then silence.
  const r3 = noise(3);
  const cough = new Float64Array(n).map((_, i) => {
    const t = i / SPEECH_SAMPLE_RATE - 1;
    return t >= 0 && t < 0.4 ? 6000 * r3() * Math.exp(-t * 6) : 0;
  });

  // Three knocks on a desk: 80 ms thumps, half a second apart.
  const r4 = noise(4);
  const knocks = new Float64Array(n).map((_, i) => {
    const t = i / SPEECH_SAMPLE_RATE;
    const at = [0.8, 1.3, 1.8].find((k) => t >= k && t < k + 0.08);
    if (at === undefined) return 0;
    const u = t - at;
    return 9000 * Math.exp(-u * 40) * (0.6 * Math.sin(2 * Math.PI * 180 * u) + 0.4 * r4());
  });

  return [
    { name: "silence", pcm: toPcm(silence) },
    { name: "a quiet room's hiss", pcm: toPcm(hiss) },
    { name: "a fan", pcm: toPcm(fan) },
    { name: "a cough", pcm: toPcm(cough) },
    { name: "three knocks on a desk", pcm: toPcm(knocks) },
  ];
}

/** The names from the list that Sarvam's words contain, as whole words, case aside. */
function echoed(words: string, names: string[]): string[] {
  const said = ` ${words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const terms = sarvamKeyterms(names).flatMap((t) => [t, ...t.split(/\s+/)]);
  return [...new Set(terms.filter((t) => t.length > 1 && said.includes(` ${t.toLowerCase()} `)))];
}

describe.skipIf(MODE !== "0" && MODE !== "dry")("Sarvam echo check", () => {
  it("says what Saaras v4 writes for silence and noise, told the names and told nothing", { timeout: 180_000 }, async () => {
    const clips = sounds();
    for (const clip of clips) {
      const pieces = cutIntoPieces(clip.pcm);
      console.log(`${clip.name}: Rahat's piece cutter would send ${pieces.length === 0 ? "nothing" : `${pieces.length} piece${pieces.length === 1 ? "" : "s"}`}.`);
    }
    if (MODE === "dry") return;

    const key = loadKey("SARVAM_API_KEY");
    console.log(`SARVAM_API_KEY: ${key ? `${key.length} characters` : "not set"}`);
    expect(key, "SARVAM_API_KEY is not set in the shell or .env.local").toBeTruthy();
    const names = trialNames();
    console.log(`Expected cost: about ₹${rupees(clips.length * 2 * SECONDS, SARVAM_RUPEES_PER_MINUTE).toFixed(2)} with GST for ${clips.length * 2} requests.`);

    const transcriber = sarvamTranscriber({ apiKey: key!, model: SPEECH_MODEL });
    let billed = 0;
    let answered = 0;
    const echoes: string[] = [];
    for (const clip of clips) {
      for (const told of [names, []]) {
        const label = `${clip.name}, ${told.length > 0 ? `told the ${told.length} names` : "told nothing"}`;
        try {
          const heard = await transcriber.transcribe({ names: told, language: "en-IN" }, clip.pcm);
          billed += heard.billedSeconds;
          answered += 1;
          const back = echoed(heard.text, names);
          if (back.length > 0) echoes.push(`${label}: ${back.join(", ")}`);
          console.log(`${label}: wrote "${heard.text}"${back.length > 0 ? `; NAMES CAME BACK: ${back.join(", ")}` : "; no name came back"}. Billed ${heard.billedSeconds.toFixed(1)} s.`);
        } catch (error) {
          const e = error as SpeechError;
          console.log(`${label}: FAILED${e.code !== undefined && e.code !== null ? ` (code ${e.code})` : ""}. ${e.message}`);
        }
        // Sarvam asks that requests are not sent all at once.
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    console.log(`Billed in all: ${billed.toFixed(1)} s, about ₹${rupees(billed, SARVAM_RUPEES_PER_MINUTE).toFixed(2)} with GST.`);
    console.log(echoes.length === 0 ? "ECHO CHECK: no name came back from silence or noise." : `ECHO CHECK: names came back in ${echoes.length} answers:\n${echoes.join("\n")}`);
    expect(answered, "No request was answered: the key, the credit or the account").toBeGreaterThan(0);
  });
});
