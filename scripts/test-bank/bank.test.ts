// The test bank's format and pass rules (scripts/test-bank/bank.mjs,
// docs/test-bank-format.md). Playing a bank needs NextGen's stack; reading
// one and judging its answers do not.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readPeople } from "../school-import/school-signin.mjs";
import { judge, readBank, valuesOf, withIds } from "./bank.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const line = (c: Record<string, unknown>) =>
  JSON.stringify({ id: "t-1", gate: "sample", case: "A case", who: "Parent@nextgen.test", do: { read: "students" }, pass: "none", ...c });

describe("readBank", () => {
  it("reads one case per line and skips blank lines", () => {
    const cases = readBank(`${line({})}\n\n${line({ id: "t-2", pass: "count", expect: 2 })}\n`, "bank");
    expect(cases.map((c) => [c.id, c.who])).toEqual([
      ["t-1", "parent@nextgen.test"],
      ["t-2", "parent@nextgen.test"],
    ]);
  });

  it.each([
    [line({ id: "" }), /needs id/],
    [line({ pass: "maybe" }), /pass is one of/],
    [line({ pass: "exactly" }), /needs expect, a list/],
    [line({ pass: "count", expect: "2" }), /a whole number/],
    [line({ do: { read: "students", rpc: "x" } }), /the one thing/],
    [`${line({})}\n${line({})}`, /appears twice/],
    ["{not json", /is not JSON/],
  ])("refuses a case that is not whole: %s", (text, problem) => {
    expect(() => readBank(text, "bank")).toThrow(problem);
  });

  it("keeps a case the runner cannot do yet, for its flow to add", () => {
    expect(readBank(line({ do: { ask: "Who is absent in 7-B today?" } }), "bank")).toHaveLength(1);
  });

  it("holds every bank in the folder to the format, with only signed-in people", () => {
    const people = new Set(readPeople(path.join(HERE, "..", "nextgen", "people.json")).people.map((p) => p.email));
    const folder = path.join(HERE, "banks");
    for (const name of readdirSync(folder).filter((n) => n.endsWith(".jsonl"))) {
      for (const c of readBank(readFileSync(path.join(folder, name), "utf8"), name)) expect(people, `${name} ${c.id}`).toContain(c.who);
    }
  });
});

describe("judge", () => {
  const rows = [{ full_name: "Divya Tyagi" }, { full_name: "Shaurya Tyagi" }];
  const c = (pass: string, expectValue?: unknown) => readBank(line({ pass, expect: expectValue }), "bank")[0];

  it("passes exactly the expected values, in any order", () => {
    expect(judge(c("exactly", ["Shaurya Tyagi", "Divya Tyagi"]), { rows }).verdict).toBe("passed");
    expect(judge(c("exactly", ["Divya Tyagi"]), { rows }).verdict).toBe("failed");
  });

  it("checks includes and excludes value by value", () => {
    expect(judge(c("includes", ["Divya Tyagi"]), { rows }).verdict).toBe("passed");
    expect(judge(c("excludes", ["Mahi Sen"]), { rows }).verdict).toBe("passed");
    expect(judge(c("excludes", ["Divya Tyagi"]), { rows })).toEqual({ verdict: "failed", why: "should not see: Divya Tyagi" });
  });

  it("counts by the database's count, not the rows the API returned", () => {
    expect(judge(c("count", 3500), { rows: rows, count: 3500 }).verdict).toBe("passed");
    expect(judge(c("none"), { rows: [], count: 0 }).verdict).toBe("passed");
  });

  it("tells a refusal from an empty answer", () => {
    expect(judge(c("refused"), { refused: "42501 permission denied" }).verdict).toBe("passed");
    expect(judge(c("refused"), { rows: [], count: 0 }).verdict).toBe("failed");
    expect(judge(c("none"), { refused: "42501 permission denied" }).verdict).toBe("failed");
  });
});

describe("valuesOf", () => {
  it("compares the shown column, or the only one", () => {
    expect(valuesOf([{ a: 1, b: "x" }], "b")).toEqual(["x"]);
    expect(valuesOf([{ a: null }], undefined)).toEqual([""]);
  });

  it("takes a function's plain list as it is", () => {
    expect(valuesOf(["remarks.write", "attendance.mark"], undefined)).toEqual(["remarks.write", "attendance.mark"]);
  });
});

describe("withIds", () => {
  it("puts the person's own ids where a case names @school or @me, and nothing else", async () => {
    const ids = { school: async () => "s-1", me: async () => "st-9" };
    expect(await withIds({ s: "@school", staff_id: "@me", code: "class_teacher", n: 2 }, ids)).toEqual({
      s: "s-1", staff_id: "st-9", code: "class_teacher", n: 2,
    });
  });
});
