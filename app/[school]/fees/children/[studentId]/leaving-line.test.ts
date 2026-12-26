// What a leaving child's fees page tells Mr Arun (Accounts; keeps fees) about the last day and what is still owed up
// to it (audit d55; #1603). Part 49's first review of #1603 broke this line (taken off, the two sentences swapped,
// the words changed) and no test noticed, so the line is drawn here as the page draws it. How the page passes the
// child and the day is checked in app/[school]/fees/fee-pages.test.ts.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LeaverOwed } from "@/lib/fees/owed";
import LeavingLine from "./LeavingLine";

/** Kabir's line, his last day 15 January 2027. */
const kabirsLine = (owed: LeaverOwed | null, lastDay: string | null = "2027-01-15") =>
  renderToStaticMarkup(createElement(LeavingLine, { lastDay, owed }));

describe("the last day on a leaving child's fees page", () => {
  it("Kabir's family still owes ₹7,000 for Dec 2026: his page says his last day and that sum, never that nothing is owed", () => {
    const html = kabirsLine({ amount: 7000, months: ["2026-12-01"], onFeesPage: true });
    expect(html).toContain("Last day at school: 15 January 2027.");
    expect(html).toContain("Still owed up to then: ₹7,000 for Dec 2026.");
    expect(html).not.toContain("Nothing is owed");
  });

  it("a family that owes nothing up to the last day reads 'Nothing is owed up to then.', never a sum", () => {
    const html = kabirsLine({ amount: 0, months: [], onFeesPage: true });
    expect(html).toContain("Last day at school: 15 January 2027.");
    expect(html).toContain("Nothing is owed up to then.");
    expect(html).not.toContain("Still owed");
  });

  it("while what is owed is not known yet (the month of the last day not charged yet), only the day shows", () => {
    const html = kabirsLine(null);
    expect(html).toContain("Last day at school: 15 January 2027.");
    expect(html).not.toContain("Still owed");
    expect(html).not.toContain("Nothing is owed");
  });

  it("a child who is not leaving has no line at all", () => {
    expect(kabirsLine(null, null)).toBe("");
  });
});
