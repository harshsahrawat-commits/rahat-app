import { describe, expect, it } from "vitest";
import { BANKS, bankInput, matches, scoreSort, type BankKey } from "./file-sort-bank";
import type { FileSort } from "./file-sort";

/**
 * The bank of made-up working files for Rahat's file sorting (./file-sort-bank.ts):
 * that its answer key only names parts and words its files really have, and
 * how a sort is scored against it.
 */

describe("the bank of made-up working files", () => {
  it("holds 40 files in round 1 and 20 in round 2, each with its answer", () => {
    expect(BANKS[1].files).toHaveLength(40);
    expect(BANKS[2].files).toHaveLength(20);
    for (const bank of Object.values(BANKS)) expect(bank.key.map((k) => k.id)).toEqual(bank.files.map((f) => f.id));
  });

  it("names in each answer only the parts of that file's leaver", () => {
    for (const bank of Object.values(BANKS)) {
      for (const f of bank.files) {
        const parts = bank.leavers[f.leaver]!.parts;
        const k = bank.key.find((x) => x.id === f.id)!;
        for (const a of k.accept) expect(a === "not_sure" || parts.includes(a), `${f.id} accepts ${a}`).toBe(true);
        for (const p of [...k.pieces, ...Object.values(k.pieces_if_main ?? {}).flat()]) expect(parts, `${f.id} piece`).toContain(p.part);
      }
    }
  });

  it("finds every expected passage's words in its file", () => {
    for (const bank of Object.values(BANKS)) {
      for (const f of bank.files.filter((x) => x.kind === "text")) {
        const k = bank.key.find((x) => x.id === f.id)!;
        for (const p of [...k.pieces, ...Object.values(k.pieces_if_main ?? {}).flat()]) expect(matches(f.text!, p), `${f.id}: ${String(p.must_contain)}`).toBe(true);
      }
    }
  });

  it("draws the scanned marks page as a picture", async () => {
    const scan = BANKS[1].files.find((f) => f.kind === "picture")!;
    const input = await bankInput(scan);
    expect(input.kind).toBe("picture");
    expect(input.kind === "picture" && input.data.length).toBeGreaterThan(1000);
  });
});

describe("scoring a sort against the bank", () => {
  const key: BankKey = {
    id: "X",
    group: "mixed",
    main: "Hindi, 6-B",
    accept: ["Hindi, 6-B"],
    pieces: [{ part: "Class teacher of 6-B", must_contain: "inhaler" }],
    note: "",
  };
  const sort = (partKey: string | null, pieces: FileSort["pieces"] = []): FileSort => ({ partKey, reason: "", pieces, unsure: partKey ? null : "model" });

  it("counts the right part and the hidden passage found", () => {
    expect(scoreSort(key, sort("Hindi, 6-B", [{ partKey: "Class teacher of 6-B", passage: "Aarav's inhaler is in his bag.", reason: "" }]))).toEqual({
      mainRight: true,
      unsure: false,
      hiddenFound: 1,
      hiddenTotal: 1,
      wrongPerson: [],
    });
  });

  it("counts a file or a passage sent to a part the key does not give it as reaching the wrong person", () => {
    const s = scoreSort(key, sort("Hindi, 7-B", [{ partKey: "Hindi, 7-A", passage: "7-A is one chapter ahead.", reason: "" }]));
    expect(s.mainRight).toBe(false);
    expect(s.wrongPerson).toHaveLength(2);
  });

  it("counts not sure as nobody wrong, and right only where the key allows it", () => {
    expect(scoreSort(key, sort(null))).toMatchObject({ mainRight: false, unsure: true, wrongPerson: [] });
    expect(scoreSort({ ...key, accept: ["Hindi, 6-B", "not_sure"] }, sort(null)).mainRight).toBe(true);
  });
});
