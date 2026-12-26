// `npm run speech:record`: the voice trial's recording page on this Mac
// (docs/voice.md). It serves the page from scripts/speech/record-page.mjs at
// http://localhost:3200 (SPEECH_RECORD_PORT to change it) and saves each line
// a person reads as a WAV file in ~/Desktop/Rahat-voice-trial/<speaker>/
// (SPEECH_TRIAL_DIR to change it), outside Rahat's code. SPEECH_TRIAL_SHEET=2
// records the fresh test's sheet into ~/Desktop/Rahat-voice-trial-2/ instead,
// and SPEECH_RECORD_PARTS=marks,hard,attendance shows a reader only those parts. It listens on this
// Mac only and answers only its own page, opened as localhost, so another
// web page open in Chrome cannot send it a recording. It sends nothing
// anywhere: `npm run speech:trial` later plays the files to Sarvam.

import { createServer } from "node:http";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_WAV_BYTES, SAMPLE_RATE, WORKLET_JS, isWav, onlyParts, otherSheet, pageHtml, sheetChosen, speakerFolder } from "./record-page.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
let sheet;
let scripts;
try {
  sheet = sheetChosen(process.env.SPEECH_TRIAL_SHEET);
  scripts = onlyParts(JSON.parse(readFileSync(join(ROOT, sheet.file), "utf8")), process.env.SPEECH_RECORD_PARTS);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
const microphone = JSON.parse(readFileSync(join(ROOT, "lib/speech/microphone.json"), "utf8"));
const DIR = resolve(process.env.SPEECH_TRIAL_DIR ?? join(homedir(), "Desktop", sheet.folder));
const PORT = Number(process.env.SPEECH_RECORD_PORT ?? 3200);
const LINE_IDS = new Set(scripts.lines.map((l) => l.id));

mkdirSync(DIR, { recursive: true });

/** Why this folder cannot take this sheet: a reader in it read the other one, and the trial refuses a mixed folder. */
function folderClash() {
  for (const d of readdirSync(DIR, { withFileTypes: true })) {
    const about = join(DIR, d.name, "speaker.json");
    const clash = d.isDirectory() && existsSync(about) ? otherSheet(JSON.parse(readFileSync(about, "utf8")), sheet) : null;
    if (clash) return clash;
  }
  return null;
}
const mixed = folderClash();
if (mixed) {
  console.error(mixed);
  process.exit(1);
}

const page = pageHtml({ scripts, microphone, folder: DIR });

function send(res, status, type, body) {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(body);
}
const json = (res, status, value) => send(res, status, "application/json", JSON.stringify(value));

function readBody(req, limit) {
  return new Promise((ok, fail) => {
    const parts = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        fail(new Error("The recording is too long."));
        req.destroy();
      } else parts.push(c);
    });
    req.on("end", () => ok(Buffer.concat(parts)));
    req.on("error", fail);
  });
}

const server = createServer(async (req, res) => {
  // Only this server's own page, opened as localhost, may talk to it. The Host
  // check stops a web address that points at this Mac; the Origin check stops
  // another web page from sending a recording (Chrome names the page that
  // sends every POST, and a page may not hide it).
  const host = req.headers.host ?? "";
  const ours = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
  if (!ours.includes(host)) return json(res, 403, { error: "Open the page at http://localhost:" + PORT });
  if (req.method !== "GET" && !ours.map((h) => `http://${h}`).includes(req.headers.origin ?? "")) return json(res, 403, { error: "Only the recording page may save." });
  const url = new URL(req.url ?? "/", `http://${host}`);
  try {
    if (req.method === "GET" && url.pathname === "/") return send(res, 200, "text/html; charset=utf-8", page);
    if (req.method === "GET" && url.pathname === "/worklet.js") return send(res, 200, "text/javascript", WORKLET_JS);

    if (req.method === "GET" && url.pathname === "/api/progress") {
      const folder = speakerFolder(url.searchParams.get("label"), url.searchParams.get("region"));
      const dir = join(DIR, folder);
      const saved = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".wav")).map((f) => f.slice(0, -4)).filter((id) => LINE_IDS.has(id)) : [];
      return json(res, 200, { folder, saved });
    }

    if (req.method === "POST" && url.pathname === "/api/speaker") {
      const body = JSON.parse((await readBody(req, 10_000)).toString("utf8"));
      const folder = speakerFolder(body.label, body.region);
      mkdirSync(join(DIR, folder), { recursive: true });
      const about = join(DIR, folder, "speaker.json");
      const label = String(body.label).trim();
      if (existsSync(about)) {
        // "Anu" and "anu." make the same folder: keep two people apart unless the label is typed exactly as before.
        const before = JSON.parse(readFileSync(about, "utf8"));
        if (before.label !== label) return json(res, 409, { error: `"${before.label}" from ${before.region} already used a label like this. To carry on as them, type it exactly like that; otherwise add a letter.` });
        const clash = otherSheet(before, sheet);
        if (clash) return json(res, 409, { error: clash });
      } else {
        // Checked again: a page for the other sheet may have been started on this folder since this one.
        const clash = folderClash();
        if (clash) return json(res, 409, { error: clash });
        writeFileSync(about, JSON.stringify({ label, region: body.region, sheet: sheet.number, startedAt: new Date().toISOString(), browser: req.headers["user-agent"] ?? "", microphone, sampleRate: SAMPLE_RATE }, null, 2));
      }
      return json(res, 200, { folder });
    }

    if (req.method === "POST" && url.pathname === "/api/line") {
      const folder = speakerFolder(url.searchParams.get("label"), url.searchParams.get("region"));
      const line = url.searchParams.get("line") ?? "";
      if (!LINE_IDS.has(line)) return json(res, 400, { error: "That line is not in the scripts." });
      if (req.headers["content-type"] !== "audio/wav") return json(res, 400, { error: "That was not a recording." });
      if (!existsSync(join(DIR, folder, "speaker.json"))) return json(res, 400, { error: "Press Start first." });
      const clash = otherSheet(JSON.parse(readFileSync(join(DIR, folder, "speaker.json"), "utf8")), sheet);
      if (clash) return json(res, 409, { error: clash });
      const wav = await readBody(req, MAX_WAV_BYTES);
      if (!isWav(wav)) return json(res, 400, { error: "That was not a recording." });
      writeFileSync(join(DIR, folder, `${line}.wav`), wav);
      console.log(`Saved ${folder}/${line}.wav (${(wav.length / (SAMPLE_RATE * 2)).toFixed(1)} s)`);
      return json(res, 200, { saved: line });
    }

    return json(res, 404, { error: "Not found." });
  } catch (error) {
    return json(res, 400, { error: error instanceof Error ? error.message : String(error) });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Recording page: http://localhost:${PORT}`);
  console.log(`Recordings go to ${DIR} (${scripts.lines.length} lines: ${Object.keys(scripts.parts).join(", ")})`);
  console.log("Open the page in Chrome on this Mac. Press Ctrl+C here to stop.");
});
