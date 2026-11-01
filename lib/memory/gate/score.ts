/**
 * How memory's gate scores what it measured (docs/memory-plan.md, section
 * 3): timings as a median and a worst, a question as answered when every
 * entry it expects is in the top five that the asker may read, and the
 * report the owner reads, each line against its pass mark. Pure, so the
 * scoring is tested in CI while the gate itself runs only on the Mac
 * (lib/memory/gate.live.test.ts).
 */

export type Timing = { n: number; median: number; worst: number };

/** The median and the worst of some timings, in milliseconds, to one decimal. */
export function summarize(ms: number[]): Timing {
  if (ms.length === 0) return { n: 0, median: Number.NaN, worst: Number.NaN };
  const sorted = [...ms].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  const round = (x: number) => Math.round(x * 10) / 10;
  return { n: sorted.length, median: round(median), worst: round(sorted[sorted.length - 1]!) };
}

/** A timing in words: "median 12.3 ms, worst 40.1 ms, of 20". */
export function describeTiming(t: Timing): string {
  if (t.n === 0) return "not measured";
  return `median ${t.median} ms, worst ${t.worst} ms, of ${t.n}`;
}

/**
 * The answer a person sees: Supermemory's hits in its order, less every hit
 * whose row the person may not read (Rahat re-reads each one through the
 * rows' rules before showing it), cut to five.
 */
export function topFive(hits: string[], readable: Set<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of hits) {
    if (!readable.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length === 5) break;
  }
  return out;
}

/** Answered when every expected entry is in the top five. */
export function answered(top: string[], expected: string[]): boolean {
  return expected.length > 0 && expected.every((id) => top.includes(id));
}

export type Line = { what: string; mark: string; got: string; passed: boolean | null };

/** One line of the report: null when the line is reported, not judged. */
export function line(what: string, mark: string, got: string, passed: boolean | null): Line {
  return { what, mark, got, passed };
}

/** The report, in Markdown, for the owner: each measure, its pass mark, what came back, and the verdict. */
export function renderReport(title: string, lines: Line[], notes: string[]): string {
  const verdict = (p: boolean | null) => (p === null ? "Reported" : p ? "PASSED" : "FAILED");
  const failed = lines.filter((l) => l.passed === false).length;
  const out = [
    `# ${title}`,
    "",
    failed === 0 ? "Every judged line passed." : `${failed} line${failed === 1 ? "" : "s"} failed.`,
    "",
    "| What was measured | Pass mark | What came back | Verdict |",
    "| --- | --- | --- | --- |",
    ...lines.map((l) => `| ${cell(l.what)} | ${cell(l.mark)} | ${cell(l.got)} | ${verdict(l.passed)} |`),
  ];
  if (notes.length) out.push("", "## Notes", "", ...notes.map((n) => `- ${n}`));
  return `${out.join("\n")}\n`;
}

function cell(s: string): string {
  return s.replace(/\|/g, "\\|").replace(/\n/g, " ");
}
