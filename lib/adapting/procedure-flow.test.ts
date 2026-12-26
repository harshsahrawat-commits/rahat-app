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

  it("draws a step written as If, a colon and what to do as a question, with what to do on Yes", () => {
    for (const [step, asks, does] of [
      ["If the bus is more than 15 minutes late: ring each parent.", "The bus is more than 15 minutes late?", "Ring each parent"],
      ["if the bus is late: then ring each parent", "The bus is late?", "Ring each parent"],
      ["If the bus comes after 8:30: note it in the late book", "The bus comes after 8:30?", "Note it in the late book"],
      ["If the cash is over Rs 1,50,000: take it to the bank", "The cash is over Rs 1,50,000?", "Take it to the bank"],
      ["If the parent does not answer: ring the father", "The parent does not answer?", "Ring the father"],
      ["If a parent asks to read the note: show it at the front desk", "A parent asks to read the note?", "Show it at the front desk"],
    ] as const) {
      expect(flowOf([step])).toEqual([{ n: 1, asks, does }]);
    }
  });

  // Each of these said one thing in words and another as a drawing, or could: it stays one box, as the school said it.
  const oneBox = (steps: readonly string[]) => {
    for (const step of steps) expect(flowOf([step])).toEqual([{ n: 1, asks: null, does: step }]);
  };

  it("keeps a step in one box when it also says what to do otherwise, so a family that has not paid is never drawn past Accounts", () => {
    oneBox([
      "If the fee is paid: give the receipt, otherwise send them to Accounts",
      "If the fee is paid: give the receipt, or else send them to Accounts",
      "If the fee is paid: give the receipt. If not, send them to Accounts",
      "If the fee is paid: give the receipt; no: send them to Accounts",
      "If the bus is late: ring each parent unless it is a holiday",
    ]);
  });

  it("keeps a step in one box when its question only points back to the step before it", () => {
    oneBox(["If not: send a message", "If not, send a message", "If so: send a message", "If yes: send a message", "If no: send a message", "If none: send a message"]);
  });

  it("keeps a step in one box when only a comma, or nothing, says where its question ends", () => {
    oneBox([
      "If the driver, marshal or a parent rings tell the front desk",
      "If the driver, the marshal or a parent rings, tell the front desk",
      "If the Class teacher, Mrs Sharma is away tell the office",
      "If the bus is late, broken or lost ring the office",
      "If the bus is late, or the driver has not rung tell the front desk",
      "If the bus is late, ring each parent",
      "If more than Rs 10,000 is short tell Mrs Rao",
      "If in doubt ask the principal",
      "Iffat ma'am signs the slip, then files it",
    ]);
  });

  it("keeps a step in one box when its colon comes before what somebody says or writes, not after a question", () => {
    oneBox([
      "If a parent rings say: the bus is 15 minutes late",
      "If a parent rings, say: the bus is 15 minutes late",
      "If a parent rings tell them: the bus is 15 minutes late",
      "If the bus is late write on the board: Bus 4 is late",
      "If the parent says: my child is sick",
      "If the answer is: no",
      "If the bus is late, and it is raining: open the hall",
    ]);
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
