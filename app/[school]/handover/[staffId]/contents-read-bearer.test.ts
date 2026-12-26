import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * The handover PDF (app/api/handover/[staffId]/pdf) is also asked for with a bearer token, where the request carries
 * no sign-in cookie. Every read of a Class teacher part must then go through the caller's own client: a read through
 * the request's cookies would go out signed out, be refused, and the PDF would fail. Here the cookie client throws,
 * and the part is read with the Section and calendar reads it shares with other screens left real, so a shared read
 * that reaches for the cookies fails this test. contents-read.test.ts covers what the part says.
 */

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    throw new Error("read through the request's cookies on a bearer-token request");
  },
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { contentsViewer, readClassPart, readClassTeacherPart, readDepartmentPart } from "./contents-read";
import type { StaffActor } from "@/lib/school/staff-actor";

const SIXB = "section-6b";
const GUPTA = "staff-gupta";

describe("a handover asked for with a bearer token", () => {
  it("reads 6-B through Ms Kapoor's own client and never through the request's cookies", async () => {
    const supabase = createMockSupabase({
      responses: {
        "sections.select": { data: { id: SIXB, name: "B", session_id: "s", class_levels: { id: "class-6", name: "Class 6", short_name: "6" } }, error: null },
      },
    });
    const kapoor = { supabase, schoolId: "school", slug: "ngps", staffId: "staff-kapoor", role: "teacher", fullName: "", codes: [], userId: "user-kapoor" } as unknown as StaffActor;
    const items = await readClassTeacherPart(contentsViewer(kapoor, GUPTA), "ngps", SIXB, "2027-01-04", GUPTA);
    expect(items.length).toBeGreaterThan(0);
    expect(supabase.callsFor("calendar_days").length).toBeGreaterThan(0);
  });

  it("reads Mrs Gupta's Hindi 6-A class part and her Finance department part through Ms Kapoor's own client too", async () => {
    const kapoor = { supabase: createMockSupabase(), schoolId: "school", slug: "ngps", staffId: "staff-kapoor", role: "teacher", fullName: "", codes: [], userId: "user-kapoor" } as unknown as StaffActor;
    const viewer = contentsViewer(kapoor, GUPTA);
    const group = { id: "g6a", sessionId: "s", subjectId: "subject-hindi", subject: "Hindi", label: "Hindi, 6-A", classLevelIds: [], sections: [], place: 0 };
    expect((await readClassPart(viewer, "ngps", group as never, "2027-01-04", GUPTA)).length).toBeGreaterThan(0);
    expect((await readDepartmentPart(viewer, "ngps", { part: "head", ref: "dept-finance", deptId: null }, "2026-12-22")).length).toBeGreaterThan(0);
  });
});
