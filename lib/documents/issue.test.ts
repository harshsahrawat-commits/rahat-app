// Issue's rules shared by the browser and the server (issue.ts): which kinds
// name a child, and the page Issue prints, with the number and date filled
// in and the school's letterhead first when the document places none.

import { describe, expect, it } from "vitest";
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

  it("copes with what is not a page", () => {
    expect(hasLetterhead(null)).toBe(false);
    expect(hasLetterhead("doc")).toBe(false);
  });
});
