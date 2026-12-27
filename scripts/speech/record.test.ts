// The voice trial's recording page: its pure pieces, and the local server
// started for real on a spare port with a throwaway folder, so a person's
// recordings land where the trial looks for them and nowhere else.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import microphone from "@/lib/speech/microphone.json";
import { MICROPHONE } from "@/lib/speech/microphone";
import { SECOND_SHEET, TRIAL, TRIAL_SHEETS } from "@/lib/speech/trial";
import { encodeWav, isWav, onlyParts, otherSheet, pageHtml, REGIONS, SHEETS, sheetChosen, speakerFolder } from "./record-page.mjs";

describe("the recording page's pieces", () => {
  it("makes a safe folder name from the label and where the speaker grew up", () => {
    expect(speakerFolder("Harsh", "North")).toBe("harsh-north");
    expect(speakerFolder("  Maa ", "Outside India")).toBe("maa-outside-india");
    expect(speakerFolder("../../etc/passwd", "South")).toBe("etc-passwd-south");
    expect(speakerFolder("हर्ष", "North")).toBe("हर्ष-north");
    expect(() => speakerFolder("  ", "North")).toThrow("Type a short label");
    expect(() => speakerFolder("Harsh", "Mars")).toThrow("Pick where you grew up");
    expect(REGIONS).toContain("Northeast");
  });

  it("knows a WAV file from anything else", () => {
    expect(isWav(encodeWav(new Int16Array(10), 16000))).toBe(true);
    expect(isWav(new TextEncoder().encode("not audio at all, no".repeat(4)))).toBe(false);
  });

  it("asks for the microphone exactly as Rahat does, and shows every line", () => {
    const html = pageHtml({ scripts: TRIAL, microphone, folder: "/tmp/x" });
    expect(html).toContain(JSON.stringify(MICROPHONE));
    for (const l of TRIAL.lines) expect(html).toContain(JSON.stringify(l.text).slice(1, -1).replace(/</g, "\\u003c"));
    // The page names no capability Rahat does not have.
    expect(html).not.toMatch(/\bAI\b/);
  });

  it("says in one line what it records, that the recordings go to Sarvam to be written down, and that they can be deleted", () => {
    const html = pageHtml({ scripts: TRIAL, microphone, folder: "/Users/x/Desktop/Rahat-voice-trial-2" });
    const line = html.split("\n").find((l) => l.includes("records your voice"));
    expect(line).toBeDefined();
    expect(line).toMatch(/Sarvam/);
    expect(line).toMatch(/written down/);
    expect(line).toMatch(/deletes? them|be deleted/);
    expect(line).toContain("/Users/x/Desktop/Rahat-voice-trial-2");
  });

  it("shows only the mark list and the hard cases, sixteen lines, when SPEECH_RECORD_PARTS is \"marks,hard\", and refuses a part the sheet has not", () => {
    const chosen = onlyParts(TRIAL, "marks, hard");
    expect(chosen.lines.map((l: { part: string }) => l.part)).toEqual([...Array(8).fill("marks"), ...Array(8).fill("hard")]);
    expect(Object.keys(chosen.parts)).toEqual(["marks", "hard"]);
    const html = pageHtml({ scripts: chosen, microphone, folder: "/tmp/x" });
    expect(html).not.toContain(TRIAL.lines.find((l) => l.part === "requests")!.text);
    expect(onlyParts(TRIAL, undefined)).toBe(TRIAL);
    // The second sheet's parts: the attendance lines joined the mark list and the hard cases on 26 December 2026.
    expect(() => onlyParts(SECOND_SHEET, "marks,requests")).toThrow('SPEECH_RECORD_PARTS names requests, which this sheet has not; it has marks, hard, attendance.');
  });

  it("shows a reader of the fresh test the mark list, the hard cases and then the ten attendance lines, twenty-six lines, when SPEECH_RECORD_PARTS is \"marks,hard,attendance\" on the second sheet", () => {
    const chosen = onlyParts(SECOND_SHEET, "marks,hard,attendance");
    expect(chosen.lines.map((l: { part: string }) => l.part)).toEqual([...Array(8).fill("marks"), ...Array(8).fill("hard"), ...Array(10).fill("attendance")]);
    const html = pageHtml({ scripts: chosen, microphone, folder: "/tmp/x" });
    for (const l of SECOND_SHEET.lines.filter((x) => x.part === "attendance")) expect(html).toContain(`"id":"${l.id}"`);
    expect(html).toContain(SECOND_SHEET.parts.attendance!.title);
  });

  it("refuses a SPEECH_RECORD_PARTS of only commas, which would give a reader a page with no line", () => {
    for (const value of [",", " , , "]) expect(() => onlyParts(TRIAL, value)).toThrow("SPEECH_RECORD_PARTS names no part");
  });

  it("counts a folder whose file names no sheet as the first sheet's, so the second sheet refuses it", () => {
    const about = { label: "Old", region: "North" };
    expect(otherSheet(about, sheetChosen("1"))).toBeNull();
    expect(otherSheet(about, sheetChosen("2"))).toMatch(/read sheet 1/);
  });

  it("records the second sheet into its own folder, Rahat-voice-trial-2, when SPEECH_TRIAL_SHEET is 2, and refuses any other sheet", () => {
    expect(sheetChosen(undefined)).toEqual({ number: "1", file: "lib/speech/trial/scripts.json", folder: "Rahat-voice-trial" });
    expect(sheetChosen("2")).toEqual({ number: "2", file: "lib/speech/trial/scripts-2.json", folder: "Rahat-voice-trial-2" });
    expect(() => sheetChosen("3")).toThrow('SPEECH_TRIAL_SHEET must be 1 or 2, not "3".');
    // The page and the trial name the same sheets and folders, so the trial plays what was recorded.
    for (const [key, { file, folder }] of Object.entries(SHEETS) as [string, { file: string; folder: string }][]) {
      expect(TRIAL_SHEETS[key].folder).toBe(folder);
      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(TRIAL_SHEETS[key].script);
    }
    expect(Object.keys(TRIAL_SHEETS)).toEqual(Object.keys(SHEETS));
  });
});

// Each server starts on a port below 32768 that the test has just bound and let go itself. No computer gives out a
// port there for its own outgoing connections (Linux uses 32768 to 60999, macOS 49152 to 65535), so a database
// connection elsewhere on the machine cannot take it before the server starts, as it now and then took the random
// port between 33000 and 35000 this file used before (#1842).
const HIGHEST_PORT = 32767;
function freePort(tries = 20): Promise<number> {
  const port = 20000 + Math.floor(Math.random() * (HIGHEST_PORT - 20000 + 1));
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", (error: NodeJS.ErrnoException) => (error.code === "EADDRINUSE" && tries > 1 ? resolve(freePort(tries - 1)) : reject(error)));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(port)));
  });
}

let PORT = 0;
const DIR = mkdtempSync(join(tmpdir(), "rahat-voice-trial-"));
let server: ChildProcess;

type Headers = Record<string, string>;

function call(method: string, path: string, body?: Uint8Array | string, extra: Headers = {}): Promise<{ status: number; json: Record<string, unknown> }> {
  // As the page sends it: Chrome names the page on every POST.
  const headers: Headers = { host: `localhost:${PORT}`, ...(method === "POST" ? { origin: `http://localhost:${PORT}` } : {}), ...(path.startsWith("/api/line") ? { "content-type": "audio/wav" } : {}), ...extra };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: PORT, method, path, headers }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (c: Buffer) => parts.push(c));
      res.on("end", () => {
        const text = Buffer.concat(parts).toString("utf8");
        resolve({ status: res.statusCode ?? 0, json: res.headers["content-type"]?.includes("json") ? JSON.parse(text) : { html: text } });
      });
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

describe("the recording server", () => {
  beforeAll(async () => {
    PORT = await freePort();
    server = spawn(process.execPath, ["scripts/speech/record.mjs"], { env: { ...process.env, SPEECH_RECORD_PORT: String(PORT), SPEECH_TRIAL_DIR: DIR } });
    await new Promise<void>((resolve, reject) => {
      server.stdout!.on("data", (c: Buffer) => c.toString().includes("Recording page:") && resolve());
      server.on("exit", (code) => reject(new Error(`record.mjs exited with ${code}`)));
    });
  });
  afterAll(() => {
    server.kill();
    rmSync(DIR, { recursive: true, force: true });
  });

  it("starts on a free port below 32768, where the computer never puts its own outgoing connections", () => {
    expect(PORT).toBeGreaterThanOrEqual(20000);
    expect(PORT).toBeLessThanOrEqual(HIGHEST_PORT);
  });

  it("serves the page only to a page opened as localhost", async () => {
    expect((await call("GET", "/")).json.html).toContain("Rahat voice trial");
    expect((await call("GET", "/", undefined, { host: "evil.example" })).status).toBe(403);
  });

  it("refuses a recording sent by another web page", async () => {
    await call("POST", "/api/speaker", JSON.stringify({ label: "Harsh", region: "North" }));
    const wav = encodeWav(new Int16Array(16000), 16000);
    expect((await call("POST", "/api/line?label=Harsh&region=North&line=marks-3", wav, { origin: "https://evil.example" })).status).toBe(403);
    expect((await call("POST", "/api/line?label=Harsh&region=North&line=marks-3", wav, { "content-type": "text/plain" })).status).toBe(400);
    expect(existsSync(join(DIR, "harsh-north", "marks-3.wav"))).toBe(false);
  });

  it("keeps two people apart when their labels make the same folder", async () => {
    expect((await call("POST", "/api/speaker", JSON.stringify({ label: "Anu", region: "South" }))).status).toBe(200);
    expect((await call("POST", "/api/speaker", JSON.stringify({ label: "Anu", region: "South" }))).status).toBe(200);
    const other = await call("POST", "/api/speaker", JSON.stringify({ label: "anu.", region: "South" }));
    expect(other.status).toBe(409);
    expect(other.json.error).toMatch(/"Anu" from South already used a label like this/);
  });

  // Both sheets use the same line ids, so a folder of the first sheet's recordings played against the second would put
  // marks on the wrong children: SPEECH_TRIAL_DIR pointed at the other sheet's folder must never mix the two (the
  // builder's check of the recording page, 22 December 2026). A folder from before the sheet was written down holds the
  // first sheet's.
  it("writes which sheet a speaker reads into their file, and refuses a speaker or a line for a folder that holds another sheet's recordings", async () => {
    expect((await call("POST", "/api/speaker", JSON.stringify({ label: "Meera", region: "West" }))).status).toBe(200);
    expect(JSON.parse(readFileSync(join(DIR, "meera-west", "speaker.json"), "utf8"))).toMatchObject({ label: "Meera", sheet: "1" });
    mkdirSync(join(DIR, "ravi-east"), { recursive: true });
    writeFileSync(join(DIR, "ravi-east", "speaker.json"), JSON.stringify({ label: "Ravi", region: "East", sheet: "2" }));
    const ravi = await call("POST", "/api/speaker", JSON.stringify({ label: "Ravi", region: "East" }));
    expect(ravi.status).toBe(409);
    expect(ravi.json.error).toMatch(/sheet 2/);
    const line = await call("POST", "/api/line?label=Ravi&region=East&line=marks-1", encodeWav(new Int16Array(16000), 16000));
    expect(line.status).toBe(409);
    expect(existsSync(join(DIR, "ravi-east", "marks-1.wav"))).toBe(false);
    mkdirSync(join(DIR, "old-north"), { recursive: true });
    writeFileSync(join(DIR, "old-north", "speaker.json"), JSON.stringify({ label: "Old", region: "North" }));
    expect((await call("POST", "/api/speaker", JSON.stringify({ label: "Old", region: "North" }))).status).toBe(200);
  });

  it("saves each line a speaker reads in that speaker's folder, and says which are done", async () => {
    const q = "label=Harsh&region=North";
    expect((await call("POST", "/api/line?label=Nobody&region=East&line=marks-1", encodeWav(new Int16Array(16000), 16000))).json.error).toBe("Press Start first.");
    expect((await call("POST", "/api/speaker", JSON.stringify({ label: "Harsh", region: "North" }))).json).toEqual({ folder: "harsh-north" });
    expect(JSON.parse(readFileSync(join(DIR, "harsh-north", "speaker.json"), "utf8"))).toMatchObject({ label: "Harsh", region: "North", sampleRate: 16000 });

    expect((await call("POST", "/api/line?" + q + "&line=marks-1", encodeWav(new Int16Array(16000), 16000))).json).toEqual({ saved: "marks-1" });
    expect(isWav(readFileSync(join(DIR, "harsh-north", "marks-1.wav")))).toBe(true);
    expect((await call("GET", "/api/progress?" + q)).json).toEqual({ folder: "harsh-north", saved: ["marks-1"] });
  });

  it("refuses a line not in the scripts, and anything that is not a recording", async () => {
    const q = "label=Harsh&region=North";
    await call("POST", "/api/speaker", JSON.stringify({ label: "Harsh", region: "North" }));
    expect((await call("POST", "/api/line?" + q + "&line=../../x", encodeWav(new Int16Array(10), 16000))).status).toBe(400);
    expect((await call("POST", "/api/line?" + q + "&line=marks-2", "x".repeat(100))).json.error).toBe("That was not a recording.");
    expect(existsSync(join(DIR, "harsh-north", "marks-2.wav"))).toBe(false);
  });
});

/** Start record.mjs and wait until it serves or exits; a test stops it itself. */
function start(env: Record<string, string | undefined>): Promise<{ child: ChildProcess; code: number | null; output: string }> {
  const child = spawn(process.execPath, ["scripts/speech/record.mjs"], { env: { ...process.env, ...env } });
  return new Promise((resolve) => {
    let output = "";
    const read = (c: Buffer) => {
      output += c.toString();
      if (output.includes("Open the page")) resolve({ child, code: null, output });
    };
    child.stdout!.on("data", read);
    child.stderr!.on("data", read);
    child.on("close", (code) => resolve({ child, code, output }));
  });
}

describe("the recording server started for the fresh test", () => {
  const home = mkdtempSync(join(tmpdir(), "rahat-voice-home-"));
  let port = 0;
  const env = () => ({ SPEECH_RECORD_PORT: String(port), HOME: home, SPEECH_TRIAL_DIR: undefined });
  const post = (label: string) =>
    fetch(`http://127.0.0.1:${port}/api/speaker`, { method: "POST", headers: { origin: `http://127.0.0.1:${port}` }, body: JSON.stringify({ label, region: "East" }) });
  const folder = join(home, "Desktop", "Rahat-voice-trial-2");
  beforeAll(async () => {
    port = await freePort();
  });
  afterAll(() => rmSync(home, { recursive: true, force: true }));

  it("shows sheet 2's chosen lines, keeps them in Rahat-voice-trial-2 and writes sheet 2 in the reader's file; a new reader is refused once the folder holds the other sheet's, and so is the next start", async () => {
    const run = await start({ ...env(), SPEECH_TRIAL_SHEET: "2", SPEECH_RECORD_PARTS: "marks" });
    try {
      expect(run.output).toContain(`${folder} (8 lines: marks)`);
      const html = await (await fetch(`http://127.0.0.1:${port}/`)).text();
      const shown = SECOND_SHEET.lines.filter((l) => html.includes(`"id":"${l.id}"`)).map((l) => l.id);
      expect(shown).toEqual(SECOND_SHEET.lines.filter((l) => l.part === "marks").map((l) => l.id));
      expect((await post("Meera")).status).toBe(200);
      expect(JSON.parse(readFileSync(join(folder, "meera-east", "speaker.json"), "utf8"))).toMatchObject({ sheet: "2" });
      mkdirSync(join(folder, "zoya-south"), { recursive: true });
      writeFileSync(join(folder, "zoya-south", "speaker.json"), JSON.stringify({ label: "Zoya", region: "South", sheet: "1" }));
      const ravi = await post("Ravi");
      expect(ravi.status).toBe(409);
      expect((await ravi.json()).error).toMatch(/read sheet 1/);
      expect(existsSync(join(folder, "ravi-east", "speaker.json"))).toBe(false);
    } finally {
      run.child.kill();
    }
    const again = await start({ ...env(), SPEECH_TRIAL_SHEET: "2" });
    again.child.kill();
    expect(again.code).toBe(1);
    expect(again.output).toMatch(/read sheet 1.*SPEECH_TRIAL_DIR/);
  });

  it("does not start on a sheet or a part it refuses", async () => {
    for (const bad of [{ SPEECH_TRIAL_SHEET: "3" }, { SPEECH_RECORD_PARTS: "requests", SPEECH_TRIAL_SHEET: "2" }]) {
      const run = await start({ ...env(), ...bad });
      run.child.kill();
      expect(run.code).toBe(1);
      expect(run.output).not.toContain("Recording page:");
    }
  });
});
