/**
 * The handover package's PDF page (L16d; check 9 of the plan Harsh approved
 * on 3 December 2026): it prints the parts it is given and nothing else, so
 * Mr Verma's PDF holds his two parts and the admin's all six.
 */

import { describe, expect, it } from "vitest";
import { handoverHtml, handoverTitle, type PrintedHandover } from "./handover-print";

const part = (title: string) => ({
  title,
  takers: ["Taken by Rohit Verma from Friday, 1 January 2027"],
  note: "Unit Test 2 answer sheets are in the staff room cupboard",
  contents: [
    {
      key: "books",
      heading: "Book list",
      lines: [{ text: "Class 6's book list, 1 page, from Wednesday, 1 April 2026" }, { text: "Page 1", href: "https://storage.example/x?token=1" }],
      empty: "No book list uploaded for this Class.",
    },
    { key: "open", heading: "Open notices and messages", lines: [], empty: "Nothing open." },
  ],
});

const VERMA: PrintedHandover = {
  school: "Delhi Public School",
  leaverName: "Sunita Gupta",
  intro: "What Sunita Gupta handed over to you, with the note Sunita Gupta left for each part.",
  parts: [part("Hindi, 6-A"), part("Hindi, 6-C")],
  files: [],
  filesLine: null,
  madeOn: "Friday, 1 January 2027",
};

describe("Mr Verma's handover PDF", () => {
  it("is named after Mrs Gupta's handover", () => {
    expect(handoverTitle(VERMA)).toBe("Sunita Gupta's handover");
  });

  it("holds his two parts with her note and what each holds, and no other part", () => {
    const html = handoverHtml(VERMA, "");
    expect(html.match(/<h2>/g)?.length).toBe(3); // two parts and the working files
    expect(html).toContain("<h2>Hindi, 6-A</h2>");
    expect(html).toContain("<h2>Hindi, 6-C</h2>");
    expect(html).not.toContain("6-B");
    expect(html).toContain("Unit Test 2 answer sheets are in the staff room cupboard");
    expect(html).toContain("Nothing open.");
  });

  it("leaves out a book list page's link, which stops working after ten minutes", () => {
    const html = handoverHtml(VERMA, "");
    expect(html).toContain("Class 6&#39;s book list, 1 page");
    expect(html).not.toContain("storage.example");
  });

  it("escapes what people typed", () => {
    const html = handoverHtml({ ...VERMA, parts: [{ ...part("Hindi, 6-A"), note: "<b>Cupboard</b> & key" }] }, "");
    expect(html).toContain("&lt;b&gt;Cupboard&lt;/b&gt; &amp; key");
  });

  it("prints the admin's files and, under them, whom the rest of Mrs Gupta's files are with, as the page shows them", () => {
    const html = handoverHtml({ ...VERMA, files: ["6-A seating plan"], filesLine: "2 working files passed to Mr Verma. Only they open them." }, "");
    expect(html).toContain("<li>6-A seating plan</li>");
    expect(html).toContain("2 working files passed to Mr Verma. Only they open them.");
  });

  it("has no working files section for Mrs Gupta herself", () => {
    expect(handoverHtml({ ...VERMA, files: null }, "")).not.toContain("Working files");
  });
});
