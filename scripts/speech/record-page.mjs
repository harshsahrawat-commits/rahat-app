// The voice trial's recording page (docs/voice.md): what scripts/speech/record.mjs
// serves on localhost, and the small pieces it and its test share. Plain
// JavaScript, so `npm run speech:record` runs with Node alone. The page shows
// one script line at a time, records it in Chrome with the microphone
// settings Rahat itself uses (lib/speech/microphone.json) at 16 kHz, and sends
// each line to the local server as a WAV file. Nothing leaves the Mac here;
// the recordings go to Sarvam only when the trial runs (npm run speech:trial).
// SPEECH_TRIAL_SHEET picks the sheet (1, the first; 2, the fresh test's 40
// new children) and SPEECH_RECORD_PARTS the parts a reader is shown.

/** Where a speaker may say they grew up, so the report can show names right by region. */
export const REGIONS = ["North", "South", "East", "West", "Northeast", "Central", "Outside India"];

/** The samples per second every recording is saved at: what the speech service is sent. */
export const SAMPLE_RATE = 16000;

/** The largest recording the server accepts: about ten minutes at 16 kHz. */
export const MAX_WAV_BYTES = 20 * 1024 * 1024;

/**
 * The sheets a reader can record, each with the folder on the Desktop its
 * recordings go in. lib/speech/trial.ts names the same sheets and folders
 * (TRIAL_SHEETS), so the trial plays back what was recorded; a test holds
 * the two together.
 */
export const SHEETS = {
  "1": { file: "lib/speech/trial/scripts.json", folder: "Rahat-voice-trial" },
  "2": { file: "lib/speech/trial/scripts-2.json", folder: "Rahat-voice-trial-2" },
};

/** The sheet SPEECH_TRIAL_SHEET names, with its number: the first when it is not set. */
export function sheetChosen(value) {
  const key = value === undefined || value === "" ? "1" : String(value).trim();
  if (!Object.hasOwn(SHEETS, key)) throw new Error(`SPEECH_TRIAL_SHEET must be 1 or 2, not "${value}".`);
  return { number: key, ...SHEETS[key] };
}

/**
 * Why a speaker's folder cannot take this sheet's recordings, or null when it
 * can. Both sheets use the same line ids, so a folder of one sheet's
 * recordings must never get the other's; a folder whose file names no sheet
 * was recorded before the sheet was written down, on the first.
 */
export function otherSheet(about, sheet) {
  const theirs = about.sheet ?? "1";
  return theirs === sheet.number ? null : `"${about.label}" from ${about.region} read sheet ${theirs} into this folder, and this page records sheet ${sheet.number}. Start the page with SPEECH_TRIAL_SHEET=${theirs}, or point SPEECH_TRIAL_DIR at sheet ${sheet.number}'s own folder.`;
}

/**
 * The sheet cut to the parts SPEECH_RECORD_PARTS names ("marks,hard"), in
 * the sheet's own order, so a reader of the fresh test reads only the mark
 * lists and the hard cases. Unset, the whole sheet. A part the sheet has
 * not is refused rather than skipped, so a typo never leaves a reader with
 * nothing to read.
 */
export function onlyParts(scripts, value) {
  if (value === undefined || value.trim() === "") return scripts;
  const has = Object.keys(scripts.parts);
  const wanted = value.split(",").map((p) => p.trim()).filter(Boolean);
  if (wanted.length === 0) throw new Error(`SPEECH_RECORD_PARTS names no part; this sheet has ${has.join(", ")}.`);
  const missing = wanted.filter((p) => !has.includes(p));
  if (missing.length > 0) throw new Error(`SPEECH_RECORD_PARTS names ${missing.join(", ")}, which this sheet has not; it has ${has.join(", ")}.`);
  const parts = Object.fromEntries(has.filter((p) => wanted.includes(p)).map((p) => [p, scripts.parts[p]]));
  return { ...scripts, parts, lines: scripts.lines.filter((l) => wanted.includes(l.part)) };
}

/**
 * The folder a speaker's recordings go in, from the label they typed and
 * where they grew up: letters in any script ("हर्ष" works), digits and
 * hyphens only, so a label can never point outside the trial folder.
 */
export function speakerFolder(label, region) {
  const slug = (s) =>
    String(s ?? "")
      .toLowerCase()
      .normalize("NFC")
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  const who = slug(label);
  if (!who) throw new Error("Type a short label first, such as a first name.");
  if (!REGIONS.includes(region)) throw new Error("Pick where you grew up.");
  return `${who}-${slug(region)}`;
}

/** Whether the bytes start like a WAV file. */
export function isWav(bytes) {
  const text = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  return bytes.length >= 44 && text(0) === "RIFF" && text(8) === "WAVE";
}

/**
 * A WAV file around 16-bit mono samples (an Int16Array). It runs in the
 * browser too: the page's script carries this function's own text, so it
 * must use nothing from outside it.
 */
export function encodeWav(samples, sampleRate) {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (at, s) => {
    for (let k = 0; k < s.length; k++) bytes[at + k] = s.charCodeAt(k);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let k = 0; k < samples.length; k++) view.setInt16(44 + k * 2, samples[k], true);
  return bytes;
}

/**
 * The microphone's samples (Float32Arrays at `fromRate`) as 16-bit samples
 * at SAMPLE_RATE. Chrome records at 16 kHz itself when it can; otherwise each
 * output sample is the average of the input samples it covers, which keeps
 * the high hiss out of speech. Runs in the browser too, like encodeWav.
 */
export function toPcm16(chunks, fromRate, toRate) {
  let length = 0;
  for (const c of chunks) length += c.length;
  const all = new Float32Array(length);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  const ratio = fromRate / toRate;
  const outLength = Math.floor(all.length / ratio);
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.max(start + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let k = start; k < end && k < all.length; k++) sum += all[k];
    const v = Math.max(-1, Math.min(1, sum / (end - start)));
    out[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
  }
  return out;
}

/** The audio worklet that hands the page each block of microphone samples. */
export const WORKLET_JS = `class RahatRecorder extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) this.port.postMessage(channel.slice(0));
    return true;
  }
}
registerProcessor("rahat-recorder", RahatRecorder);
`;

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The page: the scripts, the microphone settings and the folder are written into it. */
export function pageHtml({ scripts, microphone, folder }) {
  const lines = scripts.lines.map((l) => ({ id: l.id, part: l.part, text: l.text }));
  const data = JSON.stringify({ lines, parts: scripts.parts, microphone, regions: REGIONS, sampleRate: SAMPLE_RATE }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rahat voice trial: recording</title>
<style>
  :root { --ink: #1d2433; --soft: #5b6475; --line: #d9dde5; --accent: #8a1c2b; --bg: #fafaf7; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 18px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  main { padding: 48px 64px; min-height: 100vh; display: flex; flex-direction: column; gap: 28px; }
  header { display: flex; justify-content: space-between; align-items: baseline; color: var(--soft); }
  h1 { font-size: 28px; margin: 0; color: var(--ink); }
  .card { background: #fff; border: 1px solid var(--line); border-radius: 14px; padding: 40px 48px; }
  .line { font-size: 44px; line-height: 1.35; font-weight: 500; min-height: 3em; }
  .part { font-size: 16px; text-transform: uppercase; letter-spacing: .08em; color: var(--accent); margin-bottom: 18px; }
  .row { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; }
  button { font: inherit; font-size: 20px; padding: 14px 32px; border-radius: 10px; border: 1px solid var(--line); background: #fff; cursor: pointer; }
  button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
  button:disabled { opacity: .5; cursor: default; }
  label { display: block; color: var(--soft); margin-bottom: 6px; }
  input, select { font: inherit; padding: 10px 14px; border-radius: 8px; border: 1px solid var(--line); min-width: 280px; }
  .meter { width: 240px; height: 10px; background: var(--line); border-radius: 5px; overflow: hidden; }
  .meter > div { height: 100%; width: 0; background: #2f7d4f; transition: width .08s; }
  .status { color: var(--soft); min-height: 1.5em; }
  .error { color: var(--accent); }
  .hidden { display: none; }
</style>
</head>
<body>
<main>
  <header><h1>Rahat voice trial</h1><span id="progress"></span></header>

  <section id="start" class="card">
    <p>Thank you for reading. One line shows at a time: read it the way a teacher would, then press <b>Next</b>. Press <b>Redo</b> only after a big stumble; small "umm"s are good.</p>
    <p>This page records your voice reading each line, keeps the recordings on this Mac in <code>${escapeHtml(folder)}</code>, sends them to Sarvam, the speech service Rahat uses, only to be written down for this test, and they can be deleted whenever you ask.</p>
    <div class="row" style="margin-top: 24px; align-items: flex-end;">
      <div><label for="who">A short label (a first name is fine)</label><input id="who" autocomplete="off"></div>
      <div><label for="region">Where you grew up</label><select id="region"><option value="">Choose…</option></select></div>
      <button id="begin" class="primary">Start</button>
    </div>
    <p id="start-status" class="status error"></p>
  </section>

  <section id="intro" class="card hidden">
    <div class="part" id="intro-part"></div>
    <p id="intro-text" style="font-size: 24px;"></p>
    <button id="intro-go" class="primary">Begin</button>
  </section>

  <section id="reading" class="card hidden">
    <div class="part" id="reading-part"></div>
    <div class="line" id="line"></div>
    <div class="row" style="margin-top: 32px;">
      <button id="next" class="primary">Next</button>
      <button id="redo">Redo</button>
      <span class="meter"><div id="level"></div></span>
      <span style="flex: 1"></span>
      <button id="pause">Stop for now</button>
    </div>
    <p id="status" class="status"></p>
  </section>

  <section id="done" class="card hidden">
    <p style="font-size: 28px;">All done. Thank you! You can close this page.</p>
  </section>
</main>
<script>
const DATA = ${data};
${encodeWav.toString()}
${toPcm16.toString()}
const $ = (id) => document.getElementById(id);
for (const r of DATA.regions) { const o = document.createElement("option"); o.value = r; o.textContent = r; $("region").append(o); }

let speaker = null;
let index = 0;
let saved = new Set();
let context = null;
let recording = false;
let chunks = [];

function show(id) { for (const s of ["start", "intro", "reading", "done"]) $(s).classList.toggle("hidden", s !== id); }
function query(extra) { return new URLSearchParams({ label: speaker.label, region: speaker.region, ...extra }).toString(); }

async function openMicrophone() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: DATA.microphone });
  let source;
  try {
    context = new AudioContext({ sampleRate: DATA.sampleRate });
    source = context.createMediaStreamSource(stream);
  } catch {
    // This browser cannot record at 16 kHz itself: record at its own rate and convert.
    context = new AudioContext();
    source = context.createMediaStreamSource(stream);
  }
  await context.audioWorklet.addModule("/worklet.js");
  const node = new AudioWorkletNode(context, "rahat-recorder");
  node.port.onmessage = (e) => {
    const block = e.data;
    if (recording) chunks.push(block);
    let peak = 0;
    for (let k = 0; k < block.length; k++) peak = Math.max(peak, Math.abs(block[k]));
    $("level").style.width = Math.min(100, Math.round(peak * 140)) + "%";
  };
  source.connect(node);
}

function nextUnsaved(from) {
  let k = from;
  while (k < DATA.lines.length && saved.has(DATA.lines[k].id)) k++;
  return k;
}

function present() {
  $("progress").textContent = "Line " + Math.min(index + 1, DATA.lines.length) + " of " + DATA.lines.length;
  if (index >= DATA.lines.length) { recording = false; show("done"); return; }
  const line = DATA.lines[index];
  const previous = DATA.lines[index - 1];
  if (!previous || previous.part !== line.part) {
    if ($("intro").dataset.part !== line.part) {
      $("intro").dataset.part = line.part;
      $("intro-part").textContent = DATA.parts[line.part].title;
      $("intro-text").textContent = DATA.parts[line.part].intro;
      recording = false;
      show("intro");
      return;
    }
  }
  $("reading-part").textContent = DATA.parts[line.part].title;
  $("line").textContent = line.text;
  $("status").textContent = "Recording. Read the line, then press Next.";
  $("status").classList.remove("error");
  chunks = [];
  recording = true;
  show("reading");
}

$("begin").onclick = async () => {
  $("start-status").textContent = "";
  const label = $("who").value.trim();
  const region = $("region").value;
  if (!label) { $("start-status").textContent = "Type a short label first, such as a first name."; return; }
  if (!region) { $("start-status").textContent = "Pick where you grew up."; return; }
  speaker = { label, region };
  try {
    const r = await fetch("/api/speaker", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(speaker) });
    if (!r.ok) throw new Error((await r.json()).error);
    const p = await (await fetch("/api/progress?" + query({}))).json();
    saved = new Set(p.saved);
    if (!context) await openMicrophone();
    await context.resume();
    index = nextUnsaved(0);
    $("intro").dataset.part = "";
    present();
  } catch (e) {
    $("start-status").textContent = e.name === "NotAllowedError" ? "Chrome was not allowed to use the microphone. Allow it in the address bar, then press Start again." : String(e.message || e);
  }
};

$("intro-go").onclick = () => present();

$("redo").onclick = () => { chunks = []; recording = true; $("status").textContent = "Recording again. Read the line, then press Next."; $("status").classList.remove("error"); };

$("pause").onclick = () => { recording = false; chunks = []; show("start"); };

$("next").onclick = async () => {
  recording = false;
  const line = DATA.lines[index];
  const samples = toPcm16(chunks, context.sampleRate, DATA.sampleRate);
  if (samples.length < DATA.sampleRate / 2) {
    $("status").textContent = "Nothing was recorded. Press Redo and read the line.";
    $("status").classList.add("error");
    return;
  }
  $("next").disabled = true;
  $("status").textContent = "Saving…";
  try {
    const r = await fetch("/api/line?" + query({ line: line.id }), { method: "POST", headers: { "content-type": "audio/wav" }, body: encodeWav(samples, DATA.sampleRate) });
    if (!r.ok) throw new Error((await r.json()).error);
    saved.add(line.id);
    index = nextUnsaved(index + 1);
    present();
  } catch (e) {
    $("status").textContent = "Not saved: " + (e.message || e) + ". Press Next to try again, or Redo.";
    $("status").classList.add("error");
  } finally {
    $("next").disabled = false;
  }
};
</script>
</body>
</html>
`;
}
