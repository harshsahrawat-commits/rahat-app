import { describe, expect, it } from "vitest";
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { SPEECH_MODEL } from "@/lib/ai-models";
import { SPEECH_SAMPLE_RATE, SpeechError } from "./door";
import { loadKey } from "./live-env";
import { pacer, playInPieces, playRecording, type Played } from "./play";
import { SARVAM_RUPEES_PER_MINUTE, sarvamService, sarvamTranscriber } from "./sarvam";
import { MARK_PARTS, SENT_PARTS, latestResults, notRecorded, rupees, summariseSetup, trialNames, trialReport, trialSheetNamed, speakersOnSheet, type TrialLine, type TrialResult } from "./trial";
import { decodeWav, wavSeconds } from "./wav";

/**
 * The voice trial (`npm run speech:trial`; lib/speech/trial.ts says how it
 * scores): every recording made on the recording page is sent to Sarvam the
 * way Rahat will send a teacher's speech, and the report says whether Saaras
 * v4 passes Rahat's two bars.
 *
 * Setups: "pieces-names" is what Rahat ships: each recording cut at its pauses
 * (lib/speech/pieces.ts) and sent a piece at a time to Saaras v4, told the
 * sheet's forty names; it hears every recording, the second sheet's
 * attendance lines too, and keeps each piece's words so they are read piece by
 * piece as the class attendance page reads them. On the mark lists only,
 * "pieces-plain" does the same told nothing, to show what the names add, and
 * "live-names" streams the recording at real speed over Sarvam's live
 * connection, told the names, to show what the live way would have given.
 *
 * It says the expected cost before it sends anything and refuses to start
 * above SPEECH_TRIAL_MAX_RUPEES (default ₹150, GST included). Each answer is
 * written to trial-results.jsonl as it comes, so a run that stops can be run
 * again without paying twice for what is done; the newest answer for a
 * recording counts. A refusal for credit, the key or too many requests, or
 * five failures in a row, stops the run, and the report then says how many
 * recordings have no answer instead of judging the bars. Sarvam's
 * one-request speech-to-text takes 60 requests a minute on pay as you go, so
 * the pieces are sent at most 50 a minute across every worker, and a full
 * trial takes about twenty minutes.
 *
 * SKIPPED BY DEFAULT: paid calls with SARVAM_API_KEY (shell or `.env.local`,
 * the last line counts; only its length is printed). Environment:
 * SPEECH_TRIAL_SHEET (1, the first sheet, or 2, the fresh test's second),
 * SPEECH_TRIAL_DIR (default ~/Desktop/Rahat-voice-trial, or
 * ~/Desktop/Rahat-voice-trial-2 for the second sheet), SPEECH_TRIAL_SETUPS
 * (a comma list of setups), SPEECH_TRIAL_CONCURRENCY (default 8, Sarvam
 * allows 20 live connections), SPEECH_TRIAL_REQUESTS_PER_MINUTE (default 50;
 * raise it only on a plan that allows more), SPEECH_TRIAL_MAX_RUPEES.
 */

const SKIP = process.env.SKIP_SPEECH_TRIAL !== "0";
// A skipped run never reads the setting, so a wrong one stops only the run that uses it.
const SHEET = trialSheetNamed(SKIP ? undefined : process.env.SPEECH_TRIAL_SHEET);
const SCRIPT = SHEET.script;
const DIR = resolve(process.env.SPEECH_TRIAL_DIR ?? join(homedir(), "Desktop", SHEET.folder));
const RESULTS = join(DIR, "trial-results.jsonl");
/** A whole number from the environment, or the default when it is unset or not a number. */
function envNumber(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return process.env[name]?.trim() && Number.isFinite(n) ? n : fallback;
}
const MAX_RUPEES = envNumber("SPEECH_TRIAL_MAX_RUPEES", 150);
const CONCURRENCY = Math.max(1, Math.min(20, Math.floor(envNumber("SPEECH_TRIAL_CONCURRENCY", 8))));
const STOP_AFTER_FAILURES_IN_A_ROW = 5;

/** A failure that every later recording would hit too: no credit, a wrong key, too many requests. */
function hopeless(error: unknown): boolean {
  if (error instanceof SpeechError && (error.code === 1003 || error.code === 401 || error.code === 403 || error.code === 429)) return true;
  return /credit|quota|unauthori[sz]ed|forbidden|subscription key|api key|\b40[1239]\b|\b429\b|rate limit/i.test(String((error as Error)?.message ?? error));
}

/** Pieces, across every worker: under Sarvam's 60 requests a minute on pay as you go, with room to spare. */
const REQUESTS_PER_MINUTE = Math.max(1, envNumber("SPEECH_TRIAL_REQUESTS_PER_MINUTE", 50));
const nextRequest = pacer(60_000 / REQUESTS_PER_MINUTE);
/** Sarvam asks that live connections are spread out: at least 300 ms apart. */
const nextConnection = pacer(300);

type Play = (apiKey: string, names: string[], pcm: Uint8Array) => Promise<Played>;
const inPieces: Play = (apiKey, names, pcm) =>
  playInPieces(sarvamTranscriber({ apiKey, model: SPEECH_MODEL }), { names, language: "en-IN" }, pcm, { beforeEach: nextRequest });
const live: Play = async (apiKey, names, pcm) => {
  await nextConnection();
  return playRecording(sarvamService({ apiKey, model: SPEECH_MODEL }), { names, language: "en-IN" }, pcm, { realTime: true });
};

const SETUPS = [
  { name: "pieces-names", play: inPieces, names: trialNames(SCRIPT), hears: (l: TrialLine) => SENT_PARTS.has(l.part) },
  { name: "pieces-plain", play: inPieces, names: [] as string[], hears: (l: TrialLine) => MARK_PARTS.has(l.part) },
  { name: "live-names", play: live, names: trialNames(SCRIPT), hears: (l: TrialLine) => MARK_PARTS.has(l.part) },
].filter((s) => !process.env.SPEECH_TRIAL_SETUPS || process.env.SPEECH_TRIAL_SETUPS.split(",").map((x) => x.trim()).includes(s.name));

type Job = { setup: (typeof SETUPS)[number]; speaker: string; region: string; line: TrialLine; file: string; seconds: number };

function speakers(): { id: string; region: string }[] {
  if (!existsSync(DIR)) return [];
  const folders = readdirSync(DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(DIR, d.name, "speaker.json")))
    .map((d) => ({ id: d.name, about: JSON.parse(readFileSync(join(DIR, d.name, "speaker.json"), "utf8")) as { region?: string; sheet?: string } }));
  return speakersOnSheet(folders, SHEET.number);
}

function earlier(): TrialResult[] {
  if (!existsSync(RESULTS)) return [];
  return readFileSync(RESULTS, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as TrialResult);
}

describe.skipIf(SKIP)("the voice trial on Sarvam", () => {
  it("plays every recording and writes the report", { timeout: 4 * 60 * 60 * 1000 }, async () => {
    const key = loadKey("SARVAM_API_KEY");
    console.log(`SARVAM_API_KEY: ${key ? `${key.length} characters` : "not set"}`);
    expect(key, "SARVAM_API_KEY is not set in the shell or .env.local").toBeTruthy();

    const people = speakers();
    expect(people.length, `No recordings in ${DIR}`).toBeGreaterThan(0);
    const done = new Set(latestResults(earlier()).filter((r) => !r.error).map((r) => `${r.setup}|${r.speaker}|${r.lineId}`));
    // Every recording each setup should hear, so the report can say how many have no answer.
    const expected = new Map<string, string[]>(SETUPS.map((s) => [s.name, []]));
    const recorded = new Set<string>();
    const jobs: Job[] = [];
    for (const p of people) {
      for (const line of SCRIPT.lines) {
        const file = join(DIR, p.id, `${line.id}.wav`);
        if (!existsSync(file)) continue;
        recorded.add(`${p.id}|${line.id}`);
        const wav = decodeWav(readFileSync(file));
        for (const setup of SETUPS) {
          if (!setup.hears(line)) continue;
          expected.get(setup.name)!.push(`${p.id}|${line.id}`);
          if (done.has(`${setup.name}|${p.id}|${line.id}`)) continue;
          jobs.push({ setup, speaker: p.id, region: p.region, line, file, seconds: wavSeconds(wav) });
        }
      }
    }
    const seconds = jobs.reduce((sum, j) => sum + j.seconds, 0);
    const cost = rupees(seconds, SARVAM_RUPEES_PER_MINUTE);
    console.log(
      `${people.length} speakers; ${jobs.length} recordings to play (${done.size} already done); ${(seconds / 60).toFixed(1)} minutes of audio: about ₹${cost.toFixed(2)} with GST.`,
    );
    expect(cost, `Expected cost ₹${cost.toFixed(2)} is over SPEECH_TRIAL_MAX_RUPEES (₹${MAX_RUPEES})`).toBeLessThanOrEqual(MAX_RUPEES);

    let stopped: string | null = null;
    let failuresInARow = 0;
    let next = 0;
    const worker = async () => {
      while (!stopped && next < jobs.length) {
        const job = jobs[next++];
        const result: TrialResult = { setup: job.setup.name, speaker: job.speaker, region: job.region, lineId: job.line.id, transcript: "", latencyMs: null, billedSeconds: null };
        try {
          const wav = decodeWav(readFileSync(job.file));
          if (wav.sampleRate !== SPEECH_SAMPLE_RATE || wav.channels !== 1 || wav.bitsPerSample !== 16) throw new Error(`not 16 kHz mono 16-bit (${wav.sampleRate} Hz, ${wav.channels} channels)`);
          const played = await job.setup.play(key!, job.setup.names, wav.pcm);
          Object.assign(result, { transcript: played.transcript, latencyMs: played.latencyMs, billedSeconds: played.billedSeconds, pieceWords: played.pieceWords });
          failuresInARow = 0;
        } catch (error) {
          result.error = (error as Error).message;
          failuresInARow++;
          if (hopeless(error)) stopped = result.error;
          else if (failuresInARow >= STOP_AFTER_FAILURES_IN_A_ROW) stopped = `${failuresInARow} recordings failed in a row; the last: ${result.error}`;
        }
        appendFileSync(RESULTS, `${JSON.stringify(result)}\n`);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (stopped) console.log(`STOPPED EARLY: ${stopped}`);

    const all = latestResults(earlier());
    const when = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
    // Where every reader is judged on their own (the second sheet), a line a reader has not recorded leaves the bars
    // not judged, so a reader who read only the marks cannot let the class attendance page pass on two voices; and
    // until the sheet's `readers` (3) all have a folder, `summariseSetup` counts the ones missing and judges nothing,
    // so a run made before the last reader sits down cannot pass on two voices either.
    const unrecorded = (setup: (typeof SETUPS)[number]) =>
      SCRIPT.readerFloor === undefined ? [] : notRecorded(SCRIPT.lines.filter(setup.hears), people.map((p) => p.id), recorded);
    const report = trialReport(SETUPS.map((s) => summariseSetup(s.name, all, SCRIPT, expected.get(s.name), unrecorded(s))), SARVAM_RUPEES_PER_MINUTE, when);
    const file = join(DIR, `trial-report-${new Date().toISOString().slice(0, 10)}.md`);
    writeFileSync(file, report);
    console.log(report);
    console.log(`Report written to ${file}`);
    const billed = earlier().reduce((sum, r) => sum + (r.billedSeconds ?? 0), 0);
    console.log(`Billed by Sarvam over every run so far: ${(billed / 60).toFixed(1)} minutes, about ₹${rupees(billed, SARVAM_RUPEES_PER_MINUTE).toFixed(2)} with GST.`);
    expect(stopped, "The run stopped early; the report says what is missing").toBeNull();
  });
});
