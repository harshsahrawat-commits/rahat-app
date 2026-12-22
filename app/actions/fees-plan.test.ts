import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Marking which fee heads count for income tax on the Fee plan page
 * (docs/fees.md, part 9), with Supabase stood in for. Who may change a head
 * is the database's write rule, proven on a real database in
 * supabase/rls.integration.test.ts. The check number is the fee certificate
 * plan's.
 */

const SCHOOL = "school-1";
const TUITION = "11111111-1111-4111-8111-111111111111";
const TRANSPORT = "22222222-2222-4222-8222-222222222222";
const EXAM = "44444444-4444-4444-8444-444444444444";

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { markFeesForTax } from "./fees-plan";

function form(fields: [string, string][]): FormData {
  const f = new FormData();
  for (const [k, v] of fields) f.append(k, v);
  return f;
}

type Update = { counts: boolean; school: string | null; heads: string[] };

/** Mr Arun signed in; every update he sends is kept, and answers with the heads it was asked to change unless told otherwise. */
function arun(answer: (u: Update) => { data: unknown; error: unknown } = (u) => ({ data: u.heads.map((id) => ({ id })), error: null })) {
  const updates: Update[] = [];
  const from = vi.fn((table: string) => {
    if (table !== "fee_heads") throw new Error(`not stood in: ${table}`);
    return {
      update: (row: { counts_for_tax: boolean }) => {
        const sent: Update = { counts: row.counts_for_tax, school: null, heads: [] };
        const q = {
          eq: (column: string, value: string) => {
            if (column === "school_id") sent.school = value;
            return q;
          },
          in: (_column: string, ids: string[]) => {
            sent.heads = ids;
            return q;
          },
          select: async () => {
            updates.push(sent);
            return answer(sent);
          },
        };
        return q;
      },
    };
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase: { from }, schoolId: SCHOOL, userId: "user-arun", staffId: "staff-arun", role: "teacher" } });
  return { updates };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Mr Arun (Accounts; keeps fees) marks which fees count for income tax", () => {
  it("check 2: he marks Tuition as Counts and Transport as Not counted, at his own school, and nothing is saved for Exam, which he left unmarked", async () => {
    const { updates } = arun();
    const to = await markFeesForTax("dev-school", form([[`head-${TUITION}`, "yes"], [`head-${TRANSPORT}`, "no"]]));
    expect(updates).toEqual([
      { counts: true, school: SCHOOL, heads: [TUITION] },
      { counts: false, school: SCHOOL, heads: [TRANSPORT] },
    ]);
    expect(JSON.stringify(updates)).not.toContain(EXAM);
    expect(to).toMatch(/^\/dev-school\/fees\/plan\?tax_saved=1&n=[^#]+#tax$/);
  });

  it("pressing Save with nothing chosen saves nothing and says to choose", async () => {
    const { updates } = arun();
    expect(await markFeesForTax("dev-school", form([]))).toContain("tax_error=tax_none");
    expect(updates).toEqual([]);
  });

  it("an answer that is neither, or a head that isn't one, is never saved", async () => {
    const { updates } = arun();
    expect(await markFeesForTax("dev-school", form([[`head-${TUITION}`, "maybe"], ["head-1", "yes"]]))).toContain("tax_error=tax_none");
    expect(updates).toEqual([]);
  });

  it("someone the database lets change nothing (Mrs Iyer, teacher, who keeps no fees) is told so, never that it was saved", async () => {
    arun(() => ({ data: [], error: null }));
    expect(await markFeesForTax("dev-school", form([[`head-${TUITION}`, "yes"]]))).toContain("tax_error=not_yours");
  });

  it("a colleague takes Transport off the plan while Mr Arun's save runs: he is told to try again, never that it was saved", async () => {
    arun((u) => ({ data: u.heads.filter((id) => id !== TRANSPORT).map((id) => ({ id })), error: null }));
    const to = await markFeesForTax("dev-school", form([[`head-${TUITION}`, "yes"], [`head-${TRANSPORT}`, "yes"]]));
    expect(to).toContain("tax_error=try_again");
    expect(to).not.toContain("tax_saved");
  });

  it("a colleague marked Transport as Not counted since Mr Arun opened the page: his Save changes only Exam, the one he changed", async () => {
    const { updates } = arun();
    const to = await markFeesForTax(
      "dev-school",
      form([
        [`was-${TUITION}`, "yes"], [`head-${TUITION}`, "yes"],
        [`was-${TRANSPORT}`, "yes"], [`head-${TRANSPORT}`, "yes"],
        [`was-${EXAM}`, ""], [`head-${EXAM}`, "no"],
      ]),
    );
    expect(updates).toEqual([{ counts: false, school: SCHOOL, heads: [EXAM] }]);
    expect(to).toContain("tax_saved=1");
  });

  it("Save with every answer as it was saves nothing again, and says saved", async () => {
    const { updates } = arun();
    expect(await markFeesForTax("dev-school", form([[`was-${TUITION}`, "yes"], [`head-${TUITION}`, "yes"]]))).toContain("tax_saved=1");
    expect(updates).toEqual([]);
  });

  it("a save the database fails says to try again", async () => {
    arun(() => ({ data: null, error: { code: "XX000", message: "down" } }));
    expect(await markFeesForTax("dev-school", form([[`head-${TUITION}`, "yes"]]))).toContain("tax_error=try_again");
  });

  it("signed out, he is asked to sign in, and nothing is saved", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await markFeesForTax("dev-school", form([[`head-${TUITION}`, "yes"]]))).toContain("tax_error=sign_in");
  });
});
