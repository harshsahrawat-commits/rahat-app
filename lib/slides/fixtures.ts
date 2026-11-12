/**
 * The fidelity fixture's PTM deck (docs/documents-plan.md, section 3: the
 * slides' row of the gate): what Mrs Sharma, Class teacher of 4-A, shows
 * parents at Saturday's meeting, made of everything a deck holds in version
 * 1: a title slide, points and sub-points, numbered steps, two columns, a
 * table of Unit Test 2 marks, a chart of the month's attendance copied
 * from a sheet, a section heading, Hindi words, bold, italic and underlined
 * words, speaker notes, a hidden slide, and places for a picture and a chart
 * still waiting to be filled. The downloads' tests read it
 * (pptx.test.ts, print.test.ts), and the gate's check opens its files in
 * PowerPoint, Google Slides and LibreOffice. All the people in it are made up.
 */

import type { Box, Deck, Slide, TextBox } from "./model";
import { textFromLines } from "./text";

const text = (id: string, role: TextBox["role"], size: number, place: [number, number, number, number], body: Record<string, unknown>): Box => ({
  id,
  kind: "text",
  role,
  size,
  x: place[0],
  y: place[1],
  w: place[2],
  h: place[3],
  text: body,
});

/** Words with a run in bold, one in italic and one underlined, as a teacher marks the important ones. */
const marked = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Reports are given " },
        { type: "text", text: "only to a parent", marks: [{ type: "bold" }] },
        { type: "text", text: ", " },
        { type: "text", text: "never sent home", marks: [{ type: "italic" }] },
        { type: "text", text: " with the child." },
      ],
    },
    {
      type: "paragraph",
      attrs: { textAlign: "right" },
      content: [
        { type: "text", text: "Sign the " },
        { type: "text", text: "register", marks: [{ type: "underline" }] },
        { type: "text", text: " at the door." },
        { type: "hardBreak" },
        { type: "text", text: "Thank you." },
      ],
    },
  ],
};

const slides: Slide[] = [
  {
    id: "cover",
    layout: "title",
    boxes: [
      text("t", "title", 48, [8, 34, 84, 20], textFromLines(["Parent-teacher meeting: Class 4-A"], { align: "center" })),
      text("s", "subtitle", 24, [8, 56, 84, 12], textFromLines(["Saturday 14 November 2026, Mrs Sharma"], { align: "center" })),
    ],
    notes: "Welcome the parents.\nIntroduce Mr Iyer, who teaches 4-A Maths.",
  },
  {
    id: "term",
    layout: "title-points",
    boxes: [
      text("t", "title", 36, [5, 5, 90, 14], textFromLines(["This term in 4-A"])),
      text(
        "b",
        "body",
        24,
        [5, 22, 90, 67],
        textFromLines(["Unit Test 2 results are in", "  Class average 78 out of 100", "  Every child passed Maths", "Attendance this month: 94 out of 100", "Annual Day on 12 December"], {
          points: "bullet",
        }),
      ),
    ],
    notes: "Mention the three children who improved most, without names.",
  },
  {
    id: "steps",
    layout: "title-points",
    boxes: [
      text("t", "title", 36, [5, 5, 90, 14], textFromLines(["Today, step by step"])),
      text("b", "body", 24, [5, 22, 90, 67], textFromLines(["Collect the report card", "Meet each subject teacher", "Sign the register", "Ask the office about the bus"], { points: "number" })),
    ],
  },
  {
    id: "columns",
    layout: "two-columns",
    boxes: [
      text("t", "title", 36, [5, 5, 90, 14], textFromLines(["Going well, and to work on"])),
      text("l", "body", 24, [5, 22, 43.5, 67], textFromLines(["Reading aloud", "Neat notebooks", "Coming on time"], { points: "bullet" })),
      text("r", "body", 24, [51.5, 22, 43.5, 67], textFromLines(["Times tables to 12", "Hindi spellings: पुस्तक, विद्यालय", "Homework on Mondays"], { points: "bullet" })),
    ],
  },
  {
    id: "marks",
    layout: "table",
    boxes: [
      text("t", "title", 36, [5, 5, 90, 14], textFromLines(["Unit Test 2, out of 25"])),
      {
        id: "tbl",
        kind: "table",
        x: 5,
        y: 22,
        w: 90,
        h: 67,
        header: true,
        size: 18,
        cells: [
          ["Subject", "Class average", "Highest", "Next test"],
          ["English", "19.5", "25", "8 December"],
          ["Hindi", "18", "24", "9 December"],
          ["Maths", "20.5", "25", "10 December"],
          ["EVS", "21", "25", "11 December"],
        ],
      },
    ],
    notes: "Each family has its own child's marks on the report card.",
  },
  {
    id: "fair",
    layout: "picture-words",
    boxes: [
      text("t", "title", 36, [5, 5, 90, 14], textFromLines(["The science fair"])),
      { id: "p", kind: "picture", x: 5, y: 22, w: 43.5, h: 67 },
      text("w", "body", 24, [51.5, 22, 43.5, 67], textFromLines(["Every child showed a model.", "Diya's water filter won the Class 4 prize."])),
    ],
  },
  {
    id: "attendance",
    layout: "chart",
    boxes: [
      text("t", "title", 36, [5, 5, 90, 14], textFromLines(["Attendance this term"])),
      {
        id: "c",
        kind: "chart",
        x: 5,
        y: 22,
        w: 90,
        h: 67,
        chart: {
          type: "column",
          title: "Attendance by month",
          categories: ["June", "July", "August", "September", "October"],
          series: [{ name: "Class 4-A", values: [0.91, 0.94, 0.89, 0.95, 0.93], format: "percent" }],
        },
      },
    ],
    notes: "Attendance dipped in August with the rains.",
  },
  {
    id: "chart",
    layout: "chart",
    boxes: [text("t", "title", 36, [5, 5, 90, 14], textFromLines(["Children on each bus"])), { id: "c", kind: "chart", x: 5, y: 22, w: 90, h: 67 }],
    hidden: true,
  },
  {
    id: "end",
    layout: "section",
    boxes: [
      text("t", "title", 44, [8, 36, 84, 18], textFromLines(["Questions?"])),
      text("s", "subtitle", 24, [8, 56, 84, 10], textFromLines([])),
      text("m", "body", 18, [8, 70, 84, 18], marked),
    ],
  },
];

/** The PTM deck in the school's own theme. */
export function ptmDeck(theme: Deck["theme"] = "school"): Deck {
  return { type: "slides", version: 1, theme, slides: structuredClone(slides) };
}
