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

type Answers = { data: { id: string; counts_for_tax: boolean | null }[] | null; error: unknown };

/**
 * Mr Arun signed in; every update he sends is kept, and answers with the heads
 * it was asked to change unless told otherwise. `now` is what the plan holds
 * for the heads he left alone, and `keepsFees` whether the database lets him
 * keep fees here, or null when it doesn't answer.
 */
function arun(
  answer: (u: Update) => { data: unknown; error: unknown } = (u) => ({ data: u.heads.map((id) => ({ id })), error: null }),
  { now = { data: [], error: null }, keepsFees = true }: { now?: Answers; keepsFees?: boolean | null } = {},
) {
  const updates: Update[] = [];
  const asked: { school: string | null; heads: string[] }[] = [];
  const from = vi.fn((table: string) => {
    if (table !== "fee_heads") throw new Error(`not stood in: ${table}`);
    return {
      select: () => {
        const sent = { school: null as string | null, heads: [] as string[] };
        const q = {
          eq: (column: string, value: string) => {
            if (column === "school_id") sent.school = value;
            return q;
          },
          in: async (_column: string, ids: string[]) => {
            sent.heads = ids;
            asked.push(sent);
            return now;
          },
        };
        return q;
      },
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
  const rpc = async (name: string) => {
    if (name !== "schools_i_keep_fees") throw new Error(`not stood in: ${name}`);
    return keepsFees === null ? { data: null, error: { message: "down" } } : { data: keepsFees ? [SCHOOL] : [], error: null };
  };
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase: { from, rpc }, schoolId: SCHOOL, userId: "user-arun", staffId: "staff-arun", role: "teacher" } });
  return { updates, asked };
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
    arun(() => ({ data: [], error: null }), { keepsFees: false });
    expect(await markFeesForTax("dev-school", form([[`head-${TUITION}`, "yes"]]))).toContain("tax_error=not_yours");
  });

  it("a colleague takes Exam off the plan and Mr Arun marks only Exam: he is told to try again, never that he keeps no fees", async () => {
    arun(() => ({ data: [], error: null }));
    expect(await markFeesForTax("dev-school", form([[`was-${EXAM}`, ""], [`head-${EXAM}`, "no"]]))).toContain("tax_error=try_again");
    // Nor when who keeps fees can't be read just then.
    arun(() => ({ data: [], error: null }), { keepsFees: null });
    expect(await markFeesForTax("dev-school", form([[`head-${EXAM}`, "no"]]))).toContain("tax_error=try_again");
  });

  it("a colleague takes Transport off the plan while Mr Arun's save runs: he is told to try again, never that it was saved", async () => {
    arun((u) => ({ data: u.heads.filter((id) => id !== TRANSPORT).map((id) => ({ id })), error: null }));
    const to = await markFeesForTax("dev-school", form([[`head-${TUITION}`, "yes"], [`head-${TRANSPORT}`, "yes"]]));
    expect(to).toContain("tax_error=try_again");
    expect(to).not.toContain("tax_saved");
  });

  it("a colleague marked Transport as Not counted since Mr Arun opened the page: his Save changes only Exam, the one he changed", async () => {
    const { updates, asked } = arun(undefined, {
      now: { data: [{ id: TUITION, counts_for_tax: true }, { id: TRANSPORT, counts_for_tax: false }], error: null },
    });
    const to = await markFeesForTax(
      "dev-school",
      form([
        [`was-${TUITION}`, "yes"], [`head-${TUITION}`, "yes"],
        [`was-${TRANSPORT}`, "yes"], [`head-${TRANSPORT}`, "yes"],
        [`was-${EXAM}`, ""], [`head-${EXAM}`, "no"],
      ]),
    );
    expect(updates).toEqual([{ counts: false, school: SCHOOL, heads: [EXAM] }]);
    // And he is told an answer moved, so he looks at Transport (#1662).
    expect(asked).toEqual([{ school: SCHOOL, heads: [TUITION, TRANSPORT] }]);
    expect(to).toContain("tax_saved=moved");
  });

  it("Transport and Exam were both unmarked, and a colleague marks Transport while Mr Arun's page is open: he marks only Exam and is told Transport's answer changed", async () => {
    const page: [string, string][] = [[`was-${TRANSPORT}`, ""], [`was-${EXAM}`, ""], [`head-${EXAM}`, "no"]];
    const { updates, asked } = arun(undefined, { now: { data: [{ id: TRANSPORT, counts_for_tax: true }], error: null } });
    expect(await markFeesForTax("dev-school", form(page))).toContain("tax_saved=moved");
    expect(asked).toEqual([{ school: SCHOOL, heads: [TRANSPORT] }]);
    expect(updates).toEqual([{ counts: false, school: SCHOOL, heads: [EXAM] }]);
    // Transport still unmarked: nothing changed, so it only says saved.
    arun(undefined, { now: { data: [{ id: TRANSPORT, counts_for_tax: null }], error: null } });
    expect(await markFeesForTax("dev-school", form(page))).toContain("tax_saved=1");
  });

  it("Mr Arun presses Save with Transport still unmarked on his page: he is told to choose, or, when a colleague marked it meanwhile, that the answer changed", async () => {
    const page: [string, string][] = [[`was-${TRANSPORT}`, ""]];
    arun(undefined, { now: { data: [{ id: TRANSPORT, counts_for_tax: null }], error: null } });
    expect(await markFeesForTax("dev-school", form(page))).toContain("tax_error=tax_none");
    arun(undefined, { now: { data: [{ id: TRANSPORT, counts_for_tax: false }], error: null } });
    expect(await markFeesForTax("dev-school", form(page))).toContain("tax_saved=moved");
  });

  it("a colleague marks Transport as Not counted and takes Exam off the plan: Mr Arun, who marks Exam, is told to try again and also that an answer changed", async () => {
    const page: [string, string][] = [[`was-${TRANSPORT}`, "yes"], [`head-${TRANSPORT}`, "yes"], [`was-${EXAM}`, ""], [`head-${EXAM}`, "no"]];
    arun(() => ({ data: [], error: null }), { now: { data: [{ id: TRANSPORT, counts_for_tax: false }], error: null } });
    expect(await markFeesForTax("dev-school", form(page))).toMatch(/\?tax_error=try_again&tax_moved=1&n=/);
    // The same when the database fails the save.
    arun(() => ({ data: null, error: { code: "XX000", message: "down" } }), { now: { data: [{ id: TRANSPORT, counts_for_tax: false }], error: null } });
    expect(await markFeesForTax("dev-school", form(page))).toMatch(/\?tax_error=try_again&tax_moved=1&n=/);
    // Transport as his page showed it: only to try again.
    arun(() => ({ data: [], error: null }), { now: { data: [{ id: TRANSPORT, counts_for_tax: true }], error: null } });
    expect(await markFeesForTax("dev-school", form(page))).toMatch(/\?tax_error=try_again&n=/);
  });

  it("the connection dropped after Transport was saved as Not counted, and Mr Arun picks Counts again on the same page: he is told the answer changed, never only that it is saved", async () => {
    const { updates } = arun(undefined, { now: { data: [{ id: TRANSPORT, counts_for_tax: false }], error: null } });
    const to = await markFeesForTax("dev-school", form([[`was-${TRANSPORT}`, "yes"], [`head-${TRANSPORT}`, "yes"]]));
    expect(to).toContain("tax_saved=moved");
    expect(updates).toEqual([]);
  });

  it("when the answers he left alone can't be read, he is told to try again, and nothing is saved", async () => {
    const { updates } = arun(undefined, { now: { data: null, error: { code: "XX000", message: "down" } } });
    const to = await markFeesForTax("dev-school", form([[`was-${TUITION}`, "yes"], [`head-${TUITION}`, "yes"], [`head-${EXAM}`, "no"]]));
    expect(to).toContain("tax_error=try_again");
    expect(updates).toEqual([]);
  });

  it("Save with every answer as it was saves nothing again, and says saved", async () => {
    const { updates } = arun(undefined, { now: { data: [{ id: TUITION, counts_for_tax: true }], error: null } });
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
