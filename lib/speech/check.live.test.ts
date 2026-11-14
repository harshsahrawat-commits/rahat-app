import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SPEECH_MODEL } from "@/lib/ai-models";
import { SPEECH_SAMPLE_RATE, SpeechError } from "./door";
import { loadKey } from "./live-env";
import { playInPieces, playRecording, type Played } from "./play";
import { SARVAM_RUPEES_PER_MINUTE, sarvamService, sarvamTranscriber } from "./sarvam";
import { rupees, trialNames } from "./trial";
import { decodeWav, wavSeconds } from "./wav";

/**
 * The ten-second check (`npm run speech:check`): before anyone records, it
 * sends one short spoken sample to Saaras v4 three ways, in pieces as Rahat
 * sends speech told the trial's names, in pieces told nothing, and live told
 * the names, and says for each whether Sarvam took it, what it wrote and what
 * it billed. It proves the key works, and settles whether Sarvam's live
 * connection takes the names list (lib/speech/sarvam.ts: its documents
 * disagree), which the trial's live setup needs.
 *
 * The sample is spoken by macOS's own voice (`say`), or read from
 * SPEECH_CHECK_SAMPLE (a 16 kHz mono WAV); with neither, three seconds of
 * silence check the connection only. About 20 seconds of audio in all, under
 * ₹0.25. SKIPPED BY DEFAULT: it makes paid calls with SARVAM_API_KEY, read
 * from the shell or `.env.local` (the last line counts), and prints only the
 * key's length.
 */

const SKIP = process.env.SKIP_SPEECH_CHECK !== "0";
const SAMPLE_TEXT = "Aadhya forty-two. Karthikeyan forty-eight. Lalremruata thirty-one. Hetvi thirty-five point five.";

function sample(): { pcm: Uint8Array; from: string } {
  if (process.env.SPEECH_CHECK_SAMPLE) {
    const wav = decodeWav(readFileSync(process.env.SPEECH_CHECK_SAMPLE));
    if (wav.sampleRate !== SPEECH_SAMPLE_RATE || wav.channels !== 1 || wav.bitsPerSample !== 16) throw new Error("SPEECH_CHECK_SAMPLE must be 16 kHz, mono, 16-bit.");
    return { pcm: wav.pcm, from: "the file in SPEECH_CHECK_SAMPLE" };
  }
  if (process.platform === "darwin") {
    const dir = mkdtempSync(join(tmpdir(), "rahat-speech-check-"));
    try {
      const file = join(dir, "sample.wav");
      execFileSync("say", ["-o", file, "--file-format=WAVE", `--data-format=LEI16@${SPEECH_SAMPLE_RATE}`, SAMPLE_TEXT]);
      return { pcm: decodeWav(readFileSync(file)).pcm, from: `macOS's voice saying "${SAMPLE_TEXT}"` };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return { pcm: new Uint8Array(SPEECH_SAMPLE_RATE * 2 * 3), from: "three seconds of silence (connection only)" };
}

describe.skipIf(SKIP)("Sarvam ten-second check", () => {
  it("connects with the key and reports what each setup heard", { timeout: 180_000 }, async () => {
    const key = loadKey("SARVAM_API_KEY");
    console.log(`SARVAM_API_KEY: ${key ? `${key.length} characters` : "not set"}`);
    expect(key, "SARVAM_API_KEY is not set in the shell or .env.local").toBeTruthy();

    const { pcm, from } = sample();
    const seconds = wavSeconds({ sampleRate: SPEECH_SAMPLE_RATE, channels: 1, bitsPerSample: 16, pcm });
    console.log(`Sample: ${from}, ${seconds.toFixed(1)} s. Expected cost: about ₹${rupees(seconds * 3, SARVAM_RUPEES_PER_MINUTE).toFixed(2)} with GST.`);

    const inPieces = (names: string[]) => playInPieces(sarvamTranscriber({ apiKey: key!, model: SPEECH_MODEL }), { names, language: "en-IN" }, pcm);
    const live = (names: string[]) => playRecording(sarvamService({ apiKey: key!, model: SPEECH_MODEL }), { names, language: "en-IN" }, pcm, { realTime: true });
    const setups: { name: string; play: () => Promise<Played> }[] = [
      { name: "Saaras v4 in pieces, told the 40 names", play: () => inPieces(trialNames()) },
      { name: "Saaras v4 in pieces, told nothing", play: () => inPieces([]) },
      { name: "Saaras v4 live, told the 40 names", play: () => live(trialNames()) },
    ];
    let billed = 0;
    const worked: string[] = [];
    for (const setup of setups) {
      try {
        const played = await setup.play();
        billed += played.billedSeconds ?? 0;
        worked.push(setup.name);
        console.log(
          `${setup.name}: worked. Heard "${played.transcript}". Billed ${played.billedSeconds?.toFixed(1) ?? "?"} s in ${played.pieces} ${played.pieces === 1 ? "request" : "requests"}; ${played.partials} partial guesses; last words ${played.latencyMs ?? "?"} ms after the speech ended.`,
        );
      } catch (error) {
        const e = error as SpeechError;
        console.log(`${setup.name}: FAILED${e.code !== undefined && e.code !== null ? ` (code ${e.code})` : ""}. ${e.message}`);
      }
      // Sarvam asks that connections are not opened all at once.
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    console.log(`Billed in all: ${billed.toFixed(1)} s, about ₹${rupees(billed, SARVAM_RUPEES_PER_MINUTE).toFixed(2)} with GST.`);
    console.log(worked.includes(setups[0].name) ? "Rahat's way in (pieces, with the names) works." : "Rahat's way in (pieces, with the names) FAILED: see above.");
    console.log(worked.includes(setups[2].name) ? "Sarvam's live connection takes the names list." : "Sarvam's live connection did NOT take the names list: the trial's live setup will fail.");
    expect(worked, "No setup connected: the key, the credit or the account").not.toEqual([]);
  });
});
