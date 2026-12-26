import { beforeEach, describe, expect, it, vi } from "vitest";
import { boxName, type RuleKey } from "@/lib/library/rules";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Save on the Loan rules page (docs/library.md, part 4) with Supabase and
 * "who is asking" mocked: one Save for the whole table, nothing saved when
 * any row is wrong, and an emptied row taken out. Who may write a rule, and
 * what a rule does, are proven in the tenant-isolation suite.
 */

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction, staffForPage: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("server-only", () => ({}));

import { saveLoanRules } from "./library-rules";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CLASS_3 = id(3);
const CLASS_4 = id(4);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: "joshi" },
    responses: {
      "rpc.schools_i_keep_library": { data: [SCHOOL] },
      "class_levels.select": { data: [{ id: CLASS_3 }, { id: CLASS_4 }] },
      "library_rules.select": { data: [{ id: id(20), borrower: "child", class_level_id: CLASS_4 }] },
      ...responses,
    },
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, userId: "joshi", slug: "nextgen" } });
  return supabase;
}

const table = (rows: Record<RuleKey, [string, string, string]>, fee: Record<string, string> = {}) => {
  const f = new FormData();
  for (const [key, [days, books, renewals]] of Object.entries(rows)) {
    f.set(boxName("days", key), days);
    f.set(boxName("books", key), books);
    f.set(boxName("renewals", key), renewals);
  }
  for (const [name, value] of Object.entries({ charged: "none", ...fee })) f.set(name, value);
  return f;
};
const EMPTY: [string, string, string] = ["", "", ""];
const WHOLE = { staff: ["30", "5", "2"], every: ["14", "2", "1"], [CLASS_3]: ["7", "1", "0"], [CLASS_4]: EMPTY } as Record<RuleKey, [string, string, string]>;

async function landing(run: Promise<string>): Promise<string> {
  const to = new URL(await run, "https://rahat.test");
  expect(to.searchParams.get("n")).toMatch(/^[0-9a-z]+$/);
  to.searchParams.delete("n");
  return `${to.pathname}${to.search}`;
}
const written = (db: ReturnType<typeof setup>, method: string, on = "library_rules") => db.callsFor(on).filter((c) => c.method === method);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Save on the Loan rules page", () => {
  it("keeps staff, every Class and Class 3 in one save, and takes out Class 4's own rule, which was emptied", async () => {
    const db = setup();
    expect(await landing(saveLoanRules("nextgen", table(WHOLE)))).toBe("/nextgen/library/rules?saved=1");
    expect(written(db, "upsert").map((c) => c.args)).toEqual([
      [
        [
          { school_id: SCHOOL, borrower: "staff", class_level_id: null, loan_days: 30, books_at_once: 5, renewals: 2 },
          { school_id: SCHOOL, borrower: "child", class_level_id: null, loan_days: 14, books_at_once: 2, renewals: 1 },
          { school_id: SCHOOL, borrower: "child", class_level_id: CLASS_3, loan_days: 7, books_at_once: 1, renewals: 0 },
        ],
        { onConflict: "school_id,borrower,class_level_id" },
      ],
    ]);
    expect(written(db, "delete")).toHaveLength(1);
    expect(written(db, "in").map((c) => c.args)).toEqual([["id", [id(20)]]]);
  });

  it("saves nothing when one row is half filled, and names that row", async () => {
    const db = setup();
    expect(await landing(saveLoanRules("nextgen", table({ ...WHOLE, [CLASS_3]: ["7", "", "0"] })))).toBe(
      `/nextgen/library/rules?error=rule_half&row=${CLASS_3}`,
    );
    expect(written(db, "upsert")).toEqual([]);
    expect(written(db, "delete")).toEqual([]);
  });

  it("keeps the school's own late fee with the rules: ₹10 a day and at most ₹100 a book, ₹50 a late book, or none", async () => {
    const saves: [Record<string, string>, Record<string, unknown>][] = [
      [{ charged: "day", amount: "10", most: "100" }, { charged: "day", amount: 10, most: 100 }],
      [{ charged: "book", amount: "50" }, { charged: "book", amount: 50, most: null }],
      [{ charged: "none" }, { charged: "none", amount: null, most: null }],
    ];
    for (const [typed, kept] of saves) {
      const db = setup();
      expect(await landing(saveLoanRules("nextgen", table(WHOLE, typed)))).toBe("/nextgen/library/rules?saved=1");
      expect(written(db, "upsert", "library_late_fee_rules").map((c) => c.args)).toEqual([[{ school_id: SCHOOL, ...kept }, { onConflict: "school_id" }]]);
    }
  });

  it("a late fee that is not an amount saves nothing, the loan rules included", async () => {
    const db = setup();
    expect(await landing(saveLoanRules("nextgen", table(WHOLE, { charged: "day", amount: "ten" })))).toBe("/nextgen/library/rules?error=fee_amount");
    expect(written(db, "upsert")).toEqual([]);
    expect(written(db, "upsert", "library_late_fee_rules")).toEqual([]);
    expect(written(db, "delete")).toEqual([]);
  });

  it("leaves the rule of a Class added since the page was opened as it is", async () => {
    const db = setup();
    await saveLoanRules("nextgen", table({ staff: EMPTY, every: ["14", "2", "1"], [CLASS_3]: EMPTY }));
    expect(written(db, "delete")).toEqual([]);
  });

  it("someone who keeps two schools' libraries reads and takes out only this school's rules", async () => {
    const db = setup({ "rpc.schools_i_keep_library": { data: [SCHOOL, id(2)] } });
    expect(await landing(saveLoanRules("nextgen", table(WHOLE)))).toBe("/nextgen/library/rules?saved=1");
    const here = (on: string) => db.callsFor(on).filter((c) => c.method === "eq" && c.args[0] === "school_id" && c.args[1] === SCHOOL).length;
    expect(here("class_levels")).toBe(1);
    // Once as the rules are read, and once as the emptied row is taken out.
    expect(written(db, "delete")).toHaveLength(1);
    expect(here("library_rules")).toBe(2);
  });

  it("changes nothing for someone who does not keep this school's library, or who is signed out", async () => {
    const db = setup({ "rpc.schools_i_keep_library": { data: [id(2)] } });
    expect(await landing(saveLoanRules("nextgen", table(WHOLE)))).toBe("/nextgen/library/rules?error=not_yours");
    expect(db.callsFor("library_rules")).toEqual([]);
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await landing(saveLoanRules("nextgen", table(WHOLE)))).toBe("/nextgen/library/rules?error=sign_in");
  });

  it("says what was saved when an emptied row could not be taken out, never that nothing was", async () => {
    setup({ "library_rules.delete": { error: { code: "57014", message: "boom" } } });
    expect(await landing(saveLoanRules("nextgen", table(WHOLE)))).toBe("/nextgen/library/rules?error=rules_part");
  });

  it("says try again when nothing could be saved, and that some of it was when only the late fee could", async () => {
    const db = setup({ "library_late_fee_rules.upsert": { error: { code: "57014", message: "boom" } } });
    expect(await landing(saveLoanRules("nextgen", table(WHOLE)))).toBe("/nextgen/library/rules?error=try_again");
    expect(written(db, "upsert")).toEqual([]);
    setup({ "library_rules.upsert": { error: { code: "57014", message: "boom" } } });
    expect(await landing(saveLoanRules("nextgen", table(WHOLE)))).toBe("/nextgen/library/rules?error=rules_part");
  });
});
