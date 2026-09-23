import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  batchSummary,
  COULDNT_READ,
  fileStatusLine,
  type BackgroundPhase,
  type FileStatus,
  type RegisterPhase,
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
    // Read, with nothing promised: Rahat has no search (issue #107).
    expect(fileStatusLine({ ...stored, ocr: "ready" })).toBe("Saved.");
    expect(fileStatusLine({ ...stored, ocr: "ready", details: "reading" })).toBe(
      "Saved. Reading the details…",
    );
    expect(fileStatusLine({ ...stored, ocr: "ready", details: "ready" })).toBe("Saved.");
  });

  it("a step that failed says so, and says who can try again, and where (issue #107)", () => {
    const stored = { ...base, phase: "stored" as const };
    expect(COULDNT_READ).toBe(
      "Saved. We couldn't read it this time; the office can try again from Tasks.",
    );
    expect(fileStatusLine({ ...stored, ocr: "later" })).toBe(COULDNT_READ);
    expect(fileStatusLine({ ...stored, ocr: "ready", details: "later" })).toBe(COULDNT_READ);
  });

  it("promises nothing that nothing does: no 'shortly', no search, no one 'checking'", () => {
    const phases: BackgroundPhase[] = ["idle", "reading", "ready", "later"];
    const registers: RegisterPhase[] = ["idle", "checking", "committed", "attached", "queued", "later", "not-a-form", "silent"];
    for (const ocr of phases) {
      for (const details of phases) {
        for (const register of registers) {
          const line = fileStatusLine({ ...base, phase: "stored", ocr, details, register });
          expect(line, `${ocr}/${details}/${register}`).not.toMatch(/shortly|search|ready to check/i);
        }
      }
    }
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
    // An identity form whose register check didn't conclude says so honestly,
    // and says the office can run it again ("Unfinished checks" in Tasks).
    expect(fileStatusLine({ ...done, register: "later" })).toBe(
      "Saved. We couldn't finish checking it this time; the office can try again from Tasks.",
    );
    // Read, but not an admission or ID-card form: it goes no further, and
    // Tasks lists it (issue #107).
    expect(fileStatusLine({ ...done, register: "not-a-form" })).toBe(
      "Saved. It doesn't look like an admission or ID-card form, so it wasn't added to the register. The office can see it in Tasks.",
    );
    // A quiet outcome (already handled) is just "Saved." — never an error on a
    // successful save, and no promise.
    expect(fileStatusLine({ ...done, register: "silent" })).toBe("Saved.");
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

// SOURCE SCAN (see app/sign-up/page.test.ts): the client component that sets
// the phases. Vitest here has no DOM.
describe("CaptureClient — a document that is not a form", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const code = readFileSync(path.join(here, "CaptureClient.tsx"), "utf8");

  it("says so, and stops before the register check", () => {
    expect(code).toMatch(
      /if \(details === "ready" && documentType === "other"\) \{\s*patch\(index, \{ register: "not-a-form" \}\);\s*return;/,
    );
  });
});
