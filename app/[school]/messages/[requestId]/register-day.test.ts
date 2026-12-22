import { describe, expect, it } from "vitest";
import { opensRegister, registerRequestActions } from "@/lib/requests/cover";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase, type MockResult } from "@/lib/test-utils/supabase-mock";
import { registerWouldOpen } from "./register-day";

/** What a request to take 3-B's attendance on Friday 18 December offers the teacher asked, by the days they work here. */

const FRIDAY = "2026-12-18";
const arun = (answer: MockResult, role: StaffActor["role"] = "teacher") => ({
  supabase: createMockSupabase({ responses: { "staff.select": answer } }) as unknown as StaffActor["supabase"],
  staffId: "staff-arun",
  role,
});
const days = (joined_on: string | null, left_on: string | null = null) => ({ data: { joined_on, left_on }, error: null });
const ALL = { reply: true, accept: true, done: true, decline: true, withdraw: false };

describe("a request to take a Section's attendance, on the page of the teacher asked", () => {
  it("Mr Arun took 3-B's attendance on for Friday, then his joining day moved to Monday: neither the Attendance register button nor Accept and Done show (#1616)", async () => {
    const teacher = await registerWouldOpen(arun(days("2026-12-21")), FRIDAY);
    expect(opensRegister({ takesIt: false, accepted: true, teacher, day: FRIDAY, today: FRIDAY })).toBe(false);
    expect(registerRequestActions(ALL as never, { takesIt: false, teacher })).toEqual({ ...ALL, accept: false, done: false });
  });

  it("it opens to him on his joining day, on his last day, and when no days are recorded; not the day after he left", async () => {
    expect(await registerWouldOpen(arun(days(FRIDAY)), FRIDAY)).toBe(true);
    expect(await registerWouldOpen(arun(days(null, FRIDAY)), FRIDAY)).toBe(true);
    expect(await registerWouldOpen(arun(days(null)), FRIDAY)).toBe(true);
    expect(await registerWouldOpen(arun(days(null, "2026-12-17")), FRIDAY)).toBe(false);
  });

  it("never to someone who isn't a teacher, and a failed read is an error, not a no", async () => {
    expect(await registerWouldOpen(arun(days(null), "office"), FRIDAY)).toBe(false);
    await expect(registerWouldOpen(arun({ data: null, error: { message: "down" } }), FRIDAY)).rejects.toThrow();
  });
});
