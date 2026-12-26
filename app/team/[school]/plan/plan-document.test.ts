/**
 * The plan as the school's heads read it on the page (PlanDocument.tsx): a
 * procedure drawn as a flow diagram with its steps in words beside it, and a
 * rule without steps as the one line it was. The PDF has the same test in
 * lib/adapting/plan-print.test.ts.
 */

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { WeekTwoPlan } from "@/lib/adapting/plan";
import PlanDocument from "./PlanDocument";

const LATE_BUS = ["Ring the driver", "If the bus is more than 15 minutes late: ring each parent", "Tell the front desk", "Note it in the bus book"];
const plan: WeekTwoPlan = {
  schoolName: "Green Valley School",
  madeOn: "2026-12-01",
  setUp: [],
  finance: ["Mr Verma"],
  access: [],
  procedures: [
    { text: "The leave form is not used.", whoSays: null },
    { text: "A late bus is told to the parents.", whoSays: null, procedure: { name: "Late bus", steps: LATE_BUS } },
  ],
  choices: [],
  notYet: [],
};

/** The words between the tags, one piece each, in the order they are read. */
const pieces = (html: string) => html.replace(/<[^>]+>/g, "|").split(/\s*\|[\s|]*/).filter(Boolean);

describe("the plan the heads read, on the page", () => {
  const html = renderToStaticMarkup(createElement(PlanDocument, { plan }));
  const drawing = /<figure.*?<\/figure>/s.exec(html)?.[0] ?? "";

  it("draws Late bus as a flow diagram with its four steps, the If step as a question with Yes and No", () => {
    expect(pieces(drawing)).toEqual(["1", "Ring the driver", "2", "The bus is more than 15 minutes late?", "No", "Yes", "Ring each parent", "3", "Tell the front desk", "4", "Note it in the bus book", "Done"]);
    expect(drawing).toContain('aria-label="Late bus as a flow diagram; its steps are written beside it."');
    // No leaves the question's own side; Yes stands on the arrow down to what to do.
    expect(drawing).toMatch(/left-full[^>]*>No</);
  });

  it("writes Late bus's four steps in words, in a numbered list right beside the drawing", () => {
    const beside = /<\/figure>\s*<ol[^>]*class="[^"]*list-decimal[^"]*"[^>]*>(.*?)<\/ol>/s.exec(html)?.[1] ?? "";
    expect(pieces(beside)).toEqual(LATE_BUS);
  });

  it("keeps a rule without steps as the one line it was, before the procedures", () => {
    const part = pieces(html.slice(html.indexOf("How this school does things")));
    expect(part.slice(0, 4)).toEqual(["How this school does things", "The leave form is not used.", "Late bus", "A late bus is told to the parents."]);
  });

  it("lets a long link in a step wrap instead of running off the page", () => {
    expect(html).toMatch(/<ol[^>]*class="[^"]*overflow-wrap:anywhere/);
  });
});
