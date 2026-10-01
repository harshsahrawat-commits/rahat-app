import { describe, it, expect } from "vitest";
import { DOUBT_REASONS } from "@/lib/ingestion/triage";
import {
  CHECK_AGAINST_SCAN,
  fieldLabel,
  reasonLine,
  queueCount,
  queueTotal,
  retryOutcomeLine,
} from "./task-copy";

describe("reasonLine — one calm line per doubt (brand: sentence case, no alarm)", () => {
  it("covers every doubt class in the vocabulary", () => {
    for (const reason of DOUBT_REASONS) {
      const line = reasonLine(reason);
      expect(line, reason).toBeTruthy();
      expect(line.endsWith(".") , reason).toBe(true);
      expect(line).not.toMatch(/!/);
      expect(line).not.toMatch(/error/i);
    }
  });

  it("says what the doubt is in plain language", () => {
    expect(reasonLine("ungrounded_field")).toBe(
      "This doesn't match what's written on the form — check the scan.",
    );
    expect(reasonLine("no_key")).toBe("No admission number on the form.");
    expect(reasonLine("multiple_match")).toBe(
      "Two students already share this admission number.",
    );
    expect(reasonLine("name_contradiction")).toBe(
      "The admission number belongs to a student with a different name.",
    );
    expect(reasonLine("weak_name_match")).toBe(
      "The number matched a student, but only an initial of the name lines up — please confirm it's the same child.",
    );
    expect(reasonLine("dob_contradiction")).toBe(
      "The date of birth doesn't match that student's record.",
    );
    expect(reasonLine("division_ambiguous")).toBe("A new child for the register: choose below where they join.");
    expect(reasonLine("out_of_authority")).toBe(
      "Checked and ready — adding students needs the office.",
    );
    expect(reasonLine("register_conflict")).toBe(
      "This admission number is already on the register.",
    );
  });

  it("an unknown reason still gets a safe line (doubts are never invisible)", () => {
    expect(reasonLine("some_future_reason")).toBe("Take a look at this document.");
  });
});

describe("fieldLabel — plain names for the extracted fields", () => {
  it("labels every extracted field", () => {
    expect(fieldLabel("full_name")).toBe("Name");
    expect(fieldLabel("date_of_birth")).toBe("Date of birth");
    expect(fieldLabel("admission_no")).toBe("Admission number");
    expect(fieldLabel("father_name")).toBe("Father's name");
    expect(fieldLabel("mother_name")).toBe("Mother's name");
    expect(fieldLabel("father_mobile")).toBe("Father's mobile");
    expect(fieldLabel("mother_mobile")).toBe("Mother's mobile");
  });
});

describe("CHECK_AGAINST_SCAN — the line under an undoubted, editable field", () => {
  it("invites a check without raising an alarm", () => {
    expect(CHECK_AGAINST_SCAN).toBe(
      "Check this against the scan — correct it if it was read wrong.",
    );
    expect(CHECK_AGAINST_SCAN).not.toMatch(/!/);
    expect(CHECK_AGAINST_SCAN).not.toMatch(/error/i);
  });
});

describe("queueCount — the line under the heading", () => {
  it("counts calmly", () => {
    expect(queueCount(0)).toBe("Nothing needs a look right now.");
    expect(queueCount(1)).toBe("1 document needs a look.");
    expect(queueCount(4)).toBe("4 documents need a look.");
  });
});

describe("queueTotal — the headline can never contradict the page", () => {
  const review = (...documentIds: string[]) => documentIds.map((documentId) => ({ documentId }));

  it("counts every visible section, not just the doubt groups", () => {
    expect(queueTotal({ groups: 2, reviewItems: review("a", "b", "c"), unfinished: 4 })).toBe(9);
  });

  it("counts unfinished checks — the section the headline used to ignore", () => {
    // The bug: with no groups and nothing to double-check, the page said
    // "nothing needs a look" directly above a list of unfinished checks.
    const total = queueTotal({ groups: 0, reviewItems: [], unfinished: 2 });
    expect(total).toBe(2);
    expect(queueCount(total)).toBe("2 documents need a look.");
  });

  it("counts committed forms waiting to be double-checked", () => {
    const total = queueTotal({ groups: 0, reviewItems: review("d1"), unfinished: 0 });
    expect(total).toBe(1);
    expect(queueCount(total)).toBe("1 document needs a look.");
  });

  it("counts one document once, however many doubts it raised", () => {
    // Crop-fidelity opens one review row per mismatched field. Counting rows
    // would announce "2 documents" above a list holding a single form — the
    // same lying headline, one layer down.
    const total = queueTotal({ groups: 1, reviewItems: review("d1", "d1"), unfinished: 0 });
    expect(total).toBe(2);
    expect(queueCount(total)).toBe("2 documents need a look.");
  });

  it("still counts distinct review documents separately", () => {
    expect(queueTotal({ groups: 0, reviewItems: review("d1", "d1", "d2"), unfinished: 0 })).toBe(2);
  });

  it("says nothing needs a look ONLY when every section is empty", () => {
    expect(queueCount(queueTotal({ groups: 0, reviewItems: [], unfinished: 0 }))).toBe(
      "Nothing needs a look right now.",
    );
    // Any one populated section must move the headline off "nothing" — the same
    // condition that shows the "all caught up" empty state.
    for (const counts of [
      { groups: 1, reviewItems: [], unfinished: 0 },
      { groups: 0, reviewItems: review("d1"), unfinished: 0 },
      { groups: 0, reviewItems: [], unfinished: 1 },
    ]) {
      expect(queueTotal(counts), JSON.stringify(counts)).toBeGreaterThan(0);
      expect(queueCount(queueTotal(counts))).not.toBe("Nothing needs a look right now.");
    }
  });
});

describe("documents Rahat couldn't read (issue #107)", () => {
  it("count towards the headline, so it never says 'nothing needs a look' above them", () => {
    const total = queueTotal({ groups: 0, reviewItems: [], unfinished: 0, unread: 2 });
    expect(total).toBe(2);
    expect(queueCount(total)).toBe("2 documents need a look.");
  });

  it("say plainly what 'Try again' did", () => {
    expect(retryOutcomeLine("committed")).toBe("Read and added to the register.");
    expect(retryOutcomeLine("attached")).toBe("Read and matched to a student.");
    expect(retryOutcomeLine("queued")).toBe("Read. It needs a look — it's in the list above.");
    expect(retryOutcomeLine("not-a-form")).toBe(
      "Read again: it still doesn't look like an admission or ID-card form.",
    );
    expect(retryOutcomeLine(undefined)).toBe("Read and saved.");
  });
});
