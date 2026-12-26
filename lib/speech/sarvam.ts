/**
 * The Sarvam connection: Rahat's one real speech service (lib/speech/door.ts),
 * the owner's choice on 14 November 2026, with the model in SPEECH_MODEL
 * (Saaras v4), told the names on the page as "keyterms" so a child's name is
 * written the way the register spells it. Two ways in:
 *
 * - **A piece at a time** (`sarvamTranscriber`), what Rahat's screens use: POST
 *   https://api.sarvam.ai/speech-to-text, multipart, with the WAV in `file`,
 *   `model`, `language_code` and `keyterms` as one JSON-encoded form field;
 *   the answer's `transcript` is the words. Under 30 seconds of audio a
 *   request. Errors: 400 (a request it could not read), 403 (the key), 422 (a
 *   setting), 429 (too many requests or the plan's limit), 500 and 503
 *   (Sarvam's side). Sarvam's REST page (read 14 November 2026) lists
 *   keyterms for Saaras v4 here, so the names are certain to be used.
 * - **Live** (`sarvamService`), which the voice trial compares it with:
 *   wss://api.sarvam.ai/speech-to-text-realtime/ws, with the settings as query
 *   parameters; the client sends {"event":"audio_input","audio":"<base64>"}
 *   with 16 kHz 16-bit mono samples (3,200 bytes is 100 ms), then
 *   {"event":"end"}; the server sends "transcript.partial" and
 *   "transcript.final" with `text`, "session.end" with `audio_duration_s` (the
 *   audio it bills), and "error" with `code`, `is_fatal` and `message`; close
 *   codes 1003 (rate limit, quota or a wrong key), 1008 (idle too long), 1011
 *   (Sarvam's own failure) and 4000 (a setting it refused). Sarvam's Saaras
 *   page says keyterms work over REST and Batch only, while the realtime guide
 *   and the keyterms how-to show them here; `npm run speech:check` reports
 *   what Sarvam does.
 *
 * Both send the key in the `api-subscription-key` header from Rahat's server.
 * Sarvam has no short-lived pass for a browser: its live connection lets a
 * browser in only with the whole key in the WebSocket sub-protocol, which
 * would hand every visitor the key. That is why Rahat's screens cut speech
 * into pieces in the browser (lib/speech/pieces.ts) and send each piece
 * through Rahat's own server. `keyterms` is a JSON list of up to 50 terms of
 * up to 64 characters, Saaras v4 only.
 */
import { CHUNK_BYTES, SPEECH_SAMPLE_RATE, SpeechError, type HeardWords, type ListenSetup, type Listening, type SpeechService, type Transcriber } from "./door";
import { MAX_PIECE_MS } from "./pieces";
import { encodeWav } from "./wav";

export const SARVAM_REALTIME_URL = "wss://api.sarvam.ai/speech-to-text-realtime/ws";
export const SARVAM_REST_URL = "https://api.sarvam.ai/speech-to-text";

/** Pay-as-you-go price of Saaras speech-to-text, live or a piece at a time, before 18% GST (Sarvam's pricing page, 14 November 2026). */
export const SARVAM_RUPEES_PER_MINUTE = 0.49;

const MAX_KEYTERMS = 50;
const MAX_KEYTERM_LENGTH = 64;

/** The models that take keyterms. */
const TAKES_KEYTERMS = new Set(["saaras:v4"]);

/**
 * The words Sarvam is told to expect: each name on the page as it is spelt
 * there, after "Rahat" (a teacher may say "Rahat, open 8-B's register"). When
 * the full names do not fit in 50, the separate words of the names are sent
 * instead, in the page's order, as many as fit. Then the school's own words
 * (its subjects, Classes and tests' codes), only while room is left: the names on
 * the page matter most. A term too long is cut at a word. No names and no
 * words, no terms: the trial's "without the names" setup hears exactly what
 * an untold service hears.
 */
export function sarvamKeyterms(names: string[], words: string[] = []): string[] {
  if ([...names, ...words].every((n) => n.trim() === "")) return [];
  const unique = (list: string[]) => {
    const seen = new Set<string>();
    return list.filter((t) => {
      const k = t.toLowerCase();
      if (t === "" || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  const clip = (t: string) => {
    if (t.length <= MAX_KEYTERM_LENGTH) return t;
    const cut = t.slice(0, MAX_KEYTERM_LENGTH + 1);
    const space = cut.lastIndexOf(" ");
    return (space > 0 ? cut.slice(0, space) : t.slice(0, MAX_KEYTERM_LENGTH)).trim();
  };
  const tidy = (t: string) => clip(t.trim().replace(/\s+/g, " "));
  let named = unique(["Rahat", ...names.map(tidy)]);
  if (named.length > MAX_KEYTERMS) named = unique(["Rahat", ...names.flatMap((n) => n.trim().split(/\s+/)).map(clip)]).slice(0, MAX_KEYTERMS);
  return unique([...named, ...words.map(tidy)]).slice(0, MAX_KEYTERMS);
}

/** The WebSocket address with Rahat's settings. Keyterms go only to a model that takes them. */
export function sarvamUrl(options: { model: string; language: ListenSetup["language"]; keyterms: string[] }): string {
  const params = new URLSearchParams({
    model: options.model,
    language_code: options.language,
    mode: "transcribe",
    encoding: "linear16",
    sample_rate: String(SPEECH_SAMPLE_RATE),
  });
  if (TAKES_KEYTERMS.has(options.model) && options.keyterms.length > 0) params.set("keyterms", JSON.stringify(options.keyterms));
  return `${SARVAM_REALTIME_URL}?${params.toString()}`;
}

export type SarvamEvent =
  | { kind: "words"; words: HeardWords }
  | { kind: "end"; billedSeconds: number | null }
  | { kind: "error"; message: string; fatal: boolean; code: string | number | null }
  | { kind: "other"; event: string };

/** One message from Sarvam, as Rahat uses it. Anything it does not know is "other". */
export function readSarvamEvent(message: unknown): SarvamEvent {
  const m = (typeof message === "object" && message !== null ? message : {}) as Record<string, unknown>;
  const event = typeof m.event === "string" ? m.event : typeof m.type === "string" ? m.type : "";
  if (event === "transcript.partial" || event === "transcript.final") {
    return { kind: "words", words: { final: event === "transcript.final", text: typeof m.text === "string" ? m.text : "" } };
  }
  if (event === "session.end") {
    const seconds = Number(m.audio_duration_s);
    return { kind: "end", billedSeconds: Number.isFinite(seconds) ? seconds : null };
  }
  if (event === "error") {
    const code = typeof m.code === "string" || typeof m.code === "number" ? m.code : null;
    return { kind: "error", message: typeof m.message === "string" ? m.message : "Sarvam reported an error.", fatal: m.is_fatal === true, code };
  }
  return { kind: "other", event };
}

/** What a WebSocket close code from Sarvam means, in plain words. */
export function sarvamCloseMessage(code: number, reason: string): string {
  const why = reason ? ` (${reason})` : "";
  if (code === 1003) return `Sarvam refused the connection: too many at once, no credit left, or a wrong key${why}.`;
  if (code === 1008) return `Sarvam hung up after hearing nothing for too long${why}.`;
  if (code === 1011) return `Sarvam failed on its side; trying again later may work${why}.`;
  if (code === 4000) return `Sarvam refused a setting (the model, the language or the names list), or the account is not enabled for it${why}.`;
  return `Sarvam closed the connection with code ${code}${why}.`;
}

type SarvamOptions = {
  apiKey: string;
  model: string;
  /** How long to wait for Sarvam to take the connection; 10 seconds unless a test says otherwise. */
  openTimeoutMs?: number;
  /** Tests pass a stand-in for the global WebSocket. */
  WebSocketImpl?: typeof WebSocket;
};

/** Sarvam's realtime speech-to-text as a speech service. */
export function sarvamService(options: SarvamOptions): SpeechService {
  const Socket = options.WebSocketImpl ?? WebSocket;
  return {
    id: `sarvam ${options.model}`,
    rupeesPerMinute: SARVAM_RUPEES_PER_MINUTE,
    listen(setup, onWords, onError) {
      const url = sarvamUrl({ model: options.model, language: setup.language, keyterms: sarvamKeyterms(setup.names, setup.words) });
      // Node's WebSocket (undici) takes headers in an options object; the DOM
      // type only knows sub-protocols, hence the cast.
      const ws = new Socket(url, { headers: { "api-subscription-key": options.apiKey } } as unknown as string[]);
      ws.binaryType = "arraybuffer";

      let opened = false;
      let failedToOpen = false;
      let ending: { resolve: (r: { billedSeconds: number | null }) => void; reject: (e: SpeechError) => void } | null = null;
      let billedSeconds: number | null = null;
      let ended = false;

      return new Promise<Listening>((resolveOpen, rejectOpen) => {
        const failToOpen = (error: SpeechError) => {
          if (opened || failedToOpen) return;
          failedToOpen = true;
          clearTimeout(openTimer);
          rejectOpen(error);
          if (ws.readyState === ws.CONNECTING || ws.readyState === ws.OPEN) ws.close(1000);
        };
        const openTimeoutMs = options.openTimeoutMs ?? 10_000;
        const openTimer = setTimeout(
          () => failToOpen(new SpeechError(`Sarvam did not take the connection within ${Math.round(openTimeoutMs / 1000)} seconds.`, true, "timeout")),
          openTimeoutMs,
        );

        ws.addEventListener("open", () => {
          if (failedToOpen) {
            ws.close(1000);
            return;
          }
          opened = true;
          clearTimeout(openTimer);
          resolveOpen(listening);
        });

        // Node's WebSocket (undici) fires only "error", never "close", when the
        // handshake fails: a refused connection, a host that does not resolve, an
        // HTTP refusal of the upgrade. After it opens, an error is followed by a close.
        ws.addEventListener("error", () => {
          if (!opened) failToOpen(new SpeechError("Rahat could not reach Sarvam's live connection.", true, "unreachable"));
        });

        ws.addEventListener("message", (e: MessageEvent) => {
          let parsed: unknown;
          try {
            parsed = JSON.parse(typeof e.data === "string" ? e.data : new TextDecoder().decode(e.data as ArrayBuffer));
          } catch {
            return;
          }
          const ev = readSarvamEvent(parsed);
          if (ev.kind === "words") onWords(ev.words);
          else if (ev.kind === "end") {
            ended = true;
            billedSeconds = ev.billedSeconds;
            ending?.resolve({ billedSeconds });
            ending = null;
            ws.close(1000);
          } else if (ev.kind === "error") {
            const error = new SpeechError(`Sarvam: ${ev.message}`, ev.fatal, ev.code);
            onError(error);
            if (ev.fatal) {
              ending?.reject(error);
              ending = null;
            }
          }
        });

        ws.addEventListener("close", (e: CloseEvent) => {
          if (!opened) {
            failToOpen(new SpeechError(sarvamCloseMessage(e.code, e.reason), true, e.code));
            return;
          }
          if (ended) return;
          if (e.code === 1000) {
            ending?.resolve({ billedSeconds });
          } else {
            const error = new SpeechError(sarvamCloseMessage(e.code, e.reason), true, e.code);
            onError(error);
            ending?.reject(error);
          }
          ending = null;
        });

        const listening: Listening = {
          send(pcm) {
            if (ws.readyState !== ws.OPEN) return;
            for (let at = 0; at < pcm.length; at += CHUNK_BYTES) {
              const chunk = pcm.subarray(at, at + CHUNK_BYTES);
              ws.send(JSON.stringify({ event: "audio_input", audio: Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength).toString("base64") }));
            }
          },
          finish(timeoutMs) {
            if (ended) return Promise.resolve({ billedSeconds });
            if (ws.readyState !== ws.OPEN) return Promise.reject(new SpeechError("Sarvam's connection is already closed.", true));
            return new Promise((resolve, reject) => {
              const timer = setTimeout(() => {
                ending = null;
                ws.close(1000);
                reject(new SpeechError(`Sarvam sent no last words within ${Math.round(timeoutMs / 1000)} seconds.`, true));
              }, timeoutMs);
              ending = {
                resolve: (r) => {
                  clearTimeout(timer);
                  resolve(r);
                },
                reject: (err) => {
                  clearTimeout(timer);
                  reject(err);
                },
              };
              ws.send(JSON.stringify({ event: "end" }));
            });
          },
          close() {
            ending = null;
            if (ws.readyState === ws.OPEN || ws.readyState === ws.CONNECTING) ws.close(1000);
          },
        };
      });
    },
  };
}

/** What an HTTP status from Sarvam's one-request speech-to-text means, in plain words. */
export function sarvamHttpMessage(status: number, detail: string): string {
  const why = detail ? ` (${detail})` : "";
  if (status === 400) return `Sarvam could not read the request: the sound, the model or the names list${why}.`;
  if (status === 401 || status === 403) return `Sarvam refused the key: a wrong key, or no credit left${why}.`;
  if (status === 422) return `Sarvam refused a setting (the model, the language or the names list)${why}.`;
  if (status === 429) return `Sarvam says too many requests at once, or the plan's limit is reached; trying again shortly may work${why}.`;
  if (status >= 500) return `Sarvam failed on its side; trying again later may work${why}.`;
  return `Sarvam answered with HTTP status ${status}${why}.`;
}

/** The reason in an error answer from Sarvam, whichever shape it takes, cut short. */
function errorDetail(body: unknown): string {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const inner = (typeof b.error === "object" && b.error !== null ? b.error : {}) as Record<string, unknown>;
  const text = [inner.message, b.message, b.detail, b.error].find((v) => typeof v === "string") as string | undefined;
  return text ? text.slice(0, 200) : "";
}

type SarvamTranscriberOptions = {
  apiKey: string;
  model: string;
  /** Tests pass a stand-in for the global fetch. */
  fetchImpl?: typeof fetch;
};

/**
 * Whether this server can hear: Sarvam's key is set. Without it the speech
 * route answers every piece "Voice isn't switched on" (503), so a screen shows
 * its Speak control only when this is true. The key is on the owner's Mac for
 * the voice trial and reaches the live site only once the trial has passed.
 */
export function speechIsOn(): boolean {
  return Boolean(process.env.SARVAM_API_KEY);
}

/** Sarvam's one-request speech-to-text: one piece of speech written down per request. */
export function sarvamTranscriber(options: SarvamTranscriberOptions): Transcriber {
  const doFetch = options.fetchImpl ?? fetch;
  return {
    id: `sarvam ${options.model}, in pieces`,
    provider: "sarvam",
    model: options.model,
    rupeesPerMinute: SARVAM_RUPEES_PER_MINUTE,
    async transcribe(setup, pcm, timeoutMs = 15000) {
      const seconds = pcm.length / (SPEECH_SAMPLE_RATE * 2);
      if (seconds * 1000 > MAX_PIECE_MS) {
        throw new SpeechError(`A piece of ${seconds.toFixed(1)} seconds is longer than Rahat sends Sarvam at once.`, true, "too-long");
      }
      const form = new FormData();
      form.set("file", new Blob([encodeWav(pcm, SPEECH_SAMPLE_RATE) as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "speech.wav");
      form.set("model", options.model);
      form.set("language_code", setup.language);
      const keyterms = TAKES_KEYTERMS.has(options.model) ? sarvamKeyterms(setup.names, setup.words) : [];
      if (keyterms.length > 0) form.set("keyterms", JSON.stringify(keyterms));
      let response: Response;
      try {
        response = await doFetch(SARVAM_REST_URL, {
          method: "POST",
          headers: { "api-subscription-key": options.apiKey },
          body: form,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        const timedOut = (error as Error)?.name === "TimeoutError";
        throw new SpeechError(
          timedOut ? `Sarvam sent no words within ${Math.round(timeoutMs / 1000)} seconds.` : "Rahat could not reach Sarvam.",
          true,
          timedOut ? "timeout" : "network",
        );
      }
      let body: unknown = null;
      try {
        body = await response.json();
      } catch (error) {
        // A refusal is still a refusal without a readable reason. An answer that cannot be read is not "no words":
        // the piece is said again rather than its marks quietly lost.
        if (response.ok) {
          const timedOut = (error as Error)?.name === "TimeoutError";
          throw new SpeechError(
            timedOut ? `Sarvam sent no words within ${Math.round(timeoutMs / 1000)} seconds.` : "Sarvam's answer could not be read.",
            true,
            timedOut ? "timeout" : "unreadable",
          );
        }
      }
      if (!response.ok) throw new SpeechError(sarvamHttpMessage(response.status, errorDetail(body)), true, response.status);
      const transcript = (body as { transcript?: unknown } | null)?.transcript;
      if (typeof transcript !== "string") throw new SpeechError("Sarvam's answer had no transcript in it.", true, "unreadable");
      // Sarvam's answer does not say what it billed; it bills the audio sent.
      return { text: transcript, billedSeconds: seconds };
    },
  };
}
