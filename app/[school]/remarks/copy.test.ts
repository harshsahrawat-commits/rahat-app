import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REMARKS_COPY, siblingFromRow } from "./copy";

describe("REMARKS_COPY's shared days", () => {
  // 20:00 UTC on the 20th is 1:30 am on the 21st in India, the day the Class
  // teacher pressed Share.
  const late = "2026-11-20T20:00:00Z";

  it("dates a shared remark in the panel by the day in India", () => {
    expect(REMARKS_COPY.about.sharedOn(late)).toBe("Shared 21 Nov 2026");
  });

  it("dates a meeting's remarks on the child's page by the day in India", () => {
    expect(REMARKS_COPY.child.sharedOn(late)).toBe("Shared after the meeting, 21 Nov 2026");
  });
});

describe("Aarav's brothers and sisters in the panel (Harsh, 8 December 2026, #1250)", () => {
  const riya = { name: "Riya Sharma", label: null, leftOn: null, reason: null };

  it("heads the list 'Brothers and sisters', since one who left is listed too, never 'at school'", () => {
    expect(REMARKS_COPY.about.family).toBe("Brothers and sisters");
  });

  it("Riya, who passed Class XII and left on 31 March 2026, reads with her last day and that reason", () => {
    expect(REMARKS_COPY.about.sibling({ ...riya, leftOn: "2026-03-31", reason: "Passed Class XII" })).toBe(
      "Riya Sharma, left on 31 Mar 2026: Passed Class XII",
    );
  });

  it("had she moved to another school on 7 December 2026, that is the reason shown", () => {
    expect(REMARKS_COPY.about.sibling({ ...riya, leftOn: "2026-12-07", reason: "Transferred to another school" })).toBe(
      "Riya Sharma, left on 7 Dec 2026: Transferred to another school",
    );
  });

  it("a sister at school reads with her Class today, as before", () => {
    expect(REMARKS_COPY.about.sibling({ ...riya, label: "6-B" })).toBe("Riya Sharma, 6-B");
  });

  it("Riya's row from the database, with her last day and reason, reaches the panel as her line", () => {
    const row = { full_name: "Riya Sharma", class_label: null, left_on: "2026-03-31", leaving_reason: "Passed Class XII" };
    expect(REMARKS_COPY.about.sibling(siblingFromRow(row))).toBe("Riya Sharma, left on 31 Mar 2026: Passed Class XII");
    expect(REMARKS_COPY.about.sibling(siblingFromRow({ ...row, class_label: "7-A", left_on: null, leaving_reason: null }))).toBe("Riya Sharma, 7-A");
  });

  it("Aarav's panel reads every brother and sister the database lists the same way, so none loses a last day or reason on the way", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(path.join(here, "read.ts"), "utf8");
    expect(src).toMatch(/siblings: \(readData\(siblingsRes\) \?\? \[\]\)\.map\(siblingFromRow\)/);
  });
});
