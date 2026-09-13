import { describe, it, expect } from "vitest";
import {
  batchSummary,
  fileStatusLine,
  type FileStatus,
} from "./capture-status";

const base: FileStatus = {
  name: "form.jpeg",
  phase: "waiting",
  error: null,
  ocr: "idle",
  details: "idle",
  register: "idle",
};

describe("fileStatusLine — one calm line per file", () => {
  it("a queued file is waiting", () => {
    expect(fileStatusLine(base)).toBe("Waiting.");
  });

  it("an in-flight file is saving", () => {
    expect(fileStatusLine({ ...base, phase: "working" })).toBe("Saving…");
  });

  it("a deduped file is already on file", () => {
    expect(fileStatusLine({ ...base, phase: "deduped" })).toBe("Already on file.");
  });

  it("a failed file carries its own error message", () => {
    expect(
      fileStatusLine({ ...base, phase: "error", error: "The upload didn't finish." }),
    ).toBe("The upload didn't finish.");
  });

  it("a stored file progresses through the background steps", () => {
    const stored = { ...base, phase: "stored" as const };
    expect(fileStatusLine(stored)).toBe("Saved.");
    expect(fileStatusLine({ ...stored, ocr: "reading" })).toBe("Saved. Reading the document…");
    expect(fileStatusLine({ ...stored, ocr: "ready" })).toBe("Saved. Ready to search.");
    expect(fileStatusLine({ ...stored, ocr: "later" })).toBe(
      "Saved. We'll make its contents searchable shortly.",
    );
    expect(fileStatusLine({ ...stored, ocr: "ready", details: "reading" })).toBe(
      "Saved. Reading the details…",
    );
    expect(fileStatusLine({ ...stored, ocr: "ready", details: "ready" })).toBe(
      "Saved. Details ready to check.",
    );
    expect(fileStatusLine({ ...stored, ocr: "ready", details: "later" })).toBe(
      "Saved. We'll pull the details shortly.",
    );
  });

  it("the register outcome is the most specific news and wins the line", () => {
    const done = {
      ...base,
      phase: "stored" as const,
      ocr: "ready" as const,
      details: "ready" as const,
    };
    expect(fileStatusLine({ ...done, register: "checking" })).toBe(
      "Saved. Checking the register…",
    );
    expect(fileStatusLine({ ...done, register: "committed" })).toBe(
      "Saved. Added to the register.",
    );
    expect(fileStatusLine({ ...done, register: "attached" })).toBe(
      "Saved. Matched to a student already on the register.",
    );
    expect(fileStatusLine({ ...done, register: "queued" })).toBe(
      "Saved. Needs a look — sent to the office.",
    );
    // An identity form whose register check didn't conclude says so honestly —
    // "ready to check" would imply someone has it in hand when nothing does.
    expect(fileStatusLine({ ...done, register: "later" })).toBe(
      "Saved. We'll finish checking it shortly.",
    );
    // A quiet outcome (non-identity doc, already handled) falls back to the
    // details line — never an error on a successful save.
    expect(fileStatusLine({ ...done, register: "silent" })).toBe(
      "Saved. Details ready to check.",
    );
  });
});

describe("batchSummary — the line above the list", () => {
  const stored = { ...base, phase: "stored" as const };
  const deduped = { ...base, phase: "deduped" as const };
  const failed = { ...base, phase: "error" as const, error: "x" };

  it("counts progress while files are still moving", () => {
    expect(batchSummary([stored, { ...base, phase: "working" }, base])).toBe(
      "Saving 2 of 3…",
    );
  });

  it("celebrates quietly when everything saved", () => {
    expect(batchSummary([stored, stored, stored])).toBe("3 saved.");
  });

  it("splits out duplicates", () => {
    expect(batchSummary([stored, deduped])).toBe("1 saved, 1 already on file.");
  });

  it("owns up to failures without alarm", () => {
    expect(batchSummary([stored, failed])).toBe("1 saved, 1 didn't save — try those again.");
    expect(batchSummary([stored, deduped, failed])).toBe(
      "1 saved, 1 already on file, 1 didn't save — try those again.",
    );
  });

  it("handles the single-file batch the way the old screen did", () => {
    expect(batchSummary([stored])).toBe("1 saved.");
    expect(batchSummary([deduped])).toBe("0 saved, 1 already on file.");
  });
});
