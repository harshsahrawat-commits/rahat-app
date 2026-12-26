// The Fees page's line for each earlier year still owed (#1606, docs/fees.md, part 10), drawn as the page draws it,
// and the list on Fees not paid it opens. The first review of #2010 made the line lead to no list and no test noticed.
// What the line counts is readEarlierYearsOwed()'s answer (lib/fees/not-paid-read.test.ts).

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import EarlierYearsLine from "./EarlierYearsLine";
import EarlierYearLists from "./not-paid/EarlierYearLists";

const Y2025 = "2025-26-id";

describe("the Fees page's line for an earlier year", () => {
  it("Mr Arun (Accounts) reads 'Still owed from 2025-26: ₹14,000, 1 family.', and it opens 2025-26's list on Fees not paid", () => {
    const line = renderToStaticMarkup(createElement(EarlierYearsLine, { school: "dev-school", years: [{ id: Y2025, name: "2025-26", owed: 14000, families: 1 }] }));
    expect(line).toContain("Still owed from 2025-26: ₹14,000, 1 family.");
    const href = /href="([^"]+)"/.exec(line)![1];
    expect(href).toBe(`/dev-school/fees/not-paid#year-${Y2025}`);
    // The list it opens carries that same place.
    const kabirs = { children: ["k"], months: ["2026-02-01"], since: "2026-02-10", owed: 14000, waiting: 0, names: [{ id: "k", name: "Kabir Rao", admissionNo: null, section: "4-A" }] };
    const lists = renderToStaticMarkup(createElement(EarlierYearLists, { years: [{ id: Y2025, name: "2025-26", late: [kabirs], waiting: [] }], school: "dev-school", today: "2027-04-02" }));
    expect(lists).toContain(`id="${href.split("#")[1]}"`);
  });

  it("two families make '2 families', and with no earlier year owed there is no line", () => {
    const two = renderToStaticMarkup(createElement(EarlierYearsLine, { school: "dev-school", years: [{ id: Y2025, name: "2025-26", owed: 21000, families: 2 }] }));
    expect(two).toContain("Still owed from 2025-26: ₹21,000, 2 families.");
    expect(renderToStaticMarkup(createElement(EarlierYearsLine, { school: "dev-school", years: [] }))).toBe("");
  });
});
