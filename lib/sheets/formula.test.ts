import { describe, expect, it } from "vitest";
import { columnIndex, columnName, parseAreaName, parseCellName } from "./address";
import { parseFormula, tabPrefix, writeFormula } from "./formula";

describe("addresses", () => {
  it("names columns as Excel does, A to AZ", () => {
    expect([0, 25, 26, 51].map(columnName)).toEqual(["A", "Z", "AA", "AZ"]);
    expect(["A", "z", "AA", "AZ", "A1", ""].map(columnIndex)).toEqual([0, 25, 26, 51, -1, -1]);
  });

  it("reads a cell's address only inside a tab's limits", () => {
    expect(parseCellName("B4")).toEqual({ row: 3, col: 1 });
    expect(parseCellName("AZ1000")).toEqual({ row: 999, col: 51 });
    expect(parseCellName("BA1")).toBeNull();
    expect(parseCellName("A1001")).toBeNull();
    expect(parseCellName("A0")).toBeNull();
    expect(parseAreaName("D9:B2")).toEqual({ top: 1, left: 1, bottom: 8, right: 3 });
  });
});

describe("parseFormula and writeFormula", () => {
  const round = (f: string) => {
    const p = parseFormula(f);
    if (!p.ok) throw new Error(`unreadable: ${f}`);
    return writeFormula(p.node);
  };

  it("reads back what a teacher types, in Excel's spelling", () => {
    expect(round("=SUM(C2:C41)")).toBe("=SUM(C2:C41)");
    expect(round("= sum( c2 : c41 ) / 4")).toBe("=SUM(C2:C41)/4");
    expect(round('=IF(G2/4>=91,"A1",IF(G2/4>=81,"A2","B1"))')).toBe('=IF(G2/4>=91,"A1",IF(G2/4>=81,"A2","B1"))');
    expect(round("=$B$1*(C2+D2)")).toBe("=$B$1*(C2+D2)");
    expect(round('="Roll ""no"""&A2')).toBe('="Roll ""no"""&A2');
    expect(round("=Marks!C42")).toBe("=Marks!C42");
    expect(round("='Unit Test 2'!C2:C41")).toBe("='Unit Test 2'!C2:C41");
    expect(round("=RANK.EQ(G2,$G$2:$G$41)")).toBe("=RANK.EQ(G2,$G$2:$G$41)");
    expect(round("=IF(A1,,1)")).toBe("=IF(A1,,1)");
    expect(round("=50%")).toBe("=50%");
    expect(round("=-2^2")).toBe("=-2^2");
    expect(round("=TRUE")).toBe("=TRUE");
    expect(round("=1.5E-3")).toBe("=0.0015");
  });

  it("puts a range's top-left corner first, each part keeping its dollar sign", () => {
    expect(round("=SUM(D9:B2)")).toBe("=SUM(B2:D9)");
    expect(round("=SUM($D9:B$2)")).toBe("=SUM(B$2:$D9)");
  });

  it("gives Excel's order of operations", () => {
    const p = parseFormula("=1+2*3^2");
    expect(p.ok && p.node.type === "binary" && p.node.op === "+").toBe(true);
    // Left to right, as in Excel: (2^3)^2.
    const q = parseFormula("=2^3^2");
    expect(q.ok && q.node.type === "binary" && q.node.left.type === "binary").toBe(true);
    // A leading minus binds tighter than ^.
    const r = parseFormula("=-2^2");
    expect(r.ok && r.node.type === "binary" && r.node.left.type === "unary").toBe(true);
  });

  it("refuses what it cannot read, so the cell can show #ERROR!", () => {
    for (const f of ["=", "=SUM(", "=1+", '="open', "=C:C", "=A1:", "=@A1", "='No tab'", "=1 2"]) {
      expect(parseFormula(f).ok, f).toBe(false);
    }
    expect(parseFormula(`=${"(".repeat(70)}1${")".repeat(70)}`).ok).toBe(false);
    expect(parseFormula(`=${"1+".repeat(1000)}1`).ok).toBe(false);
  });

  it("reads an unknown word as #NAME? and an address past AZ1000 as #REF!", () => {
    expect(round("=Total+1")).toBe("=#NAME?+1");
    expect(round("=BA1")).toBe("=#REF!");
    expect(round("=SUM(A1:A1001)")).toBe("=SUM(#REF!)");
  });

  it("quotes a tab's name only when it needs quotes", () => {
    expect(tabPrefix("Marks")).toBe("Marks!");
    expect(tabPrefix("Sheet 1")).toBe("'Sheet 1'!");
    expect(tabPrefix("A1")).toBe("'A1'!");
    expect(tabPrefix("Mrs Sharma's")).toBe("'Mrs Sharma''s'!");
  });
});
