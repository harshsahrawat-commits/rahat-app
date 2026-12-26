import { describe, expect, it } from "vitest";
import { Node as PmNode } from "@tiptap/pm/model";
import { FILL_WORDS } from "../fill";
import { noRecordDecorations } from "./no-record";
import { documentSchema } from "./schema";

/**
 * A filled card's "No record yet" and "Given when issued", grey on the page:
 * only those words, only as the filled card prints them (in italics), so the
 * same words a school typed into its own card keep their colour.
 */

const italic = (text: string) => ({ type: "text", text, marks: [{ type: "italic" }] });
const plain = (text: string) => ({ type: "text", text });

describe("noRecordDecorations", () => {
  it("greys the filled card's own words, and nothing else", () => {
    const doc = PmNode.fromJSON(documentSchema(), {
      type: "doc",
      content: [
        { type: "paragraph", content: [plain("House: "), italic(FILL_WORDS.none)] },
        { type: "paragraph", content: [plain("Date of issue: "), italic(FILL_WORDS.onIssue)] },
        { type: "paragraph", content: [plain(FILL_WORDS.none), plain(" "), italic("Aarav asks good questions.")] },
      ],
    });
    const greyed = noRecordDecorations(doc)
      .find()
      .map((d) => doc.textBetween(d.from, d.to));
    expect(greyed).toEqual([FILL_WORDS.none, FILL_WORDS.onIssue]);
  });

  it("finds them inside italic words they joined, and keeps any bold the chip had", () => {
    const doc = PmNode.fromJSON(documentSchema(), {
      type: "doc",
      content: [
        // An italic label and the italic filled words become one run of text.
        { type: "paragraph", content: [italic(`Parent's feedback: ${FILL_WORDS.none}`)] },
        { type: "paragraph", content: [{ type: "text", text: FILL_WORDS.onIssue, marks: [{ type: "bold" }, { type: "italic" }] }] },
      ],
    });
    const greyed = noRecordDecorations(doc)
      .find()
      .map((d) => doc.textBetween(d.from, d.to));
    expect(greyed).toEqual([FILL_WORDS.none, FILL_WORDS.onIssue]);
  });

  it("greys the words a draft says for whoever prepares it about a child from the school's old list (#1873)", () => {
    const doc = PmNode.fromJSON(documentSchema(), {
      type: "doc",
      content: [{ type: "paragraph", content: [plain("4 April 2019"), italic(` ${FILL_WORDS.fromOldList}`), plain(", Class "), italic(FILL_WORDS.beforeRahat)] }],
    });
    const greyed = noRecordDecorations(doc)
      .find()
      .map((d) => doc.textBetween(d.from, d.to));
    expect(greyed).toEqual([FILL_WORDS.fromOldList, FILL_WORDS.beforeRahat]);
  });
});
