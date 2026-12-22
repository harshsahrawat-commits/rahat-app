import { describe, expect, it } from "vitest";
import { SpeechError, type HeardWords } from "./door";
import { SARVAM_REST_URL, readSarvamEvent, sarvamCloseMessage, sarvamHttpMessage, sarvamKeyterms, sarvamService, sarvamTranscriber, sarvamUrl } from "./sarvam";
import { decodeWav } from "./wav";

describe("the names Sarvam is told to expect", () => {
  it("sends 'Rahat' and each name once, as the page spells it", () => {
    expect(sarvamKeyterms(["Aarav Sharma", "Joel D'Souza", "aarav sharma", "  Mary-Ann   Thomas "])).toEqual(["Rahat", "Aarav Sharma", "Joel D'Souza", "Mary-Ann Thomas"]);
  });

  it("sends nothing when the page has no names", () => {
    expect(sarvamKeyterms([])).toEqual([]);
  });

  it("sends the separate words of the names when the full names do not fit in 50", () => {
    const names = Array.from({ length: 60 }, (_, k) => `Child${k} Surname${k % 5}`);
    const terms = sarvamKeyterms(names);
    expect(terms).toHaveLength(50);
    expect(terms.slice(0, 4)).toEqual(["Rahat", "Child0", "Surname0", "Child1"]);
    expect(new Set(terms.map((t) => t.toLowerCase())).size).toBe(50);
  });

  it("cuts a name too long for a term at a word", () => {
    const long = "Venkata Lakshmi Narasimha Subrahmanya Sai Satyanarayana Chowdary Garu";
    const [, term] = sarvamKeyterms([long]);
    expect(term.length).toBeLessThanOrEqual(64);
    expect(long.startsWith(term)).toBe(true);
    expect(long[term.length]).toBe(" ");
  });
});

describe("the school's own words Sarvam is told after the names (#1550's idea 1)", () => {
  const SCHOOL = ["Mathematics", "EVS", "Sanskrit", "UKG", "Unit Test 2", "UT-2"];

  it("is told the page's names first, then the school's own words while there is room in its 50", () => {
    expect(sarvamKeyterms(["Aarav Sharma", "Riya Kaur"], SCHOOL)).toEqual(["Rahat", "Aarav Sharma", "Riya Kaur", ...SCHOOL]);
  });

  it("gives a page with 50 names no school words, since the names come first", () => {
    const names = Array.from({ length: 49 }, (_, k) => `Child${k} Surname${k}`);
    const terms = sarvamKeyterms(names, SCHOOL);
    expect(terms).toHaveLength(50);
    expect(terms).not.toContain("Mathematics");
  });

  it("fills only the room the names leave, and never repeats a word a name already holds", () => {
    const names = Array.from({ length: 46 }, (_, k) => `Child${k} Surname${k}`);
    expect(sarvamKeyterms(names, ["Sanskrit", "child3 surname3", "EVS", "UKG", "Mathematics"]).slice(47)).toEqual(["Sanskrit", "EVS", "UKG"]);
  });

  it("tells a page with no names the school's words after 'Rahat'", () => {
    expect(sarvamKeyterms([], ["Sanskrit", "  PTM "])).toEqual(["Rahat", "Sanskrit", "PTM"]);
  });

  it("still sends nothing at all for the trial's way that is told nothing", () => {
    expect(sarvamKeyterms([], [])).toEqual([]);
  });
});

describe("the address Rahat opens", () => {
  it("asks Saaras v4 for Indian English at 16 kHz with the names", () => {
    const url = new URL(sarvamUrl({ model: "saaras:v4", language: "en-IN", keyterms: ["Rahat", "Aarav Sharma"] }));
    expect(url.origin + url.pathname).toBe("wss://api.sarvam.ai/speech-to-text-realtime/ws");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      model: "saaras:v4",
      language_code: "en-IN",
      mode: "transcribe",
      encoding: "linear16",
      sample_rate: "16000",
      keyterms: '["Rahat","Aarav Sharma"]',
    });
  });

  it("sends no names to a model that cannot take them", () => {
    const url = new URL(sarvamUrl({ model: "saaras:v3-realtime", language: "en-IN", keyterms: ["Rahat"] }));
    expect(url.searchParams.has("keyterms")).toBe(false);
  });
});

describe("Sarvam's messages", () => {
  it("reads partial and final words, the billed audio and errors", () => {
    expect(readSarvamEvent({ event: "transcript.partial", text: "Aarav" })).toEqual({ kind: "words", words: { final: false, text: "Aarav" } });
    expect(readSarvamEvent({ event: "transcript.final", text: "Aarav 42." })).toEqual({ kind: "words", words: { final: true, text: "Aarav 42." } });
    expect(readSarvamEvent({ event: "session.end", audio_duration_s: 6.4 })).toEqual({ kind: "end", billedSeconds: 6.4 });
    expect(readSarvamEvent({ event: "session.end" })).toEqual({ kind: "end", billedSeconds: null });
    expect(readSarvamEvent({ event: "error", code: "invalid_audio", is_fatal: true, message: "Bad audio" })).toEqual({ kind: "error", message: "Bad audio", fatal: true, code: "invalid_audio" });
    expect(readSarvamEvent({ event: "vad.speech_start" })).toEqual({ kind: "other", event: "vad.speech_start" });
    expect(readSarvamEvent("nonsense")).toEqual({ kind: "other", event: "" });
  });

  it("says what each close code means", () => {
    expect(sarvamCloseMessage(1003, "")).toMatch(/no credit left, or a wrong key/);
    expect(sarvamCloseMessage(4000, "keyterms")).toMatch(/refused a setting.*\(keyterms\)/);
    expect(sarvamCloseMessage(1006, "")).toBe("Sarvam closed the connection with code 1006.");
  });
});

/** A stand-in for Node's WebSocket that plays Sarvam's side. */
class FakeSocket extends EventTarget {
  static last: FakeSocket;
  readonly CONNECTING = 0;
  readonly OPEN = 1;
  readyState = 0;
  binaryType = "blob";
  sent: Record<string, unknown>[] = [];
  closedWith: number | null = null;
  constructor(
    readonly url: string,
    readonly options: { headers: Record<string, string> },
  ) {
    super();
    FakeSocket.last = this;
  }
  open() {
    this.readyState = 1;
    this.dispatchEvent(new Event("open"));
  }
  reply(message: object) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(message) }));
  }
  /** What Node's WebSocket does when the handshake fails: "error" alone, no "close", still connecting. */
  failHandshake() {
    this.dispatchEvent(new Event("error"));
  }
  hangUp(code: number, reason = "") {
    this.readyState = 3;
    this.dispatchEvent(Object.assign(new Event("close"), { code, reason }));
  }
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close(code: number) {
    this.closedWith = code;
    this.readyState = 3;
  }
}

function service(openTimeoutMs?: number) {
  return sarvamService({ apiKey: "test-key", model: "saaras:v4", openTimeoutMs, WebSocketImpl: FakeSocket as unknown as typeof WebSocket });
}

describe("a conversation with Sarvam", () => {
  it("sends the key as a header, the audio in 100 ms chunks, and returns the words and the billed seconds", async () => {
    const heard: HeardWords[] = [];
    const opening = service().listen({ names: ["Aarav Sharma"], language: "en-IN" }, (w) => heard.push(w), () => {});
    const socket = FakeSocket.last;
    expect(socket.options.headers).toEqual({ "api-subscription-key": "test-key" });
    expect(new URL(socket.url).searchParams.get("keyterms")).toBe('["Rahat","Aarav Sharma"]');
    socket.open();
    const listening = await opening;

    listening.send(new Uint8Array(8000));
    expect(socket.sent.map((m) => m.event)).toEqual(["audio_input", "audio_input", "audio_input"]);
    expect(socket.sent.map((m) => Buffer.from(String(m.audio), "base64").length)).toEqual([3200, 3200, 1600]);

    const finishing = listening.finish(5000);
    expect(socket.sent.at(-1)).toEqual({ event: "end" });
    socket.reply({ event: "transcript.partial", text: "Aarav" });
    socket.reply({ event: "transcript.final", text: "Aarav Sharma 42." });
    socket.reply({ event: "session.end", audio_duration_s: 0.25 });
    await expect(finishing).resolves.toEqual({ billedSeconds: 0.25 });
    expect(heard).toEqual([{ final: false, text: "Aarav" }, { final: true, text: "Aarav Sharma 42." }]);
    expect(socket.closedWith).toBe(1000);
  });

  it("fails to open with Sarvam's reason when it refuses a setting", async () => {
    const opening = service().listen({ names: ["Aarav Sharma"], language: "en-IN" }, () => {}, () => {});
    FakeSocket.last.hangUp(4000, "keyterms not supported");
    const error = await opening.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SpeechError);
    expect(error).toMatchObject({ fatal: true, code: 4000 });
    expect((error as Error).message).toMatch(/refused a setting/);
  });

  it("fails the wait for the last words when Sarvam reports a fatal error or hangs up", async () => {
    const errors: SpeechError[] = [];
    const opening = service().listen({ names: [], language: "en-IN" }, () => {}, (e) => errors.push(e));
    FakeSocket.last.open();
    const listening = await opening;
    const finishing = listening.finish(5000);
    FakeSocket.last.reply({ event: "error", code: "quota", is_fatal: true, message: "Out of credit" });
    await expect(finishing).rejects.toMatchObject({ message: "Sarvam: Out of credit", fatal: true, code: "quota" });
    expect(errors).toHaveLength(1);

    const second = service().listen({ names: [], language: "en-IN" }, () => {}, () => {});
    FakeSocket.last.open();
    const other = await second;
    const waiting = other.finish(5000);
    FakeSocket.last.hangUp(1003);
    await expect(waiting).rejects.toMatchObject({ code: 1003 });
  });

  it("fails to open, rather than waiting for ever, when the handshake fails with only an error", async () => {
    const opening = service().listen({ names: [], language: "en-IN" }, () => {}, () => {});
    FakeSocket.last.failHandshake();
    await expect(opening).rejects.toMatchObject({ code: "unreachable", fatal: true });
    expect(FakeSocket.last.closedWith).toBe(1000);
  });

  it("fails to open when Sarvam does not take the connection in time", async () => {
    const opening = service(20).listen({ names: [], language: "en-IN" }, () => {}, () => {});
    await expect(opening).rejects.toMatchObject({ code: "timeout", message: "Sarvam did not take the connection within 0 seconds." });
    expect(FakeSocket.last.closedWith).toBe(1000);
  });

  it("gives up waiting after the time allowed", async () => {
    const opening = service().listen({ names: [], language: "en-IN" }, () => {}, () => {});
    FakeSocket.last.open();
    const listening = await opening;
    await expect(listening.finish(20)).rejects.toThrow("Sarvam sent no last words within 0 seconds.");
    expect(FakeSocket.last.closedWith).toBe(1000);
  });
});

describe("Sarvam a piece at a time", () => {
  type Sent = { url: string; headers: Record<string, string>; form: FormData };
  /** A stand-in for fetch that records the request and answers as told. */
  function fakeFetch(answer: () => Response | Promise<Response>) {
    const sent: Sent[] = [];
    const impl = (async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({ url: String(url), headers: init?.headers as Record<string, string>, form: init?.body as FormData });
      return answer();
    }) as typeof fetch;
    return { impl, sent };
  }
  const second = new Uint8Array(32000);

  it("sends the key as a header, the piece as a WAV and the names as one JSON field, and returns the words", async () => {
    const { impl, sent } = fakeFetch(() => Response.json({ request_id: "r1", transcript: "Lalremruata 31.", language_code: "en-IN" }));
    const heard = await sarvamTranscriber({ apiKey: "test-key", model: "saaras:v4", fetchImpl: impl }).transcribe({ names: ["Lalremruata"], language: "en-IN" }, second);
    expect(heard).toEqual({ text: "Lalremruata 31.", billedSeconds: 1 });
    expect(sent[0].url).toBe(SARVAM_REST_URL);
    expect(sent[0].headers).toEqual({ "api-subscription-key": "test-key" });
    expect(sent[0].form.get("model")).toBe("saaras:v4");
    expect(sent[0].form.get("language_code")).toBe("en-IN");
    expect(JSON.parse(sent[0].form.get("keyterms") as string)).toEqual(["Rahat", "Lalremruata"]);
    const wav = decodeWav(new Uint8Array(await (sent[0].form.get("file") as Blob).arrayBuffer()));
    expect(wav).toMatchObject({ sampleRate: 16000, channels: 1, bitsPerSample: 16 });
    expect(wav.pcm.length).toBe(32000);
  });

  it("sends no names field when there are no names, or the model cannot take them", async () => {
    const { impl, sent } = fakeFetch(() => Response.json({ transcript: "" }));
    await sarvamTranscriber({ apiKey: "k", model: "saaras:v4", fetchImpl: impl }).transcribe({ names: [], language: "en-IN" }, second);
    await sarvamTranscriber({ apiKey: "k", model: "saaras:v3", fetchImpl: impl }).transcribe({ names: ["Aarav"], language: "en-IN" }, second);
    expect(sent.map((s) => s.form.has("keyterms"))).toEqual([false, false]);
  });

  it("says in plain words why Sarvam refused, with its status as the code", async () => {
    const { impl } = fakeFetch(() => Response.json({ error: { message: "Invalid API key", code: "invalid_api_key" } }, { status: 403 }));
    const asking = sarvamTranscriber({ apiKey: "k", model: "saaras:v4", fetchImpl: impl }).transcribe({ names: [], language: "en-IN" }, second);
    await expect(asking).rejects.toMatchObject({ code: 403, fatal: true, message: "Sarvam refused the key: a wrong key, or no credit left (Invalid API key)." });
    expect(sarvamHttpMessage(429, "")).toMatch(/too many requests/);
    expect(sarvamHttpMessage(503, "")).toMatch(/failed on its side/);
  });

  it("refuses a piece longer than Sarvam takes at once, without sending it", async () => {
    const { impl, sent } = fakeFetch(() => Response.json({ transcript: "x" }));
    const long = new Uint8Array(32000 * 26);
    await expect(sarvamTranscriber({ apiKey: "k", model: "saaras:v4", fetchImpl: impl }).transcribe({ names: [], language: "en-IN" }, long)).rejects.toBeInstanceOf(SpeechError);
    expect(sent).toEqual([]);
  });

  it("fails a piece whose answer cannot be read, rather than returning no words", async () => {
    const garbled = fakeFetch(() => new Response("<html>gateway</html>", { status: 200 }));
    const asking = sarvamTranscriber({ apiKey: "k", model: "saaras:v4", fetchImpl: garbled.impl }).transcribe({ names: [], language: "en-IN" }, second);
    await expect(asking).rejects.toMatchObject({ code: "unreadable", message: "Sarvam's answer could not be read." });
    const empty = fakeFetch(() => Response.json({ request_id: "r2" }));
    const asking2 = sarvamTranscriber({ apiKey: "k", model: "saaras:v4", fetchImpl: empty.impl }).transcribe({ names: [], language: "en-IN" }, second);
    await expect(asking2).rejects.toMatchObject({ code: "unreadable" });
  });

  it("gives up after the time allowed, and says so", async () => {
    const impl = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)))) as unknown as typeof fetch;
    const asking = sarvamTranscriber({ apiKey: "k", model: "saaras:v4", fetchImpl: impl }).transcribe({ names: [], language: "en-IN" }, second, 20);
    await expect(asking).rejects.toMatchObject({ code: "timeout", message: "Sarvam sent no words within 0 seconds." });
  });
});
