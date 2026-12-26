import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { sheetFile } from "./sheet-file";

// A school's own sheet as its pages read it (Salaries' "Upload
// sheet"): the words are what the person sees in the file, and
// whatever was not read is said.

const MOST = { bytes: 2 * 1024 * 1024, rows: 10, columns: 5 };
async function excel(fill: (book: ExcelJS.Workbook) => void): Promise<File> {
  const book = new ExcelJS.Workbook();
  fill(book);
  return new File([new Uint8Array((await book.xlsx.writeBuffer()) as ArrayBuffer)], "books.xlsx");
}
const read = async (file: File) => {
  const got = await sheetFile(file, MOST);
  if (!got.ok) throw new Error(got.problem);
  return got;
};

describe("a sheet as the school sees it", () => {
  it("a 13-digit ISBN kept as a number keeps its last digit", async () => {
    const file = await excel((b) => b.addWorksheet("Books").addRow(["1041", 9788129135728]));
    expect((await read(file)).rows).toEqual([["1041", "9788129135728"]]);
  });

  it("a number Excel shows as 00041 is read as 00041, and an ordinary number as it is", async () => {
    const file = await excel((b) => {
      const row = b.addWorksheet("Books").addRow([41, 41, 41.5]);
      row.getCell(1).numFmt = "00000";
      row.getCell(3).numFmt = "00000";
    });
    expect((await read(file)).rows).toEqual([["00041", "41", "41.5"]]);
  });

  it("a number a formula works out keeps the leading zeros Excel shows", async () => {
    const file = await excel((b) => {
      const ws = b.addWorksheet("Books");
      ws.getCell("A1").value = 41;
      ws.getCell("A2").value = { formula: "A1+1", result: 42 };
      for (const at of ["A1", "A2"]) ws.getCell(at).numFmt = "00000";
    });
    expect((await read(file)).rows).toEqual([["00041"], ["00042"]]);
  });

  it("one letter cut in half in a UTF-8 CSV loses that letter only, and every other Hindi title is read", async () => {
    const cut = Buffer.from("पंचतंत्र").subarray(0, -1);
    const file = new File([new Uint8Array([...Buffer.from("1041,गोदान\n1042,"), ...cut, ...Buffer.from("\n1043,निर्मला")])], "books.csv");
    const { rows } = await read(file);
    expect([rows[0], rows[2]]).toEqual([["1041", "गोदान"], ["1043", "निर्मला"]]);
    expect(rows[1]![1]).toMatch(/^पंचतंत्/);
  });

  it("a CSV Excel saved in the Windows character set keeps its curly apostrophe, and one in UTF-8 its Hindi title", async () => {
    // 0x92 is ’ in Windows-1252 and no letter in UTF-8.
    const windows = new File([new Uint8Array([...Buffer.from("1041,Philosopher"), 0x92, ...Buffer.from("s Stone")])], "books.csv");
    expect((await read(windows)).rows).toEqual([["1041", "Philosopher’s Stone"]]);
    expect((await read(new File(["1041,पंचतंत्र"], "books.csv"))).rows).toEqual([["1041", "पंचतंत्र"]]);
  });

  it("a UTF-8 CSV in English with one lost letter keeps its headings, whether it was marked as UTF-8 or lost the letter before", async () => {
    const [mark, lost] = [[0xef, 0xbb, 0xbf], [0xef, 0xbf, 0xbd]];
    const heading = [...Buffer.from("Name,Net\nAsha")];
    const one = [...Buffer.from(",1")];
    for (const bytes of [[...mark, ...heading, 0x92, ...one], [...mark, ...heading, ...lost, ...one], [...heading, ...lost, ...one]]) {
      expect((await read(new File([new Uint8Array(bytes)], "pay.csv"))).rows).toEqual([["Name", "Net"], ["Asha\ufffd", "1"]]);
    }
  });

  it("a UTF-8 CSV with one good Zoë and one lost letter keeps Zoë", async () => {
    const file = new File([new Uint8Array([...Buffer.from("Zoë\nO"), 0x92, ...Buffer.from("Brien")])], "pay.csv");
    expect((await read(file)).rows).toEqual([["Zoë"], ["O\ufffdBrien"]]);
  });

  it("a formula filled right past the sheet's last column is read by what it came to", async () => {
    const file = await excel((b) => {
      const ws = b.addWorksheet("Pay");
      ws.getCell("A1").value = "Asha";
      ws.getCell("B1").value = { formula: "SUM(XFC1:XFD1)", result: 5, shareType: "shared", ref: "B1:C1" } as ExcelJS.CellFormulaValue;
      ws.getCell("C1").value = { sharedFormula: "B1", result: 6 } as ExcelJS.CellSharedFormulaValue;
    });
    expect((await read(file)).rows).toEqual([["Asha", "5", "6"]]);
  });

  it("says how many other tabs hold something and were not read", async () => {
    const file = await excel((b) => {
      for (const name of ["Fiction", "Science", "Reference"]) b.addWorksheet(name).addRow(["1041", name]);
      b.addWorksheet("Empty");
      b.addWorksheet("Hidden", { state: "hidden" }).addRow(["x"]);
    });
    expect(await read(file)).toMatchObject({ sheet: "Fiction", otherSheets: 2, rows: [["1041", "Fiction"]] });
  });

  it("says it stopped early when more rows follow the most it takes, or a long gap, and not when nothing follows", async () => {
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `${i},Book`);
    const csv = (l: string[]) => new File([l.join("\n")], "books.csv");
    expect((await read(csv(lines(10)))).cut).toBe(false);
    expect((await read(csv(lines(11)))).cut).toBe(true);
    const gap = Array.from({ length: 1200 }, () => "");
    expect((await read(csv([...lines(3), ...gap]))).cut).toBe(false);
    expect((await read(csv([...lines(3), ...gap, "9,Book"]))).cut).toBe(true);
    const far = await excel((b) => {
      const ws = b.addWorksheet("Books");
      ws.getCell("A1").value = "1041";
      ws.getCell("A1500").value = "1042";
    });
    expect((await read(far)).cut).toBe(true);
    const formatted = await excel((b) => {
      const ws = b.addWorksheet("Books");
      ws.getCell("A1").value = "1041";
      ws.getCell("A1500").numFmt = "0";
    });
    expect((await read(formatted)).cut).toBe(false);
  });
});
