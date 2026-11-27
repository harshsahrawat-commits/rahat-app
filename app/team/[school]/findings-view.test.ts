// The findings Rahat read in a file of a school's case, as the Rahat team
// sees them (findings-view.ts): standing in the document's order and struck
// out apart; Rahat's own words beside a correction, and nothing left to look
// at once corrected; what the last reading says (when, how many, cut short,
// not finished, not a school's document); and a line for the case's list.

import { describe, expect, it } from "vitest";
import type { FindingRead } from "@/lib/adapting/case-findings";
import { findingsLines, findingsOf, type ReadingRead } from "./findings-view";
import { READ_COPY } from "./reading-copy";

const w = READ_COPY.findings;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SOURCE = id(9);

const finding = (over: Partial<FindingRead> = {}): FindingRead => ({
  id: id(1),
  source_id: SOURCE,
  page: 1,
  kind: "written_policy",
  sentence: "Fees are due by the 10th of each month.",
  words: "Fees are payable by the 10th",
  unsure: null,
  read_sentence: "Fees are due by the 10th of each month.",
  read_kind: "written_policy",
  corrected_at: null,
  struck_at: null,
  added_at: "2026-11-24T05:00:00+00:00",
  ...over,
});
const reading = (over: Partial<ReadingRead> = {}): ReadingRead => ({ id: id(50), source_id: SOURCE, reader: "findings", outcome: "read", title: "Fee notice 2026-27", cut_short: false, added_at: "2026-11-24T05:00:00+00:00", ...over });

describe("a source's findings", () => {
  it("puts the standing findings in the document's order, numbered, one with no page last, and the struck ones apart", () => {
    const view = findingsOf(
      SOURCE,
      [
        finding({ id: id(1), page: null, sentence: "No page." }),
        finding({ id: id(2), page: 3, sentence: "Third page." }),
        finding({ id: id(3), page: 1, sentence: "First page, read second.", added_at: "2026-11-24T05:00:02+00:00" }),
        finding({ id: id(4), page: 1, sentence: "First page, read first.", added_at: "2026-11-24T05:00:01+00:00" }),
        finding({ id: id(5), page: 2, sentence: "Struck.", struck_at: "2026-11-25T05:00:00+00:00" }),
        finding({ id: id(6), source_id: id(8), sentence: "Another file's." }),
      ],
      [reading()],
    );
    expect(view.standing.map((f) => [f.number, f.page, f.sentence])).toEqual([
      [1, "Page 1", "First page, read first."],
      [2, "Page 1", "First page, read second."],
      [3, "Page 3", "Third page."],
      [4, "No page", "No page."],
    ]);
    expect(view.struck.map((f) => [f.sentence, f.struckWords])).toEqual([["Struck.", "Struck out on 25 Nov 2026"]]);
  });

  it("shows what to look at until a member corrects it, and then Rahat's own words beside the correction", () => {
    const view = findingsOf(
      SOURCE,
      [
        finding({ id: id(1), unsure: "The date is hard to read." }),
        finding({ id: id(2), unsure: "The date is hard to read.", sentence: "Fees are due by the 15th.", kind: "practice", corrected_at: "2026-11-24T08:00:00+00:00" }),
      ],
      [reading()],
    );
    expect(view.standing[0]!.unsure).toBe("The date is hard to read.");
    expect(view.standing[0]!.asRead).toBeNull();
    expect(view.standing[1]).toMatchObject({
      sentence: "Fees are due by the 15th.",
      kind: "What people do today",
      unsure: null,
      asRead: 'Rahat read: "Fees are due by the 10th of each month." (Written policy)',
      correctedWords: "Corrected on 24 Nov 2026",
    });
    expect(view.facts).toEqual(["Read on 24 Nov 2026", "2 findings", "1 to look at"]);
    expect(view.title).toBe("Rahat read this as Fee notice 2026-27");
  });

  it("says when the file said more than one reading holds, and when a reading found nothing", () => {
    expect(findingsOf(SOURCE, [finding()], [reading({ cut_short: true })]).notes).toEqual([w.cutShort]);
    const none = findingsOf(SOURCE, [], [reading()]);
    expect(none.notes).toEqual([w.none]);
    expect(none.facts).toEqual(["Read on 24 Nov 2026", "0 findings", w.noneToLook]);
  });

  it("says the last reading did not finish, and that what stands is from before it", () => {
    const failed = reading({ id: id(51), outcome: "failed", title: null, added_at: "2026-11-25T05:00:00+00:00" });
    expect(findingsOf(SOURCE, [finding()], [reading(), failed]).notes).toEqual([`${w.lastFailed(w.failures.failed!)} ${w.fromBefore}`]);
    expect(findingsOf(SOURCE, [], [failed]).notes).toEqual([w.lastFailed(w.failures.failed!)]);
    expect(findingsOf(SOURCE, [], [reading({ outcome: "not_kept" })]).notes).toEqual([w.lastFailed(w.errors.keep)]);
    // The facts are the last reading that read the file's.
    expect(findingsOf(SOURCE, [finding()], [reading(), failed]).facts[0]).toBe("Read on 24 Nov 2026");
  });

  it("says a file read as something other than a school's document found nothing", () => {
    expect(findingsOf(SOURCE, [], [reading({ outcome: "not_school_document" })]).notes).toEqual([w.notSchool]);
  });

  it("counts only findings readings of this source, and is not asked for when there are none", () => {
    const view = findingsOf(SOURCE, [], [reading({ reader: "calendar" }), reading({ source_id: id(8) })]);
    expect(view).toEqual({ asked: false, title: null, facts: [], notes: [], standing: [], struck: [] });
  });
});

describe("the case's list", () => {
  it("gives a document read into findings one line, and nothing for a note, a removed source or one never read so", () => {
    const sources = [
      { id: SOURCE, kind: "document", removed_at: null },
      { id: id(8), kind: "photo", removed_at: null },
      { id: id(7), kind: "photo", removed_at: null },
      { id: id(6), kind: "document", removed_at: "2026-11-24T00:00:00+00:00" },
      { id: id(5), kind: "owner_note", removed_at: null },
    ];
    const findings = [
      finding({ id: id(1) }),
      finding({ id: id(2), unsure: "Hard to read." }),
      finding({ id: id(3), struck_at: "2026-11-24T06:00:00+00:00" }),
      finding({ id: id(4), source_id: id(6) }),
    ];
    const readings = [reading(), reading({ id: id(52), source_id: id(8) }), reading({ id: id(53), source_id: id(6) })];
    const lines = findingsLines(sources, findings, readings);
    expect([...lines]).toEqual([
      [SOURCE, "Findings: 2, 1 to look at"],
      [id(8), "Findings: none"],
    ]);
  });

  it("says the last reading did not finish when nothing stands, rather than that it found nothing", () => {
    const sources = [{ id: SOURCE, kind: "document", removed_at: null }];
    const failed = reading({ id: id(51), outcome: "no_key", title: null, added_at: "2026-11-25T05:00:00+00:00" });
    expect(findingsLines(sources, [], [failed]).get(SOURCE)).toBe(w.lineUnfinished);
    // What a reading before it found still stands, and is counted.
    expect(findingsLines(sources, [finding()], [reading(), failed]).get(SOURCE)).toBe("Findings: 1");
    // A file read as no school's document did finish, and found nothing.
    expect(findingsLines(sources, [], [reading({ outcome: "not_school_document" })]).get(SOURCE)).toBe("Findings: none");
  });
});

describe("the words", () => {
  it("never say cover, agent, assistant or AI", () => {
    const all = JSON.stringify(w, (_k, v) => (typeof v === "function" ? v(1, 1) : v));
    expect(all).not.toMatch(/\b(cover|agent|assistant|AI)\b/i);
  });
});
