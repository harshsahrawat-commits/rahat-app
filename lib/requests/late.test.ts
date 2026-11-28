import { describe, expect, it } from "vitest";
import { isLateWork, LATE_WORK_WORDS, lateWorkLine } from "./late";
import type { RequestRecipient } from "./read";

const to = (kind: RequestRecipient["kind"]) => ({ kind }) as RequestRecipient;
const work = { askerKind: "staff" as const, neededBy: "2026-11-30", closesBy: null, recipient: to("staff"), lastMessageSide: "asker" as const };
const family = { askerKind: "family" as const, neededBy: null, closesBy: null, recipient: to("office"), lastMessageSide: "asker" as const };

describe("isLateWork", () => {
  it("is work a member of staff asked of a person, a department or the office, with a needed-by day, answered or not", () => {
    expect(isLateWork(work)).toBe(true);
    expect(isLateWork({ ...work, recipient: to("department") })).toBe(true);
    expect(isLateWork({ ...work, recipient: to("office") })).toBe(true);
    expect(isLateWork({ ...work, lastMessageSide: "recipient" })).toBe(true);
  });

  it("is a family's message to the office or a department until someone answers it", () => {
    expect(isLateWork(family)).toBe(true);
    expect(isLateWork({ ...family, recipient: to("department") })).toBe(true);
    expect(isLateWork({ ...family, lastMessageSide: "recipient" })).toBe(false);
  });

  it("is not a request with no needed-by day, a substitution request, a family's message to a member of staff, or one to a family", () => {
    expect(isLateWork({ ...work, neededBy: null })).toBe(false);
    expect(isLateWork({ ...work, closesBy: "register" })).toBe(false);
    expect(isLateWork({ ...family, recipient: to("staff") })).toBe(false);
    expect(isLateWork({ ...work, recipient: to("family") })).toBe(false);
    expect(isLateWork({ ...work, recipient: null })).toBe(false);
  });
});

describe("lateWorkLine", () => {
  it("says how long Rahat keeps each kind open, and nothing for the rest", () => {
    expect(lateWorkLine(work)).toBe(LATE_WORK_WORDS.staysOpen);
    expect(lateWorkLine(family)).toBe(LATE_WORK_WORDS.staysOpenTillAnswered);
    expect(lateWorkLine({ ...family, lastMessageSide: "recipient" })).toBeNull();
  });
});
