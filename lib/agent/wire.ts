/**
 * The Rahat bar's wire: the socket's events (socket.ts) sent from the
 * route to the browser as lines of JSON, one event a line, as they happen,
 * so the first words show while Rahat is still writing (the gate: first
 * words within 2 seconds).
 *
 * The server side turns the socket's generator into a stream; when the
 * person closes the bar or leaves the page the stream is cancelled, which
 * closes the generator, and the socket ends the run as "cancelled" with its
 * cost (socket.ts, the finally block). A fault the socket did not catch ends
 * the stream with the line that says Rahat cannot answer, never with
 * nothing. The browser side reads the lines back into events.
 *
 * Pure, and with nothing that runs only on the server: the box imports the
 * reader.
 */

import { CANT_ANSWER } from "./bar-words";
import type { SocketEvent } from "./socket";

export const WIRE_TYPE = "application/x-ndjson; charset=utf-8";

/** The socket's events as a stream of lines; `onFault` hears what broke it. */
export function eventStream(events: AsyncGenerator<SocketEvent>, onFault: (error: unknown) => void): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const line = (event: SocketEvent) => encoder.encode(`${JSON.stringify(event)}\n`);
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await events.next();
        if (next.done) controller.close();
        else controller.enqueue(line(next.value));
      } catch (error) {
        onFault(error);
        controller.enqueue(line({ type: "end", outcome: "failed", notice: CANT_ANSWER }));
        controller.close();
      }
    },
    async cancel() {
      // The person left: closing the generator runs the socket's finally,
      // which records the run as cancelled.
      await events.return(undefined);
    },
  });
}

const TYPES = new Set(["refused", "go", "start", "roadblock", "text", "doing", "note", "card", "link", "end"]);

/** One line as an event, or null when it is not one (a cut line, a stray byte). */
export function eventFrom(line: string): SocketEvent | null {
  if (line.trim().length === 0) return null;
  try {
    const value: unknown = JSON.parse(line);
    if (typeof value === "object" && value !== null && TYPES.has((value as { type?: unknown }).type as string)) return value as SocketEvent;
  } catch {
    // Not a whole line of JSON.
  }
  return null;
}

/** The events in a response's body, in order, as they arrive. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<SocketEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let held = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      held += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = held.split("\n");
      held = done ? "" : (lines.pop() ?? "");
      for (const l of lines) {
        const event = eventFrom(l);
        if (event) yield event;
      }
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}
