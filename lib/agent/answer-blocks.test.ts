import { describe, expect, it } from "vitest";
import { answerBlocks, runsOf } from "./answer-blocks";

describe("Rahat's answer as the bar draws it", () => {
  it("keeps sentences together as one paragraph and starts a new one at a blank line", () => {
    expect(answerBlocks("Three children in 3-A were absent\nmore than twice in October.\n\nFrom 3-A's register.")).toEqual([
      { type: "p", runs: [{ text: "Three children in 3-A were absent more than twice in October.", bold: false }] },
      { type: "p", runs: [{ text: "From 3-A's register.", bold: false }] },
    ]);
  });

  it("draws a list where Rahat wrote one, bulleted or numbered", () => {
    expect(answerBlocks("Absent more than twice:\n- **Aarav Mehta**, 4 days\n- Riya Kapoor, 3 days\n\n1. Open the register\n2) Mark them")).toEqual([
      { type: "p", runs: [{ text: "Absent more than twice:", bold: false }] },
      {
        type: "ul",
        items: [
          [
            { text: "Aarav Mehta", bold: true },
            { text: ", 4 days", bold: false },
          ],
          [{ text: "Riya Kapoor, 3 days", bold: false }],
        ],
      },
      { type: "ol", items: [[{ text: "Open the register", bold: false }], [{ text: "Mark them", bold: false }]] },
    ]);
  });

  it("shows any other markup as the words it is, never as HTML or a link", () => {
    const blocks = answerBlocks("# Heading\n<b>hi</b> [link](https://x.test)");
    expect(blocks).toEqual([{ type: "p", runs: [{ text: "# Heading <b>hi</b> [link](https://x.test)", bold: false }] }]);
  });

  it("leaves an unclosed ** as written, as it is while the answer is still coming", () => {
    expect(runsOf("Aarav is **absent")).toEqual([{ text: "Aarav is **absent", bold: false }]);
    expect(answerBlocks("")).toEqual([]);
  });
});
