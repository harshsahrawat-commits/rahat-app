"use server";

/**
 * The admin's corrections on School rules (audit F-045;
 * docs/adapting-plan.md, "The school's rulebook"): a line's words, who it is
 * for, and taking it out or putting it back. Who is asking is re-read from
 * their sign-in (staffForAction, which calls getUser), and every change goes
 * through their own session, so the rulebook's own rules decide again: only
 * the admin updates a line (school_rulebook_admin_corrects), and its guard
 * stamps who and when, takes a line out now and never on a day of anyone's
 * choosing, and keeps the words as agreed (school_rulebook_guard, migration
 * 20261209030000). Nobody adds or deletes a line here.
 */

import { revalidatePath } from "next/cache";
import { readWhoFor } from "@/lib/rulebook/read";
import { checkRuleWords, ruleForChoices } from "@/lib/rulebook/view";
import { RULEBOOK_WORDS } from "@/lib/rulebook/words";
import { isAdminRole } from "@/lib/roles";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

export type RulebookResult = { ok: true } | { ok: false; error: string };

const E = RULEBOOK_WORDS.errors;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Change = { words: string } | { for_kind: string | null; for_code: string | null } | { removed_at: string | null };

/** The admin, or why not: a line's id that is not one, someone not of the school, or someone who is not its admin. */
async function adminFor(input: { school?: unknown; id?: unknown }): Promise<{ ok: true; actor: StaffActor; id: string } | { ok: false; error: string }> {
  if (typeof input?.school !== "string" || input.school.length === 0 || input.school.length > 100) return { ok: false, error: E.failed };
  if (typeof input.id !== "string" || !ID.test(input.id)) return { ok: false, error: E.gone };
  const found = await staffForAction(input.school);
  if (!found.ok) return { ok: false, error: found.refusal === "not_staff" ? E.notAdmin : found.refusal === "sign_in" ? E.signIn : E.failed };
  if (!isAdminRole(found.actor.role)) return { ok: false, error: E.notAdmin };
  return { ok: true, actor: found.actor, id: input.id.toLowerCase() };
}

/** One change to one line, through the admin's own session; a line the update did not reach is gone (or not hers to change). */
async function change(actor: StaffActor, id: string, what: Change): Promise<RulebookResult> {
  const done = await actor.supabase.from("school_rulebook").update(what).eq("id", id).eq("school_id", actor.schoolId).select("id");
  if (done.error) {
    console.error("[rulebook] correcting a line failed:", done.error.code, done.error.message);
    return { ok: false, error: done.error.code === "42501" ? E.notAdmin : E.failed };
  }
  if ((done.data ?? []).length === 0) return { ok: false, error: E.gone };
  revalidatePath(`/${actor.slug}/rules`);
  return { ok: true };
}

/** The admin corrects a line's words; the words as agreed stay beside them. */
export async function correctRule(input: { school: string; id: string; words: string }): Promise<RulebookResult> {
  const checked = checkRuleWords(input?.words);
  if (!checked.ok) return checked;
  const who = await adminFor(input);
  if (!who.ok) return who;
  return change(who.actor, who.id, { words: checked.words });
}

/** The admin says who a line is for: everyone, one kind of staff account in use, or the holders of one responsibility. */
export async function setRuleFor(input: { school: string; id: string; forWho: string }): Promise<RulebookResult> {
  if (typeof input?.forWho !== "string") return { ok: false, error: E.whoFor };
  const who = await adminFor(input);
  if (!who.ok) return who;
  // A failed read of the school's lists says try again, never a crash of her page (#142).
  let whoFor;
  try {
    ({ whoFor } = await readWhoFor(who.actor.supabase, who.actor.schoolId));
  } catch (e) {
    console.error("[rulebook] reading who a rule can be for failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: E.failed };
  }
  const forWho = ruleForChoices(whoFor).find((c) => c.value === input.forWho)?.value;
  if (forWho === undefined) return { ok: false, error: E.whoFor };
  return change(who.actor, who.id, {
    for_kind: forWho.startsWith("kind:") ? forWho.slice(5) : null,
    for_code: forWho.startsWith("code:") ? forWho.slice(5) : null,
  });
}

/** The admin takes a line out (kept, and still hers to read) or puts it back in use. The database stamps the moment. */
export async function takeOutRule(input: { school: string; id: string; out: boolean }): Promise<RulebookResult> {
  if (typeof input?.out !== "boolean") return { ok: false, error: E.failed };
  const who = await adminFor(input);
  if (!who.ok) return who;
  return change(who.actor, who.id, { removed_at: input.out ? new Date().toISOString() : null });
}
