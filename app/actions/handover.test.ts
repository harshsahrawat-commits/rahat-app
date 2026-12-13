import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * A leaver's handover note (writeHandoverNote), with Supabase and "who is asking" mocked. Whether she may write it
 * is write_handover_note()'s answer, proven in the tenant-isolation suite; here: what the action sends it.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { writeHandoverNote } from "./handover";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const GUPTA = id(2);
const SECTION_6B = id(3);

function setup() {
  const supabase = createMockSupabase({ user: { id: "user-gupta" }, responses: {} });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "ngps", staffId: GUPTA, role: "teacher", fullName: "Sunita Gupta", codes: [] } });
  return supabase;
}
const sentBody = (supabase: ReturnType<typeof setup>) => (supabase.callsFor("rpc.write_handover_note")[0]?.args[0] as { p_body: string } | undefined)?.p_body;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Mrs Gupta saves a handover note", () => {
  it("of only blank lines, and the database is sent an empty note, which clears it", async () => {
    const supabase = setup();
    expect(await writeHandoverNote("ngps", { part: "class_teacher", ref: SECTION_6B, body: "\n\n  \n" })).toEqual({ ok: true });
    expect(sentBody(supabase)).toBe("");
  });

  it("with spaces and blank lines around it, and the database is sent the note alone", async () => {
    const supabase = setup();
    expect(await writeHandoverNote("ngps", { part: "class_teacher", ref: SECTION_6B, body: "\n  Answer sheets are in the cupboard \n\n" })).toEqual({ ok: true });
    expect(sentBody(supabase)).toBe("Answer sheets are in the cupboard");
  });
});
