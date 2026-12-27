// The earlier years on a child's fees page (#1606, docs/fees.md, part 10), drawn as the page draws them: the box on
// this year's page and the marking on an earlier year's page. The first review of #2010 changed the box to show this
// year's sum, or to open this year's page, and no test noticed, so it is drawn here. Which years a child has is the
// database's answer (fees_child_earlier_sessions(), tested on a real database); what each owes is owedByYear()'s
// (lib/fees/earlier-years.test.ts).

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import EarlierYears from "./EarlierYears";

const KABIR = "33333333-3333-3333-3333-333333333333";
const THIS_YEAR = { id: "2026-27-id", name: "2026-27", earlier: false };
const Y2025 = { id: "2025-26-id", name: "2025-26", startsOn: "2025-04-01" };
const Y2024 = { id: "2024-25-id", name: "2024-25", startsOn: "2024-04-01" };

const draw = (props: Parameters<typeof EarlierYears>[0]) => renderToStaticMarkup(createElement(EarlierYears, props));
/** Each year's row in the box, by the year's name. */
const rowsOf = (html: string) => new Map(html.split("<li").slice(1).map((li) => [li.includes("2025-26") ? "2025-26" : "2024-25", li]));

describe("the earlier years on Kabir's fees page", () => {
  it("Mr Arun (Accounts; keeps fees) sees 2025-26 under Earlier years with ₹4,000 still owed, and 2024-25 paid in full", () => {
    const html = draw({ school: "dev-school", studentId: KABIR, year: THIS_YEAR, owed: [{ ...Y2024, owed: 0 }, { ...Y2025, owed: 4000 }] });
    expect(html).toContain("Earlier years");
    const rows = rowsOf(html);
    expect(rows.get("2025-26")).toContain("₹4,000 still owed");
    expect(rows.get("2025-26")).not.toContain("Paid in full");
    expect(rows.get("2024-25")).toContain("Paid in full");
    expect(rows.get("2024-25")).not.toContain("still owed");
  });

  it("Open beside 2025-26 opens Kabir's fees for 2025-26, and beside 2024-25 his fees for 2024-25", () => {
    const rows = rowsOf(draw({ school: "dev-school", studentId: KABIR, year: THIS_YEAR, owed: [{ ...Y2024, owed: 0 }, { ...Y2025, owed: 4000 }] }));
    expect(rows.get("2025-26")).toContain(`href="/dev-school/fees/children/${KABIR}?year=2025-26-id"`);
    expect(rows.get("2024-25")).toContain(`href="/dev-school/fees/children/${KABIR}?year=2024-25-id"`);
  });

  it("a child who joined this year, with no earlier year, has no Earlier years box at all", () => {
    expect(draw({ school: "dev-school", studentId: KABIR, year: THIS_YEAR, owed: [] })).toBe("");
  });

  it("on Kabir's 2025-26 page the top says 'Session 2025-26, an earlier year', says its choices and concessions can no longer be changed, and This year opens this year's page", () => {
    const html = draw({ school: "dev-school", studentId: KABIR, year: { id: Y2025.id, name: Y2025.name, earlier: true }, owed: [] });
    expect(html).toContain("Session 2025-26, an earlier year");
    expect(html).toContain("choices and concessions are kept as they were and can no longer be changed.");
    // The drawn page writes an apostrophe as &#x27;, so both spellings are looked for (the second review of #2010).
    expect(html).not.toContain("this year's page");
    expect(html).not.toContain("this year&#x27;s page");
    expect(html).toContain("2025-26&#x27;s choices and concessions are kept as they were");
    expect(html).toContain(`href="/dev-school/fees/children/${KABIR}"`);
    expect(html).toContain("This year");
    expect(html).not.toContain("Earlier years");
  });
});
