/**
 * A procedure drawn as a flow diagram (procedure-flow.ts): one box a step, a
 * step that starts with "If" as a question with a Yes and a No, and the words
 * short enough for a box while the steps beside it are said in full.
 */

import { describe, expect, it } from "vitest";
import { FLOW_WORDS_MAX, flowOf } from "./procedure-flow";

describe("drawing a procedure's steps", () => {
  it("gives Late bus one box for each step, numbered as the steps beside it are", () => {
    expect(flowOf(["Ring the driver.", "Tell the front desk how late the bus is", "Send the parents a notice"])).toEqual([
      { n: 1, asks: null, does: "Ring the driver" },
      { n: 2, asks: null, does: "Tell the front desk how late the bus is" },
      { n: 3, asks: null, does: "Send the parents a notice" },
    ]);
  });

  it("draws a step that starts with If as a question, with what to do on Yes", () => {
    expect(flowOf(["If the bus is more than 15 minutes late: ring each parent."])).toEqual([{ n: 1, asks: "The bus is more than 15 minutes late?", does: "Ring each parent" }]);
    expect(flowOf(["if the bus is late, then ring each parent"])).toEqual([{ n: 1, asks: "The bus is late?", does: "Ring each parent" }]);
  });

  it("asks only what the step asks: a time is not where the question ends, and a step whose question is not clear stays one box", () => {
    expect(flowOf(["If the bus comes after 8:30: note it in the late book"])[0]).toMatchObject({ asks: "The bus comes after 8:30?", does: "Note it in the late book" });
    for (const step of ["If the driver, the marshal or a parent rings, tell the front desk", "If in doubt ask the principal", "Iffat ma'am signs the slip, then files it"]) {
      expect(flowOf([step])).toEqual([{ n: 1, asks: null, does: step }]);
    }
  });

  it("reads the comma of an amount as part of the number, never as where the question ends", () => {
    expect(flowOf(["If more than Rs 10,000 is short, tell Mrs Rao"])).toEqual([{ n: 1, asks: "More than Rs 10,000 is short?", does: "Tell Mrs Rao" }]);
    expect(flowOf(["If the cash is over Rs 1,50,000: take it to the bank"])).toEqual([{ n: 1, asks: "The cash is over Rs 1,50,000?", does: "Take it to the bank" }]);
    expect(flowOf(["If more than Rs 10,000 is short tell Mrs Rao"])).toEqual([{ n: 1, asks: null, does: "If more than Rs 10,000 is short tell Mrs Rao" }]);
  });

  it("keeps a step in one box when a comma leaves its question in doubt, so the question is never drawn wrong", () => {
    for (const step of ["If a parent rings, say: the bus is 15 minutes late", "If the bus is late, or the driver has not rung tell the front desk", "If the bus is late, and it is raining: open the hall"]) {
      expect(flowOf([step])).toEqual([{ n: 1, asks: null, does: step }]);
    }
  });

  it("cuts a long step at a word for its box and says so with three dots", () => {
    const long = "Write the child's name, the Section, the time they came in and who brought them in the late book at the front desk";
    const { does } = flowOf([long])[0]!;
    expect(does.length).toBeLessThanOrEqual(FLOW_WORDS_MAX);
    expect(does.endsWith("…")).toBe(true);
    expect(long.startsWith(does.slice(0, -1))).toBe(true);
    expect(long[does.length - 1]).toBe(" ");
    expect(flowOf(["W".repeat(300)])[0]!.does).toBe(`${"W".repeat(FLOW_WORDS_MAX - 1)}…`);
  });

  it("draws nothing for a procedure with no steps", () => {
    expect(flowOf([])).toEqual([]);
  });
});
