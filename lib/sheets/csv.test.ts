// One tab of a sheet as a CSV file (csv.ts): each cell as it shows, quoted as RFC 4180 asks,
// with words that would run as a formula guarded.

import { describe, expect, it } from "vitest";
import { tabCsv } from "./csv";
import type { Sheet } from "./model";

const sheet: Sheet = {
  type: "sheet",
  version: 1,
  tabs: [
    {
      id: "marks",
      name: "Unit Test 2",
      rows: 100,
      cols: 26,
      cells: {
        A1: { v: "Name" },
        B1: { v: "Marks" },
        C1: { v: "Joined" },
        E1: { s: { b: true } },
        A2: { v: "Sharma, Aarav" },
        B2: { v: 82, s: { nf: "decimal1" } },
        C2: { v: 46341, s: { nf: "date" } },
        A3: { v: 'Meera "Mimi" Iyer' },
        B3: { v: -4 },
        D3: { v: 1234567, s: { nf: "grouped" } },
        A4: { v: "=HYPERLINK(1)" },
        B4: { f: "=AVERAGE(B2:B3)" },
        C4: { f: "=1/0" },
        A5: { v: "आरव शर्मा" },
        B5: { f: '="-"&B3' },
      },
    },
    { id: "empty", name: "Empty", rows: 10, cols: 5, cells: { A1: { s: { b: true } } } },
  ],
};

describe("a tab as CSV", () => {
  it("writes each cell as it shows, from A1 to the last filled row and column", () => {
    const text = tabCsv(sheet, "marks");
    expect(text.startsWith("﻿")).toBe(true);
    const lines = text.slice(1).split("\r\n");
    expect(lines).toEqual([
      "Name,Marks,Joined,",
      '"Sharma, Aarav",82.0,15/11/2026,',
      '"Meera ""Mimi"" Iyer",-4,,"12,34,567"',
      "'=HYPERLINK(1),39,#DIV/0!,",
      "आरव शर्मा,'--4,,",
      "",
    ]);
  });

  it("is empty for a tab with nothing typed in it, or a tab that is not there", () => {
    expect(tabCsv(sheet, "empty")).toBe("﻿");
    expect(tabCsv(sheet, "gone")).toBe("﻿");
  });
});
