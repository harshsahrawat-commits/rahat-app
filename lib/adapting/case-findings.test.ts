// A school's own document or photo read into findings for its case file
// (case-findings.ts): which files the general reader takes; the rows a new
// reading adds, within the case's limits, never bringing back beside a
// correction the words it corrected; the earlier findings a new reading
// strikes out, never one the team corrected; a correction, checked.

import { describe, expect, it } from "vitest";
import { UPLOAD_MAX_BYTES } from "@/lib/documents/rules";
import { WORD_TYPE } from "@/lib/documents/reading/kinds";
import {
  cleanCorrection,
  comparable,
  findingRows,
  findingsMisfit,
  findingsToStrike,
  MAX_PHOTOS,
  SENTENCE_MAX,
  UNSURE_MAX,
  WORDS_CUT,
  WORDS_MAX,
  type FindingRead,
  type ReadFinding,
} from "./case-findings";

const f = (contentType: string, sizeBytes = 1000) => ({ contentType, sizeBytes });
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const read = (over: Partial<ReadFinding> = {}): ReadFinding => ({ page: 2, kind: "written_policy", sentence: "Fees are due by the 10th of each month.", words: "Fees are payable by the 10th", unsure: null, ...over });
const kept = (over: Partial<FindingRead> = {}): FindingRead => ({
  id: id(1),
  source_id: id(9),
  page: 2,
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

describe("the files the general reader takes", () => {
  it("takes one PDF, one Word file or one text file", () => {
    expect(findingsMisfit([f("application/pdf")])).toBeNull();
    expect(findingsMisfit([f(WORD_TYPE)])).toBeNull();
    expect(findingsMisfit([f("text/plain")])).toBeNull();
  });

  it("takes one to twenty photos as the pages of one document, and no more", () => {
    expect(findingsMisfit([f("image/jpeg")])).toBeNull();
    expect(findingsMisfit([f("image/jpeg"), f("image/png"), f("image/webp")])).toBeNull();
    expect(findingsMisfit(Array.from({ length: MAX_PHOTOS }, () => f("image/jpeg")))).toBeNull();
    expect(findingsMisfit(Array.from({ length: MAX_PHOTOS + 1 }, () => f("image/jpeg")))).toBe("pages");
  });

  it("refuses sheets, slides and the old Word format, files over the case's limit, and a document with others beside it", () => {
    expect(findingsMisfit([f("text/csv")])).toBe("type");
    expect(findingsMisfit([f("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")])).toBe("type");
    expect(findingsMisfit([f("application/msword")])).toBe("type");
    expect(findingsMisfit([f("application/pdf", UPLOAD_MAX_BYTES + 1)])).toBe("size");
    expect(findingsMisfit([f("image/jpeg"), f("image/jpeg", UPLOAD_MAX_BYTES + 1)])).toBe("size");
    expect(findingsMisfit([f("application/pdf"), f("image/jpeg")])).toBe("several");
    expect(findingsMisfit([f("application/pdf"), f("application/pdf")])).toBe("several");
    expect(findingsMisfit([])).toBe("none");
  });
});

describe("words compared as a reader compares them", () => {
  it("takes one kind of space, quotes and dashes alike, in any case", () => {
    expect(comparable("  The  Principal’s “sign-off” – today ")).toBe(comparable("the principal's \"sign-off\" - TODAY"));
  });
});

describe("the rows a new reading adds", () => {
  it("adds each finding as the reader gave it, in the document's order", () => {
    const findings = [read(), read({ page: 3, kind: "practice", sentence: "The Class teacher marks attendance before the first period.", words: "", unsure: "Rahat gave none of the document's words for this." })];
    expect(findingRows(findings, [])).toEqual({ rows: findings, repeated: 0 });
  });

  it("leaves out a finding that says again what the team corrected, on the same page, however it is spaced or quoted", () => {
    const corrected = kept({ sentence: "Fees are due by the 15th of each month.", corrected_at: "2026-11-24T06:00:00+00:00" });
    const again = read({ sentence: "fees are due by  the 10th of each month." });
    expect(findingRows([again, read({ page: 3 })], [corrected])).toEqual({ rows: [read({ page: 3 })], repeated: 1 });
  });

  it("adds it again when the corrected finding was struck out, or was never corrected", () => {
    const struck = kept({ corrected_at: "2026-11-24T06:00:00+00:00", struck_at: "2026-11-24T07:00:00+00:00" });
    expect(findingRows([read()], [struck]).rows).toHaveLength(1);
    expect(findingRows([read()], [kept()]).rows).toHaveLength(1);
  });

  it("keeps a finding within the case's limits, and says when the document's words had to be cut", () => {
    const [row] = findingRows([read({ sentence: "a".repeat(SENTENCE_MAX + 50), words: "b".repeat(WORDS_MAX + 50), unsure: "Hard to read." })], []).rows;
    expect(row!.sentence).toHaveLength(SENTENCE_MAX);
    expect(row!.sentence.endsWith("…")).toBe(true);
    expect(row!.words).toHaveLength(WORDS_MAX);
    expect(row!.unsure).toBe(`Hard to read. ${WORDS_CUT}`);
    const [long] = findingRows([read({ unsure: "c".repeat(UNSURE_MAX + 1) })], []).rows;
    expect(long!.unsure).toHaveLength(UNSURE_MAX);
  });
});

describe("the findings a new reading strikes out", () => {
  it("strikes out the standing findings nobody corrected, and keeps the corrected ones and those already struck", () => {
    const earlier = [
      kept({ id: id(1) }),
      kept({ id: id(2), corrected_at: "2026-11-24T06:00:00+00:00" }),
      kept({ id: id(3), struck_at: "2026-11-24T06:00:00+00:00" }),
      kept({ id: id(4), unsure: "Hard to read." }),
    ];
    expect(findingsToStrike(earlier)).toEqual([id(1), id(4)]);
  });
});

describe("a correction the team types", () => {
  it("takes one sentence with its spaces tidied, and one of the four kinds", () => {
    expect(cleanCorrection({ sentence: "  Half-day leave needs\nthe principal's sign-off. ", kind: "practice" })).toEqual({ ok: true, sentence: "Half-day leave needs the principal's sign-off.", kind: "practice" });
  });

  it("refuses an empty sentence, one too long, and a kind that is not one of the four", () => {
    expect(cleanCorrection({ sentence: "   ", kind: "practice" })).toEqual({ ok: false, problem: "sentence" });
    expect(cleanCorrection({ sentence: 4, kind: "practice" })).toEqual({ ok: false, problem: "sentence" });
    expect(cleanCorrection({ sentence: "a".repeat(SENTENCE_MAX + 1), kind: "practice" })).toEqual({ ok: false, problem: "sentenceLong" });
    expect(cleanCorrection({ sentence: "Fine.", kind: "rule" })).toEqual({ ok: false, problem: "kind" });
  });
});
