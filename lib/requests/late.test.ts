import { describe, expect, it } from "vitest";
import { isDatedWork } from "./late";
import type { RequestRecipient } from "./read";

const to = (kind: RequestRecipient["kind"]) => ({ kind }) as RequestRecipient;
const work = { askerKind: "staff" as const, neededBy: "2026-11-30", closesBy: null, recipient: to("staff") };

describe("isDatedWork", () => {
  it("is work a member of staff asked of a person, a department or the office, with a needed-by day", () => {
    expect(isDatedWork(work)).toBe(true);
    expect(isDatedWork({ ...work, recipient: to("department") })).toBe(true);
    expect(isDatedWork({ ...work, recipient: to("office") })).toBe(true);
  });

  it("is not a request with no needed-by day, a substitution request, anything a family asked, or one to a family", () => {
    expect(isDatedWork({ ...work, neededBy: null })).toBe(false);
    expect(isDatedWork({ ...work, closesBy: "register" })).toBe(false);
    expect(isDatedWork({ ...work, askerKind: "family" })).toBe(false);
    expect(isDatedWork({ ...work, recipient: to("family") })).toBe(false);
    expect(isDatedWork({ ...work, recipient: null })).toBe(false);
  });
});
