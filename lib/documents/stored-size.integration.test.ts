/**
 * The size of a document as Make document works it out in the browser
 * (storedBytes, lib/documents/rules.ts) beside the size the database's own
 * 2 MB rule counts: were they to differ, a long PDF would pass here and be
 * refused as it is saved. It only asks the database to measure, and writes
 * nothing.
 *
 * Self-skips when RLS_TEST_DATABASE_URL is unset, so `npm test` stays green
 * with no database; `npm run test:rls` and the CI job set it.
 */

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkDocumentBody } from "@/lib/documents/editor/schema";
import { storedBytes } from "./rules";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;

dbDescribe("a document's size in the browser and in the database", () => {
  let db: pg.Client;
  beforeAll(async () => {
    db = new pg.Client({ connectionString: BASE });
    await db.connect();
  });
  afterAll(() => db?.end());

  it("is the same for headings, tables, lists, a picture, Hindi, emoji, quotes and empty paragraphs", async () => {
    const words = (text: string, marks?: { type: string }[]) => ({ type: "text", text, ...(marks ? { marks } : {}) });
    const cell = (text: string) => ({ type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: [120] }, content: [{ type: "paragraph", content: [words(text)] }] });
    const checked = checkDocumentBody({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1, textAlign: "center" }, content: [words("Annual Sports Day: \"16 January\", 2027")] },
        { type: "paragraph", content: [words("\u092A\u094D\u0930\u093F\u092F \u0905\u092D\u093F\u092D\u093E\u0935\u0915, a \\ and a \u26BD\uFE0F"), words("bold", [{ type: "bold" }, { type: "italic" }])] },
        { type: "paragraph" },
        { type: "orderedList", attrs: { start: 3 }, content: [{ type: "listItem", content: [{ type: "paragraph", content: [words("one, two: three")] }] }] },
        { type: "table", content: [{ type: "tableRow", content: [cell("Time"), cell("Event")] }] },
        { type: "image", attrs: { src: "data:image/png;base64,iVBORw0KGgo=", alt: "Page 2 of the PDF", width: 636 } },
      ],
    });
    if (!checked.ok) throw new Error(checked.problem);
    const { rows } = await db.query("select octet_length($1::jsonb::text) as bytes", [JSON.stringify(checked.body)]);
    expect(storedBytes(checked.body)).toBe(rows[0].bytes);
  });
});
