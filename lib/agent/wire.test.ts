import { describe, expect, it } from "vitest";
import { CANT_ANSWER } from "./bar-words";
import type { SocketEvent } from "./socket";
import { eventFrom, eventStream, readEvents, WIRE_TYPE } from "./wire";

const EVENTS: SocketEvent[] = [
  { type: "start", chatId: "chat-1", runId: "run-1" },
  { type: "text", text: "Aarav Mehta is absent " },
  { type: "text", text: "in 3-A today — ठीक है." },
  {
    type: "card",
    card: {
      id: "card-1",
      runId: "run-1",
      tool: "add_to_diary",
      title: "Add to your diary",
      proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" },
      final: null,
      edited: false,
      cannotUndo: false,
      state: "waiting",
      failed: null,
      expiresAt: "2026-11-11T04:30:00Z",
      change: null,
    },
  },
  { type: "link", link: { href: "/parent/notices/n-1", title: "Notice: Trip forms" } },
  { type: "end", outcome: "done", notice: null },
  { type: "choice", ask: "Which Section?", links: [{ href: "/dev-school/sections/s-4a/attendance", title: "4-A register" }] },
];

async function* from(events: SocketEvent[]) {
  for (const e of events) yield e;
}

async function all<T>(gen: AsyncGenerator<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of gen) out.push(x);
  return out;
}

/** A body that arrives in the pieces given, as a network may cut it. */
function body(pieces: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const p of pieces) controller.enqueue(typeof p === "string" ? encoder.encode(p) : p);
      controller.close();
    },
  });
}

describe("the Rahat bar's wire", () => {
  it("sends each socket event as one line of JSON, in order, and the browser reads them back", async () => {
    const stream = eventStream(from(EVENTS), () => {});
    const text = await new Response(stream).text();
    expect(text.split("\n")).toHaveLength(EVENTS.length + 1);
    expect(text.endsWith("\n")).toBe(true);
    expect(await all(readEvents(body([text])))).toEqual(EVENTS);
    expect(WIRE_TYPE).toBe("application/x-ndjson; charset=utf-8");
  });

  it("reads lines cut anywhere, a letter of Hindi split across two pieces included", async () => {
    const bytes = await new Response(eventStream(from(EVENTS), () => {})).arrayBuffer();
    const whole = new Uint8Array(bytes);
    // Cut every 7 bytes, which splits the multi-byte letters and the lines.
    const pieces: Uint8Array[] = [];
    for (let i = 0; i < whole.length; i += 7) pieces.push(whole.slice(i, i + 7));
    expect(await all(readEvents(body(pieces)))).toEqual(EVENTS);
  });

  it("reads a last line that has no line end, and skips what is not an event", async () => {
    const lines = ['{"type":"text","text":"Hello"}', "not json", '{"type":"secret","x":1}', "", '{"type":"end","outcome":"done","notice":null}'];
    expect(await all(readEvents(body([lines.join("\n")])))).toEqual([
      { type: "text", text: "Hello" },
      { type: "end", outcome: "done", notice: null },
    ]);
    expect(eventFrom("null")).toBeNull();
    expect(eventFrom("[]")).toBeNull();
  });

  it("ends with the line that says Rahat cannot answer when the socket breaks, and says what broke", async () => {
    const faults: unknown[] = [];
    async function* breaks(): AsyncGenerator<SocketEvent> {
      yield { type: "start", chatId: "chat-1", runId: "run-1" };
      throw new Error("records unreachable");
    }
    const text = await new Response(eventStream(breaks(), (e) => faults.push(e))).text();
    expect(await all(readEvents(body([text])))).toEqual([
      { type: "start", chatId: "chat-1", runId: "run-1" },
      { type: "end", outcome: "failed", notice: CANT_ANSWER },
    ]);
    expect(faults).toHaveLength(1);
  });

  it("closes the socket's generator when the person leaves, so its run is ended as cancelled", async () => {
    let ended = false;
    async function* answering(): AsyncGenerator<SocketEvent> {
      try {
        yield { type: "start", chatId: "chat-1", runId: "run-1" };
        yield { type: "text", text: "Aarav" };
        yield { type: "text", text: " is here." };
      } finally {
        ended = true;
      }
    }
    const reader = eventStream(answering(), () => {}).getReader();
    await reader.read();
    await reader.cancel();
    expect(ended).toBe(true);
  });
});
