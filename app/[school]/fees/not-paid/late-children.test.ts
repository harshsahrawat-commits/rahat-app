// What "Fees not paid" shows beside a late family's children (docs/fees.md, part 8): a leaving child's last day
// beside the name, and none beside a brother or sister who stays (audit d55; #1603). Part 49's first review of #1603
// took the day off this list and no test noticed, so the list is drawn here as the page draws it. Which child gets
// which day is read in lib/fees/not-paid-read.ts and tested in lib/fees/not-paid-read.test.ts.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { NotPaidFamily } from "@/lib/fees/not-paid-read";
import LateChildren from "./LateChildren";

const KABIR = "33333333-3333-3333-3333-333333333333";
const MEERA = "44444444-4444-4444-4444-444444444444";

/** Sunita's family, late for December: Kabir (4-A), whose last day is 15 January 2027, and Meera (2-B), who stays. */
const sunitas: NotPaidFamily = {
  children: [KABIR, MEERA],
  months: ["2026-12-01"],
  since: "2026-12-10",
  owed: 7000,
  waiting: 0,
  names: [
    { id: KABIR, name: "Kabir Rao", admissionNo: "NG 4127", section: "4-A", lastDay: "2027-01-15" },
    { id: MEERA, name: "Meera Rao", admissionNo: "NG 4301", section: "2-B" },
  ],
};

/** Each child's row, by name, as Mr Arun (Accounts; keeps fees) reads it. */
function rows(): Map<string, string> {
  const html = renderToStaticMarkup(createElement(LateChildren, { family: sunitas, school: "dev-school" }));
  const items = html.split("<li>").slice(1);
  return new Map(items.map((li) => [li.includes("Kabir Rao") ? "Kabir" : "Meera", li]));
}

describe("a leaving child's last day on Fees not paid", () => {
  it("Mr Arun reads 'Last day 15 January 2027' beside Kabir's name, which opens Kabir's fees", () => {
    const kabir = rows().get("Kabir")!;
    expect(kabir).toContain("Last day 15 January 2027");
    expect(kabir).toContain(`href="/dev-school/fees/children/${KABIR}"`);
  });

  it("Meera, who is not leaving, has no last day beside her name", () => {
    const meera = rows().get("Meera")!;
    expect(meera).toContain("Meera Rao");
    expect(meera).not.toContain("Last day");
  });

  it("under an earlier year, Kabir's name opens his fees for that year, so Mr Arun records last year's months there (#1606)", () => {
    const LAST_YEAR = "55555555-5555-5555-5555-555555555555";
    const html = renderToStaticMarkup(createElement(LateChildren, { family: sunitas, school: "dev-school", year: LAST_YEAR }));
    expect(html).toContain(`href="/dev-school/fees/children/${KABIR}?year=${LAST_YEAR}"`);
  });
});
