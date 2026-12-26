// Issue's rules shared by the browser and the server (issue.ts): which kinds
// name a child, and the page Issue prints, with the number and date filled
// in and the school's letterhead first when the document places none.

import { describe, expect, it } from "vitest";
import { BLANK_LINE, CELL_LINE, FILL_WORDS } from "./fill";
import { childRule, hasLetterhead, issuedBody, ISSUE_KINDS } from "./issue";

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const ISSUE = { number: "GVPS/LT/2026-27/0003", date: "3 November 2026" };

describe("which kinds name a child", () => {
  it("a certificate always, a circular never, the rest when the issuer chooses one", () => {
    expect(ISSUE_KINDS).toEqual(["certificate", "letter", "circular", "form", "other"]);
    expect(childRule("certificate")).toBe("required");
    expect(childRule("circular")).toBe("none");
    expect(childRule("letter")).toBe("optional");
    expect(childRule("form")).toBe("optional");
    expect(childRule("other")).toBe("optional");
  });
});

describe("the page Issue prints", () => {
  it("puts the school's letterhead first when the document has none", () => {
    const body = { type: "doc", content: [para("Dear parents,")] };
    expect(hasLetterhead(body)).toBe(false);
    const printed = issuedBody(body, ISSUE);
    expect(printed.content).toEqual([{ type: "letterhead" }, para("Dear parents,")]);
    expect(hasLetterhead(printed)).toBe(true);
    // The document itself is left as it was.
    expect(body.content).toHaveLength(1);
  });

  it("leaves a letterhead where the document placed it, and adds no second one", () => {
    const body = { type: "doc", content: [para("Above it"), { type: "letterhead" }, para("Below it")] };
    expect(issuedBody(body, ISSUE).content).toEqual(body.content);
    const nested = { type: "doc", content: [{ type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [{ type: "letterhead" }] }] }] }] };
    expect(hasLetterhead(nested)).toBe(true);
    expect(issuedBody(nested, ISSUE).content).toHaveLength(1);
  });

  it("fills the number and date where the document has places for them", () => {
    const body = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Ref. " },
            { type: "field", attrs: { key: "card.number", label: "Number, given when issued" } },
            { type: "text", text: ", " },
            { type: "field", attrs: { key: "card.date", label: "Date of issue, given when issued" } },
          ],
        },
      ],
    };
    const printed = issuedBody(body, ISSUE);
    expect(printed.content[1]).toEqual({
      type: "paragraph",
      content: [
        { type: "text", text: "Ref. " },
        { type: "text", text: ISSUE.number },
        { type: "text", text: ", " },
        { type: "text", text: ISSUE.date },
      ],
    });
  });

  // The draft's own words for the office about a child from the school's old list (#1873; the coordinator's option A,
  // 26 December 2026): the certificate it issues carries no such line, and a Class still empty is a line to write on.
  it("leaves off the old-list note beside the date of admission, and prints a line to write on where the Class joined is still empty", () => {
    const italic = (text: string, more: unknown[] = []) => ({ type: "text", text, marks: [...more, { type: "italic" }] });
    const body = {
      type: "doc",
      content: [
        { type: "letterhead" },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Date of admission: " },
            { type: "text", text: "4 April 2019", marks: [{ type: "bold" }] },
            italic(` ${FILL_WORDS.fromOldList}`, [{ type: "bold" }]),
            { type: "text", text: ", Class " },
            italic(FILL_WORDS.beforeRahat),
            { type: "text", text: "." },
          ],
        },
        // An italic date the editor joined with the note into one run of text.
        { type: "paragraph", content: [italic(`From 4 April 2019 ${FILL_WORDS.fromOldList} to 31 March 2027`)] },
      ],
    };
    const printed = issuedBody(body, ISSUE);
    expect(printed.content[1]).toEqual({
      type: "paragraph",
      content: [
        { type: "text", text: "Date of admission: " },
        { type: "text", text: "4 April 2019", marks: [{ type: "bold" }] },
        { type: "text", text: ", Class " },
        { type: "text", text: BLANK_LINE },
        { type: "text", text: "." },
      ],
    });
    expect(printed.content[2]).toEqual({ type: "paragraph", content: [italic("From 4 April 2019 to 31 March 2027")] });
    // The draft itself is left as it was.
    expect(JSON.stringify(body)).toContain(FILL_WORDS.fromOldList);
  });

  it("prints the shorter line where the Class joined sits in a table's cell, as CBSE's transfer certificate sets it beside the day", () => {
    const cell = (content: unknown[]) => ({ type: "tableCell", content: [{ type: "paragraph", content }] });
    const row = {
      type: "tableRow",
      content: [
        cell([{ type: "text", text: "Date of first admission in the school with Class" }]),
        cell([
          { type: "text", text: "4 April 2019" },
          { type: "text", text: ` ${FILL_WORDS.fromOldList}`, marks: [{ type: "italic" }] },
          { type: "text", text: ", " },
          { type: "text", text: FILL_WORDS.beforeRahat, marks: [{ type: "italic" }] },
        ]),
      ],
    };
    const body = { type: "doc", content: [{ type: "letterhead" }, { type: "table", content: [row] }] };
    const printed = issuedBody(body, ISSUE) as { content: { content: { content: { content: { content: unknown[] }[] }[] }[] }[] };
    expect(printed.content[1].content[0].content[1].content[0].content).toEqual([
      { type: "text", text: "4 April 2019" },
      { type: "text", text: ", " },
      { type: "text", text: CELL_LINE },
    ]);
  });

  it("prints the shorter line too where the Class joined sits in a table's heading cell", () => {
    const heading = (content: unknown[]) => ({ type: "tableHeader", content: [{ type: "paragraph", content }] });
    const row = {
      type: "tableRow",
      content: [
        heading([{ type: "text", text: "Class at admission" }]),
        heading([{ type: "text", text: FILL_WORDS.beforeRahat, marks: [{ type: "italic" }] }]),
      ],
    };
    const body = { type: "doc", content: [{ type: "letterhead" }, { type: "table", content: [row] }] };
    const printed = issuedBody(body, ISSUE) as { content: { content: { content: { content: { content: unknown[] }[] }[] }[] }[] };
    expect(printed.content[1].content[0].content[1].content[0].content).toEqual([{ type: "text", text: CELL_LINE }]);
  });

  it("keeps the same words where the school typed them in plain text, as its own", () => {
    const body = { type: "doc", content: [{ type: "letterhead" }, para(`Note: ${FILL_WORDS.fromOldList}`)] };
    expect(issuedBody(body, ISSUE).content).toEqual(body.content);
  });

  it("copes with what is not a page", () => {
    expect(hasLetterhead(null)).toBe(false);
    expect(hasLetterhead("doc")).toBe(false);
  });
});
