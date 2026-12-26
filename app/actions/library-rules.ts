"use server";

/**
 * Save on the Loan rules page (docs/library.md, parts 3 and 4): every row of the
 * page and the school's late fee at once. A row with its three numbers is kept, a row emptied is taken
 * out, and one mistake anywhere saves nothing. The late fee is written first,
 * then the rows kept, then the emptied ones are taken out; if a later part
 * fails, the page says that some of it was saved.
 *
 * It answers the address of the page with ?saved or ?error=<word>&row=<whom>,
 * which SaveForm opens as a full page load (#252). The rules are the keeper's
 * own to write: the tables' policies let only whoever keeps the library at
 * this school (schools_i_keep_library()), and the person is re-read from
 * their sign-in (staffForAction). A new due day follows only for books given
 * or renewed after the save, and a new late fee only for books given after it.
 */

import { revalidatePath } from "next/cache";
import { saveMark } from "@/lib/fees/plan-form";
import { lateFeeFrom } from "@/lib/library/late-fee";
import { keepsLibraryAt } from "@/lib/library/reads";
import { boxName, keyOf, RULE_BOXES, ruleFrom, rowFor, type Rule, type RuleKey } from "@/lib/library/rules";
import { libraryErrorOf } from "@/lib/library/words";
import { staffForAction } from "@/lib/school/staff-actor";

export async function saveLoanRules(slug: string, form: FormData): Promise<string> {
  const page = `/${slug}/library/rules`;
  const back = (asked: Record<string, string>) => `${page}?${new URLSearchParams(asked)}&n=${saveMark()}`;
  const me = await staffForAction(slug);
  if (!me.ok) return back({ error: me.refusal === "not_staff" ? "not_yours" : me.refusal });
  const { supabase, schoolId } = me.actor;
  try {
    // An update the policy refuses changes no row and says nothing, so who is asking is asked first.
    if (!(await keepsLibraryAt(me.actor))) return back({ error: "not_yours" });
  } catch {
    return back({ error: "try_again" });
  }

  const [classes, held] = await Promise.all([
    supabase.from("class_levels").select("id").eq("school_id", schoolId),
    supabase.from("library_rules").select("id, borrower, class_level_id").eq("school_id", schoolId),
  ]);
  if (classes.error || held.error) {
    console.error("[library-rules] reading the school's rules failed:", classes.error ?? held.error);
    return back({ error: "try_again" });
  }

  const keep: { key: RuleKey; rule: Rule }[] = [];
  const emptied = new Set<RuleKey>();
  for (const key of ["staff", "every", ...classes.data.map((c) => c.id)] as RuleKey[]) {
    const typed = RULE_BOXES.map((box) => form.get(boxName(box, key)));
    // A Class added since the page was opened has no boxes: its rule is left as it is.
    if (typed.some((v) => typeof v !== "string")) continue;
    const read = ruleFrom({ days: String(typed[0]), books: String(typed[1]), renewals: String(typed[2]) });
    if (!read.ok) return back({ error: `rule_${read.problem}`, row: key });
    if (read.rule) keep.push({ key, rule: read.rule });
    else emptied.add(key);
  }

  const text = (name: string) => String(form.get(name) ?? "");
  const fee = lateFeeFrom({ charged: text("charged"), amount: text("amount"), most: text("most") });
  if (!fee.ok) return back({ error: `fee_${fee.problem}` });

  const { error: feeError } = await supabase
    .from("library_late_fee_rules")
    .upsert({ school_id: schoolId, charged: fee.fee?.charged ?? "none", amount: fee.fee?.amount ?? null, most: fee.fee?.most ?? null }, { onConflict: "school_id" });
  if (feeError) {
    const word = libraryErrorOf(feeError);
    if (word === "try_again") console.error("[library-rules] saving the late fee failed:", feeError);
    return back({ error: word });
  }

  if (keep.length > 0) {
    const { error } = await supabase.from("library_rules").upsert(
      keep.map(({ key, rule }) => ({ ...rowFor(schoolId, key), loan_days: rule.days, books_at_once: rule.books, renewals: rule.renewals })),
      { onConflict: "school_id,borrower,class_level_id" },
    );
    if (error) {
      console.error("[library-rules] saving the rows failed:", error);
      return back({ error: "rules_part" });
    }
  }
  const gone = held.data.filter((r) => emptied.has(keyOf(r))).map((r) => r.id);
  if (gone.length > 0) {
    const { error } = await supabase.from("library_rules").delete().eq("school_id", schoolId).in("id", gone);
    if (error) {
      console.error("[library-rules] taking out an emptied row failed:", error);
      return back({ error: "rules_part" });
    }
  }
  revalidatePath(`/${slug}/library`);
  return back({ saved: "1" });
}
