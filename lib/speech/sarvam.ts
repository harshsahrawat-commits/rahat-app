/**
 * The Sarvam connection: Rahat's one real speech service (lib/speech/door.ts),
 * the owner's choice on 14 November 2026. It talks to Sarvam's realtime
 * speech-to-text WebSocket with the model in SPEECH_MODEL (Saaras v4), told
 * the names on the page as "keyterms" so a child's name is written the way the
 * register spells it.
 *
 * The protocol, from Sarvam's "Realtime Streaming" guide, its API reference
 * and its keyterms how-to (read 14 November 2026):
 * - wss://api.sarvam.ai/speech-to-text-realtime/ws, with the settings as query
 *   parameters and the key in the `api-subscription-key` header, so it runs
 *   on Rahat's server only and never reaches a browser;
 * - the client sends {"event":"audio_input","audio":"<base64>"} with 16 kHz
 *   16-bit mono samples (3,200 bytes is 100 ms), then {"event":"end"};
 * - the server sends "transcript.partial" and "transcript.final" with `text`,
 *   "session.end" with `audio_duration_s` (the audio it bills), and "error"
 *   with `code`, `is_fatal` and `message`;
 * - close codes 1003 (rate limit, quota or a wrong key), 1008 (idle too long),
 *   1011 (Sarvam's own failure) and 4000 (a setting it refused).
 * `keyterms` is a JSON list of up to 50 terms of up to 64 characters, Saaras
 * v4 only. Sarvam's Saaras page says keyterms work over REST and Batch only,
 * while the realtime guide and the keyterms how-to show them on the realtime
 * WebSocket; `npm run speech:check` sends them and reports what Sarvam says.
 */
import { CHUNK_BYTES, SPEECH_SAMPLE_RATE, SpeechError, type HeardWords, type ListenSetup, type Listening, type SpeechService } from "./door";

export const SARVAM_REALTIME_URL = "wss://api.sarvam.ai/speech-to-text-realtime/ws";

/** Pay-as-you-go price of Saaras speech-to-text, before 18% GST (Sarvam's pricing page, 14 November 2026). */
export const SARVAM_RUPEES_PER_MINUTE = 0.49;

const MAX_KEYTERMS = 50;
const MAX_KEYTERM_LENGTH = 64;

/** The models that take keyterms. */
const TAKES_KEYTERMS = new Set(["saaras:v4"]);

/**
 * The words Sarvam is told to expect: each name on the page as it is spelt
 * there, after "Rahat" (a teacher may say "Rahat, open 8-B's register"). When
 * the full names do not fit in 50, the separate words of the names are sent
 * instead, in the page's order, as many as fit. A name too long for a term is
 * cut at a word. No names, no terms: the trial's "without the names" setup
 * hears exactly what an untold service hears.
 */
export function sarvamKeyterms(names: string[]): string[] {
  if (names.every((n) => n.trim() === "")) return [];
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
  const full = unique(["Rahat", ...names.map((n) => clip(n.trim().replace(/\s+/g, " ")))]);
  if (full.length <= MAX_KEYTERMS) return full;
  const parts = unique(["Rahat", ...names.flatMap((n) => n.trim().split(/\s+/)).map(clip)]);
  return parts.slice(0, MAX_KEYTERMS);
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
      const url = sarvamUrl({ model: options.model, language: setup.language, keyterms: sarvamKeyterms(setup.names) });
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
