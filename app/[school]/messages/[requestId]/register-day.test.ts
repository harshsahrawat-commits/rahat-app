import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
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

  it("the days read are Mr Arun's own, not another teacher's", async () => {
    const mrArun = arun(days(null));
    await registerWouldOpen(mrArun, FRIDAY);
    const asked = (mrArun.supabase as unknown as ReturnType<typeof createMockSupabase>).callsFor("staff");
    expect(asked.filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["id", "staff-arun"]]);
  });
});

// The page itself, read as text: vitest here has no DOM (app/[school]/surviving-screens.test.ts explains).
describe("the request's page asks whether the attendance register would open to the teacher", () => {
  const page = readFileSync(fileURLToPath(new URL("./page.tsx", import.meta.url)), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");

  it("Mr Arun joins on Monday: Friday's request asks about Friday, the request's own day, and not only whether he is a teacher (#1616)", () => {
    expect(page).toMatch(/\bteacher: await registerWouldOpen\(actor, r\.aboutOn\),/);
  });

  it("he reads that he doesn't work here that day; someone in the office reads that only a teacher can take it", () => {
    expect(page).toMatch(
      /takesRegisterWhenAsked\(actor\.role\)\s*\?\s*COVER_WORDS\.conversation\.notThatDay\(coverLabel\)\s*:\s*COVER_WORDS\.conversation\.notATeacher\(coverLabel\)/,
    );
  });
});
