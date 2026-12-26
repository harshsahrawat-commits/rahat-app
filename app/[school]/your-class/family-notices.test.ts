// "Your Class" for a Class teacher, with the notices waiting on the
// Section's families (should-have a80, Harsh's option (a), 22 December 2026):
// a notice the principal sent carries a consent form, and Mrs Sharma (teacher;
// Class teacher of 3-A) records a slip returned signed in ink beside the
// family still to sign. Who may record whose slip is paper_form_families()'s
// answer, proven on a real database in the tenant-isolation suite; here the
// page asks for it with the notices it lists, and draws the button where the
// answer says.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { ClassFamilyNotice } from "@/lib/notices/waiting-families";

const { readClassFamilyNotices } = vi.hoisted(() => ({ readClassFamilyNotices: vi.fn() }));
vi.mock("../notices/read", () => ({ readClassFamilyNotices }));
// The slip's form calls Rahat's server and storage only when a person presses Save.
vi.mock("@/app/actions/paper-forms", () => ({ paperSlipLink: vi.fn(), recordPaperForm: vi.fn(), markPaperFormMistake: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

import FamilyNotices from "./FamilyNotices";
import { readClassFamilyNoticesWithSlips } from "./read";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TRIP = id(1);
const SECTION = id(2);
const AARAV = id(11);
const KABIR = id(12);
const MEERA = id(14);

/** The principal's trip notice to the whole school, as it reaches 3-A: Aarav, Kabir and Meera haven't done it. */
const trip: ClassFamilyNotice = {
  id: TRIP,
  title: "Trip to the science museum",
  body: "Sign the consent form by Friday.",
  senderName: "Mrs Rao",
  audienceLabel: "All parents",
  sentAt: "2026-12-14T04:30:00Z",
  dueOn: "2026-12-18",
  urgent: false,
  remindedAt: null,
  families: 30,
  done: 27,
  waiting: [
    { studentId: AARAV, name: "Aarav Test", sectionId: SECTION, sectionLabel: "3-A", onRahat: true },
    { studentId: KABIR, name: "Kabir Test", sectionId: SECTION, sectionLabel: "3-A", onRahat: true },
    { studentId: MEERA, name: "Meera Test", sectionId: SECTION, sectionLabel: "3-A", onRahat: false },
  ],
};

const buttons = (html: string) => [...html.matchAll(/<button[^>]*aria-label="([^"]*)"[^>]*>/g)].map((m) => m[1]);

beforeEach(() => readClassFamilyNotices.mockReset());

describe("Your Class, on a notice the principal sent that carries a consent form", () => {
  it("asks the database whose slips Mrs Sharma may record on the notices it lists, Mrs Rao's included", async () => {
    readClassFamilyNotices.mockResolvedValue([trip]);
    const supabase = createMockSupabase({
      user: { id: id(9) },
      responses: { "rpc.paper_form_families": { data: [{ notice_id: TRIP, student_id: AARAV, signed_on: null }] } },
    });
    const read = await readClassFamilyNoticesWithSlips({ supabase, schoolId: id(3), staffId: id(8), userId: id(9) } as never, SECTION);
    expect(read.notices).toEqual([trip]);
    expect([...read.paper.get(TRIP)!]).toEqual([[AARAV, null]]);
    expect(supabase.callsFor("rpc.paper_form_families")).toContainEqual(expect.objectContaining({ args: [{ p_notices: [TRIP] }] }));
    expect(readClassFamilyNotices).toHaveBeenCalledWith(expect.anything(), SECTION);
  });

  it("draws Signed on paper beside Aarav, who hasn't signed; says Kabir signed on Rahat with a file to come; and offers nothing beside Meera, whose answer is not hers to record", () => {
    const html = renderToStaticMarkup(
      createElement(FamilyNotices, {
        school: "sunrise",
        label: "3-A",
        notices: [trip],
        paper: new Map([[TRIP, new Map([[AARAV, null], [KABIR, "rahat" as const]])]]),
        today: "2026-12-16",
      }),
    );
    expect(buttons(html)).toEqual(["Signed on paper: Aarav Test"]);
    expect(html).toContain("Signed on Rahat; file to come");
    expect(html).not.toContain("Signed on paper; file to come");
  });

  it("draws no Signed on paper at all on a notice whose slips she may not record", () => {
    const html = renderToStaticMarkup(
      createElement(FamilyNotices, { school: "sunrise", label: "3-A", notices: [trip], paper: new Map(), today: "2026-12-16" }),
    );
    expect(buttons(html).filter((b) => b.startsWith("Signed on paper"))).toEqual([]);
    expect(html).toContain("Aarav Test");
  });
});
