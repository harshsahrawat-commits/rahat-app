import { describe, expect, it } from "vitest";
import { z } from "zod";
import { OPENING_HOLD, runLoop, type LoopEvent, type LoopInput, type LoopStep } from "./loop";
import { standInModel, type StandInTurn } from "./stand-in";
import type { AnyRahatTool } from "./tools";

const absences: AnyRahatTool = {
  name: "read_absences",
  does: "read",
  description: "The children of a Section absent on a day.",
  input: z.object({ section: z.string(), day: z.string() }),
  run: async ({ section }: { section: string }) => ({ output: { section, absent: ["Aarav Sharma"] }, line: "1 child absent" }),
};

const broken: AnyRahatTool = {
  name: "read_broken",
  does: "read",
  description: "Always fails.",
  input: z.object({}),
  run: async () => {
    throw new Error("database down, with a private detail");
  },
};

async function play(turns: StandInTurn[], over: Partial<LoopInput> = {}) {
  const recorded: LoopStep[] = [];
  const events: LoopEvent[] = [];
  for await (const e of runLoop({
    model: standInModel(turns),
    instructions: [{ role: "system", content: "Rules." }],
    messages: [{ role: "user", content: "Who is absent in 4-A today?" }],
    tools: [absences, broken],
    onStep: async (s) => {
      recorded.push(s);
    },
    maxRetries: 0,
    ...over,
  })) {
    events.push(e);
  }
  const end = events.at(-1);
  if (end?.type !== "end") throw new Error("no end");
  const text = events.flatMap((e) => (e.type === "text" ? [e.text] : [])).join("");
  return { end, text, recorded, events };
}

describe("Rahat's loop", () => {
  it("streams the words and ends done, with the usage of every model call", async () => {
    const { end, text } = await play([{ text: "Nobody is absent in 4-A today.", usage: { input: 500, output: 20, cacheRead: 4000, cacheWrite: 0 } }]);
    expect(text).toBe("Nobody is absent in 4-A today.");
    expect(end).toMatchObject({ outcome: "done", reason: null, text, modelSteps: 1, steps: [] });
    expect(end.usage).toEqual({ input: 500, output: 20, cacheRead: 4000, cacheWrite: 0 });
  });

  it("hands a tool call to Rahat, records the step before the model reads it, and answers", async () => {
    const { end, text, recorded } = await play([
      { calls: [{ name: "read_absences", input: { section: "4-A", day: "2026-11-04" } }] },
      { text: "Aarav Sharma is absent today." },
    ]);
    expect(text).toBe("Aarav Sharma is absent today.");
    expect(recorded).toEqual([
      {
        n: 1,
        callId: "call-0-0",
        tool: "read_absences",
        does: "read",
        input: { section: "4-A", day: "2026-11-04" },
        output: { section: "4-A", absent: ["Aarav Sharma"] },
        line: "1 child absent",
        ok: true,
      },
    ]);
    expect(end).toMatchObject({ outcome: "done", modelSteps: 2 });
    expect(end.usage.input).toBe(2000);
  });

  it("hands each tool what the person has said in the chat, and nothing when it was not given", async () => {
    const turns: unknown[] = [];
    const listening: AnyRahatTool = {
      name: "read_listening",
      does: "read",
      description: "Hears the chat.",
      input: z.object({}),
      run: async (_input: unknown, _signal: unknown, turn: unknown) => {
        turns.push(turn);
        return { output: {}, line: "Heard" };
      },
    };
    const call: StandInTurn[] = [{ calls: [{ name: "read_listening", input: {} }] }, { text: "Done." }];
    await play(call, { tools: [listening], heard: "Mark Riya absent" });
    await play(call, { tools: [listening] });
    expect(turns).toEqual([{ heard: "Mark Riya absent" }, undefined]);
  });

  it("keeps the words written between two reads and after them as two paragraphs", async () => {
    const { end, text } = await play([
      { calls: [{ name: "read_absences", input: { section: "4-A", day: "2026-11-04" } }] },
      { calls: [{ name: "read_absences", input: { section: "4-B", day: "2026-11-04" } }], text: "Aarav Sharma is absent in 4-A today." },
      { text: "Nobody is absent in 4-B." },
    ]);
    expect(text).toBe("Aarav Sharma is absent in 4-A today.\n\nNobody is absent in 4-B.");
    expect(end.text).toBe(text);
  });

  it("drops the words written before the first tool call, since nothing had been read (#664)", async () => {
    const { end, text, events } = await play([
      { calls: [{ name: "read_absences", input: { section: "4-A", day: "2026-11-12" } }], text: "Thursday is 12 November 2026. I'll propose cancelling that day." },
      { text: "Aarav Sharma is absent on Thursday, 12 November 2026." },
    ]);
    expect(text).toBe("Aarav Sharma is absent on Thursday, 12 November 2026.");
    expect(end.text).toBe(text);
    // Rahat's line for the read still comes first.
    expect(events[0]).toEqual({ type: "call", tool: "read_absences", input: { section: "4-A", day: "2026-11-12" } });
  });

  it("lets an answer that needs no tool through whole, and opening words past the hold through as they come", async () => {
    const short = await play([{ text: "Which Section do you mean?" }]);
    expect(short.events.filter((e) => e.type === "text")).toEqual([{ type: "text", text: "Which Section do you mean?" }]);
    const long = "I can draft it, but I need a few details first, because I don't want to invent any. ".repeat(4).trim();
    expect(long.length).toBeGreaterThan(OPENING_HOLD);
    const { end, text, events } = await play([{ text: long }]);
    expect(text).toBe(long);
    expect(end.text).toBe(long);
    // Once past the hold the words stream again, in more than one piece.
    expect(events.filter((e) => e.type === "text").length).toBeGreaterThan(1);
    // Past the hold, the words were an answer even if a read follows.
    const leaked = await play([{ calls: [{ name: "read_absences", input: { section: "4-A", day: "2026-11-04" } }], text: long }, { text: "Aarav Sharma is absent today." }]);
    expect(leaked.text).toBe(`${long}\n\nAarav Sharma is absent today.`);
  });

  it("shows nothing of an answer that breaks off before any tool call", async () => {
    const { end, text } = await play([{ breaksOff: "Aarav Sharma is abs" }]);
    expect(text).toBe("");
    expect(end.outcome).not.toBe("done");
  });

  it("says which tool is called, with its input, before its step is recorded, and hands on Claude's notes whole", async () => {
    const order: string[] = [];
    const { events, text } = await play(
      [
        { calls: [{ name: "read_absences", input: { section: "4-A", day: "2026-11-04" } }], note: "I'll check 4-A's register for today." },
        { calls: [{ name: "read_absences", input: { section: "4-B", day: "2026-11-04" } }] },
        { text: "Aarav Sharma is absent today." },
      ],
      {
        onStep: async (s) => {
          order.push(`step ${s.input.section}`);
        },
      },
    );
    const seen = events.filter((e) => e.type === "call" || e.type === "note");
    expect(seen).toEqual([
      { type: "note", text: "I'll check 4-A's register for today." },
      { type: "call", tool: "read_absences", input: { section: "4-A", day: "2026-11-04" } },
      { type: "call", tool: "read_absences", input: { section: "4-B", day: "2026-11-04" } },
    ]);
    // A note is never part of the answer's words.
    expect(text).toBe("Aarav Sharma is absent today.");
    expect(order).toEqual(["step 4-A", "step 4-B"]);
  });

  it("hands on no note for thinking that came back empty, or for the interrupted-work sentence", async () => {
    const { events } = await play([
      { calls: [{ name: "read_absences", input: { section: "4-A", day: "2026-11-04" } }], note: "This part of the response was interrupted before it finished." },
      { text: "Done." },
    ]);
    expect(events.filter((e) => e.type === "note")).toEqual([]);
  });

  it("says nothing of a call to a tool it was not given", async () => {
    const { events } = await play([{ calls: [{ name: "read_nothing", input: {} }] }, { text: "Done." }]);
    expect(events.filter((e) => e.type === "call")).toEqual([]);
  });

  it("tells the model a step failed without its error's words, and goes on", async () => {
    const { end, recorded } = await play([{ calls: [{ name: "read_broken", input: {} }] }, { text: "I could not read that." }]);
    expect(recorded[0]).toMatchObject({ tool: "read_broken", ok: false, line: "This step could not be done." });
    expect(JSON.stringify(recorded[0].output)).not.toContain("private detail");
    expect(end.outcome).toBe("done");
  });

  it("stops a model that keeps calling tools at the step stop, and runs nothing past it", async () => {
    const { end, recorded } = await play([{ calls: [{ name: "read_absences", input: { section: "4-A", day: "2026-11-04" } }] }], {
      stepStop: 3,
    });
    expect(recorded.map((s) => s.n)).toEqual([1, 2, 3]);
    expect(end).toMatchObject({ outcome: "stopped", reason: "step_stop" });
    expect(end.steps).toHaveLength(3);
  });

  it("counts parallel calls one by one, and does not run those past the stop", async () => {
    const call = { name: "read_absences", input: { section: "4-A", day: "2026-11-04" } };
    const { end, recorded } = await play([{ calls: [call, call, call] }], { stepStop: 2 });
    expect(recorded).toHaveLength(2);
    expect(end.outcome).toBe("stopped");
  });

  it("says the model is unavailable when its service does not answer", async () => {
    const { end, text } = await play([{ down: true }]);
    expect(text).toBe("");
    expect(end).toMatchObject({ outcome: "unavailable", reason: "model_unavailable" });
  });

  it("ends failed when a step cannot be put on record, and goes no further", async () => {
    const { end } = await play(
      [{ calls: [{ name: "read_absences", input: { section: "4-A", day: "2026-11-04" } }] }, { text: "Should never be said." }],
      {
        onStep: async () => {
          throw new Error("records down");
        },
      },
    );
    expect(end).toMatchObject({ outcome: "failed", reason: "step_not_recorded" });
    expect(end.text).not.toContain("Should never be said.");
  });

  it("ends cancelled when the person stops it", async () => {
    const stop = new AbortController();
    stop.abort();
    const { end } = await play([{ text: "Too late." }], { abortSignal: stop.signal });
    expect(end.outcome).toBe("cancelled");
  });
});
