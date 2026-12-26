// Each earlier year's list on "Fees not paid" (#1606, docs/fees.md, part 10), drawn as the page draws it. The first
// review of #2010 made the names under an earlier year open this year's fees, and dropped a year whose families all
// wait to be confirmed, and no test noticed, so the lists are drawn here. Which families are late or waiting is
// notPaid()'s answer (lib/fees/not-paid.test.ts), read for each year by readNotPaid() (lib/fees/not-paid-read.test.ts).

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { NotPaidFamily } from "@/lib/fees/not-paid-read";
import { noneLateLine } from "@/lib/fees/earlier-years";
import EarlierYearLists, { yearsWithFamilies, type EarlierYearList } from "./EarlierYearLists";
import LateTable from "./LateTable";

const KABIR = "33333333-3333-3333-3333-333333333333";
const ROHAN = "66666666-6666-6666-6666-666666666666";
const Y2025 = "2025-26-id";
const Y2024 = "2024-25-id";
const TODAY = "2027-04-02";

/** Kabir's family, late for February and March 2026 (2025-26), ₹14,000. */
const kabirs: NotPaidFamily = {
  children: [KABIR],
  months: ["2026-02-01", "2026-03-01"],
  since: "2026-02-10",
  owed: 14000,
  waiting: 0,
  names: [{ id: KABIR, name: "Kabir Rao", admissionNo: "NG 4127", section: "4-A" }],
};
/** Rohan's family, who said they paid 2024-25's March, ₹5,000, and wait for Mr Arun to confirm it. */
const rohans: NotPaidFamily = {
  children: [ROHAN],
  months: [],
  since: "",
  owed: 0,
  waiting: 5000,
  names: [{ id: ROHAN, name: "Rohan Das", admissionNo: "NG 3990", section: "5-B" }],
};

const years: EarlierYearList[] = [
  { id: Y2024, name: "2024-25", late: [], waiting: [rohans] },
  { id: Y2025, name: "2025-26", late: [kabirs], waiting: [] },
  { id: "2023-24-id", name: "2023-24", late: [], waiting: [] },
];
const draw = () => renderToStaticMarkup(createElement(EarlierYearLists, { years, school: "dev-school", today: TODAY }));
/** Each year's section, by the year's id. */
const sections = (html: string) => new Map(html.split("<section").slice(1).map((s) => [/id="year-([^"]+)"/.exec(s)![1], s]));

describe("earlier years on Fees not paid", () => {
  it("on 2 April 2027 Mr Arun (Accounts) reads 'Still owed from 2025-26' with Kabir's family, ₹14,000, and Kabir's name opens his 2025-26 fees", () => {
    const y2025 = sections(draw()).get(Y2025)!;
    expect(y2025).toContain("Still owed from 2025-26");
    expect(y2025).toContain("Kabir Rao");
    expect(y2025).toContain("₹14,000");
    expect(y2025).toContain(`href="/dev-school/fees/children/${KABIR}?year=${Y2025}"`);
    expect(y2025).not.toContain(`href="/dev-school/fees/children/${KABIR}"`);
  });

  it("a year whose only family waits for Mr Arun to confirm stays listed, with Rohan's name opening his 2024-25 fees and ₹5,000 waiting", () => {
    const y2024 = sections(draw()).get(Y2024)!;
    expect(y2024).toContain("Still owed from 2024-25");
    expect(y2024).toContain("Waiting: ₹5,000");
    expect(y2024).toContain(`href="/dev-school/fees/children/${ROHAN}?year=${Y2024}"`);
  });

  it("a year with nobody late or waiting is not shown, and the others keep their order, oldest first", () => {
    const html = draw();
    expect(html).not.toContain("2023-24");
    expect([...sections(html).keys()]).toEqual([Y2024, Y2025]);
    expect(yearsWithFamilies(years).map((y) => y.id)).toEqual([Y2024, Y2025]);
  });

  it("this year's late table opens Kabir's fees for this year, with no year asked", () => {
    const html = renderToStaticMarkup(createElement(LateTable, { late: [kabirs], school: "dev-school", today: TODAY }));
    expect(html).toContain(`href="/dev-school/fees/children/${KABIR}"`);
    expect(html).not.toContain("?year=");
  });
});

describe("the line Fees not paid shows when nobody is late this year", () => {
  it("on 2 April 2027, with nobody late for 2027-28 and 2025-26 listed below, it reads 'No family is late for 2027-28.', never that no family is late", () => {
    const line = noneLateLine("2027-28", 1);
    expect(line).toContain("No family is late for 2027-28.");
    expect(line).not.toBe("No family is late. Every month that has fallen due is paid or waiting for you to confirm.");
  });

  it("with no earlier year listed, it reads as before: 'No family is late.'", () => {
    expect(noneLateLine("2027-28", 0)).toBe("No family is late. Every month that has fallen due is paid or waiting for you to confirm.");
  });
});
