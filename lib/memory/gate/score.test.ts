// How memory's gate scores (./score.ts): a median and a worst, the top five
// a person may read, a question answered only with every entry it expects,
// and the report's verdicts.

import { describe, expect, it } from "vitest";
import { answered, describeTiming, line, renderReport, summarize, topFive } from "./score";

describe("the memory gate's scoring", () => {
  it("gives the median and the worst", () => {
    expect(summarize([5, 1, 3])).toEqual({ n: 3, median: 3, worst: 5 });
    expect(summarize([4, 1, 3, 2])).toEqual({ n: 4, median: 2.5, worst: 4 });
    expect(summarize([0.123, 0.456])).toEqual({ n: 2, median: 0.3, worst: 0.5 });
    expect(summarize([]).n).toBe(0);
    expect(describeTiming(summarize([10, 20, 30]))).toBe("median 20 ms, worst 30 ms, of 3");
    expect(describeTiming(summarize([]))).toBe("not measured");
  });

  it("drops a hit the person may not read before cutting to five", () => {
    const hits = ["a", "x", "b", "b", "c", "y", "d", "e", "f"];
    expect(topFive(hits, new Set(["a", "b", "c", "d", "e", "f"]))).toEqual(["a", "b", "c", "d", "e"]);
    expect(topFive(hits, new Set())).toEqual([]);
  });

  it("answers a question only when every expected entry is in the top five", () => {
    expect(answered(["a", "b"], ["b"])).toBe(true);
    expect(answered(["a", "b"], ["a", "c"])).toBe(false);
    expect(answered(["a"], [])).toBe(false);
  });

  it("reports each line with its verdict, and counts the failures", () => {
    const report = renderReport("Memory's gate", [line("Reads", "under 100 ms", "median 3 ms", true), line("Credits", "reported", "12 | 3", null), line("Answers", "27 of 30", "20 of 30", false)], ["one note"]);
    expect(report).toContain("1 line failed.");
    expect(report).toContain("| Reads | under 100 ms | median 3 ms | PASSED |");
    expect(report).toContain("| Credits | reported | 12 \\| 3 | Reported |");
    expect(report).toContain("| Answers | 27 of 30 | 20 of 30 | FAILED |");
    expect(report).toContain("- one note");
    expect(renderReport("t", [line("a", "b", "c", true)], [])).toContain("Every judged line passed.");
  });
});
