"use server";

/**
 * School set-up: the school's own kinds of staff account (docs/staff-kinds.md,
 * parts 4 to 6). The admin names a kind and describes what the person does;
 * Rahat proposes what they should be able to do from the permission
 * catalogue; the admin ticks or unticks and approves. The admin can also
 * rename a kind, describe it, retire it and bring it back, and change any
 * kind's ticks and reach, Rahat's defaults included, with "Back to Rahat's
 * default" for those (the owner, 3 October 2026, #64).
 *
 * THE TICKS ARE IN FORCE (#186, #64; migration 20261003180000): the database
 * decides who sees and changes attendance, tests, marks and health from a
 * kind's codes and reach, and the screens ask it the same. The Admin kind is
 * fixed: the admin reads every record by being the admin and holds the codes
 * the database lists for the admin (admin_holds(): "admit children" since
 * #1025), so no tick could say more.
 *
 * THE PROPOSAL IS A BOUNDED MODEL CALL (docs/ai-execution-rules.md): the
 * description and the catalogue go in, codes come out, and every code is
 * checked against the catalogue before the admin sees it. School set-up and
 * managing staff are never proposed and never accepted: they stay with the
 * Admin whatever a description says (lib/permissions/catalogue.ts).
 *
 * The database checks the codes again (staff_kind_codes_valid), refuses a
 * second admin kind, and bumps a kind's version when its bundle changes
 * (migration 20260929120000). Proposals are kept, never deleted: they are the
 * provenance of a school's own kind.
 */

import { revalidatePath } from "next/cache";
import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { staffCopy } from "@/app/[school]/admin/staff/copy";
import { DEFAULT_EFFORT, DEFAULT_MODEL } from "@/lib/ai-models";
import { recordEvent } from "@/lib/events";
import {
  PERMISSIONS,
  checkKindCodes,
  defaultKind,
  needsEveryChild,
  permission,
  permissionSentence,
  type KindReach,
  type PermissionCode,
} from "@/lib/permissions/catalogue";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";
import { parseSettingInput } from "@/lib/settings/registry";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupField, SetupResult } from "@/lib/school/setup-result";
import { cleanName } from "@/lib/school/validate";
import { DEFAULT_TERMS } from "@/lib/terms";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

const copy = staffCopy(DEFAULT_TERMS);

type Refusal = { ok: false; error: string; field?: SetupField };

export type KindDraft = { name: string; description: string };

export type ProposeKindResult =
  | { ok: true; proposalId: string; codes: PermissionCode[]; reasons: Record<string, string>; aiUsed: boolean }
  | Refusal;

export type ApproveKindInput = {
  proposalId: string | null;
  name: string;
  description: string;
  codes: string[];
  /** Whose records the ticks reach; every child's when not given. */
  reach?: string;
};

export type KindEdit = {
  name: string;
  description: string;
  codes: string[];
  reach?: string;
  /**
   * The kind's own notice days as typed in its box: empty for the school's
   * notice, else a whole number from 0 to 180 (Harsh, 5 December 2026, audit
   * F-153). Left out, the kind's notice days stay as they are: the Rahat bar's
   * change of a kind does not touch them.
   */
  noticeDays?: string;
};

/** The kind's notice days from its box: null for the school's notice, undefined when the box was not sent. */
function checkNoticeDays(raw: string | undefined): { ok: true; value: number | null | undefined } | Refusal {
  if (raw === undefined) return { ok: true, value: undefined };
  const parsed = parseSettingInput("staff_notice_days", String(raw));
  if (!parsed.ok) return { ok: false, error: copy.errors.kindNoticeDays, field: "noticeDays" };
  return { ok: true, value: parsed.value as number | null };
}

/** The reach the admin chose, every child's when not given, or null for anything else. */
function checkReach(raw: string | undefined): KindReach | null {
  if (raw === undefined) return "school";
  return raw === "school" || raw === "own" ? raw : null;
}

// One proposal costs a model call. Ten per five minutes is plenty for setting
// up a school and stops a runaway loop; in memory, per instance, as the other
// AI routes (lib/rate-limit.ts).
const limiter = createRateLimiter({ windowMs: 5 * 60_000, max: 10 });

const ProposalSchema = z.object({
  codes: z.array(
    z.object({
      code: z.string(),
      reason: z.string().max(200),
    }),
  ),
});

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-kinds] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

function checkDraft(input: KindDraft): { ok: true; name: string; description: string } | Refusal {
  const name = cleanName(input?.name);
  if (!name) return { ok: false, error: copy.errors.kindNameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.kindName)) return { ok: false, error: copy.errors.kindNameTooLong, field: "name" };
  const description = (input?.description ?? "").trim().replace(/\s+/g, " ");
  if (!description) return { ok: false, error: copy.errors.descriptionRequired, field: "description" };
  if (tooLong(description, FIELD_LIMITS.kindDescription)) {
    return { ok: false, error: copy.errors.descriptionTooLong, field: "description" };
  }
  return { ok: true, name, description };
}

/** A tick only a kind that reaches every child may hold (fees, transport, the library), refused by name on one that reaches fewer. */
function reachRefusal(codes: readonly PermissionCode[], reach: KindReach): Refusal | null {
  const code = reach === "own" ? codes.find(needsEveryChild) : undefined;
  return code ? { ok: false, error: copy.errors.needsEveryChild(permissionSentence(permission(code)!, DEFAULT_TERMS)), field: "codes" } : null;
}

function kindRefusal(error: { code?: string; message?: string; hint?: string }, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "duplicate":
      return { ok: false, error: copy.errors.kindDuplicate, field: "name" };
    case "invalid":
    case "kind_codes_invalid":
      return { ok: false, error: copy.errors.codesInvalid, field: "codes" };
    case "kind_no_sign_in":
      return { ok: false, error: copy.errors.kindNoSignIn };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed(where, error);
  }
}

/** The catalogue as the model reads it: never the two admin-only codes. */
function catalogueForModel(): string {
  return PERMISSIONS.filter((p) => !("adminOnly" in p))
    .map((p) => `${p.code}: ${p.sentence}${"notBuilt" in p ? ` (not built yet: ${p.notBuilt})` : ""}`)
    .join("\n");
}

const SYSTEM_PROMPT = `You help a school's administrator decide what a kind of staff account may do in Rahat, a records system for Indian schools.

You are given the school's plain description of what a person in this kind of post does, and the catalogue of things an account can be allowed to do. Pick only the catalogue entries that the described work needs. Prefer the narrower entry where there is a pair (own Sections rather than all; own groups rather than all). Do not add an entry because it might be handy; add it because the description needs it. A person who never uses software needs nothing. Give one short reason per entry, in plain words, addressed to the administrator.

Return only codes from the catalogue, exactly as written. Never return anything about School set-up or managing staff; those are not in your catalogue.`;

/**
 * Names a kind, describes it, and asks Rahat what it should be able to do.
 * The answer is a proposal the admin reviews; nothing is granted here.
 */
export async function proposeKind(slug: string, input: KindDraft): Promise<ProposeKindResult> {
  const draft = checkDraft(input);
  if (!draft.ok) return draft;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const limit = limiter.check(actor.staffId);
  if (!limit.ok) return { ok: false, error: copy.errors.tooManySuggestions };

  let codes: PermissionCode[] = [];
  let reasons: Record<string, string> = {};
  let aiUsed = false;
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const client = new Anthropic();
      const response = await client.messages.parse({
        model: DEFAULT_MODEL,
        // Room for every catalogue entry with its reason in Sonnet 5.5's
        // tokens (about 30% more than Sonnet 4.6's for the same text) and any
        // brief thinking: an answer cut short does not parse, and the admin
        // would get no suggestion.
        max_tokens: 4000,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: `Kind of account: ${draft.name}\n\nWhat this person does:\n${draft.description}\n\nThe catalogue:\n${catalogueForModel()}`,
          },
        ],
        output_config: { effort: DEFAULT_EFFORT, format: zodOutputFormat(ProposalSchema) },
      });
      const proposed = response.parsed_output?.codes ?? [];
      // The model's answer is checked, never trusted: an unknown or admin-only
      // code is dropped on its own, and what remains is in catalogue order.
      const good = proposed.filter((c) => checkKindCodes([c.code]).ok);
      const cleaned = checkKindCodes(good.map((c) => c.code));
      codes = cleaned.ok ? cleaned.codes : [];
      reasons = Object.fromEntries(
        good.filter((c) => (codes as readonly string[]).includes(c.code)).map((c) => [c.code, c.reason.trim()]),
      );
      aiUsed = true;
    } catch (e) {
      limiter.forget(actor.staffId);
      if (e instanceof Anthropic.APIError || e instanceof AnthropicError) {
        console.error("[setup-kinds] proposal call failed:", e.message);
      } else {
        console.error("[setup-kinds] proposal failed:", e);
      }
      aiUsed = false;
    }
  } else {
    limiter.forget(actor.staffId);
  }

  const { data, error } = await actor.supabase
    .from("staff_kind_proposals")
    .insert({
      school_id: actor.schoolId,
      name: draft.name,
      description: draft.description,
      proposed_codes: codes,
      reasons,
      model: aiUsed ? DEFAULT_MODEL : null,
      proposed_by: actor.staffId,
    })
    .select("id")
    .single();
  if (error) return kindRefusal(error, "proposal insert");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff_kind_proposal",
    entityId: data.id,
    action: "staff_kind.proposed",
    payload: { name: draft.name, codes, ai_used: aiUsed },
  });
  return { ok: true, proposalId: data.id, codes, reasons, aiUsed };
}

/** Makes the kind, with the codes the admin ticked, and records the decision. */
export async function approveKind(slug: string, input: ApproveKindInput): Promise<SetupResult> {
  const draft = checkDraft(input);
  if (!draft.ok) return draft;
  const checked = checkKindCodes(input?.codes ?? []);
  if (!checked.ok) {
    return { ok: false, error: checked.reason === "admin_only" ? copy.errors.adminOnly : copy.errors.codesInvalid, field: "codes" };
  }
  const reach = checkReach(input?.reach);
  if (!reach) return { ok: false, error: copy.errors.codesInvalid, field: "codes" };
  const tooFar = reachRefusal(checked.codes, reach);
  if (tooFar) return tooFar;
  const proposalId = input?.proposalId ? input.proposalId : null;
  if (proposalId && !isUuid(proposalId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { data, error } = await actor.supabase
    .from("staff_kinds")
    .insert({
      school_id: actor.schoolId,
      name: draft.name,
      description: draft.description,
      codes: checked.codes,
      reach,
      base_role: "custom",
      status: "active",
      created_by: actor.staffId,
      approved_by: actor.staffId,
    })
    .select("id")
    .single();
  if (error) return kindRefusal(error, "kind insert");

  if (proposalId) {
    const decided = await actor.supabase
      .from("staff_kind_proposals")
      .update({
        kind_id: data.id,
        decided_codes: checked.codes,
        decision: "approved",
        decided_by: actor.staffId,
        decided_at: new Date().toISOString(),
      })
      .eq("id", proposalId)
      .eq("school_id", actor.schoolId);
    if (decided.error) console.error("[setup-kinds] proposal decision not recorded:", decided.error);
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff_kind",
    entityId: data.id,
    action: "staff_kind.created",
    payload: { name: draft.name, codes: checked.codes, reach, proposal_id: proposalId },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data.id };
}

/**
 * Renames and describes a kind, and changes its ticks and reach: any kind but
 * the Admin's, Rahat's defaults included (the owner, 3 October 2026).
 */
export async function updateKind(slug: string, kindId: string, input: KindEdit): Promise<SetupResult> {
  const draft = checkDraft(input);
  if (!draft.ok) return draft;
  if (!isUuid(kindId)) return { ok: false, error: copy.errors.gone };
  const checked = checkKindCodes(input?.codes ?? []);
  if (!checked.ok) {
    return { ok: false, error: checked.reason === "admin_only" ? copy.errors.adminOnly : copy.errors.codesInvalid, field: "codes" };
  }
  const reach = checkReach(input?.reach);
  if (!reach) return { ok: false, error: copy.errors.codesInvalid, field: "codes" };
  const tooFar = reachRefusal(checked.codes, reach);
  if (tooFar) return tooFar;
  const notice = checkNoticeDays(input?.noticeDays);
  if (!notice.ok) return notice;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const existing = await actor.supabase
    .from("staff_kinds")
    .select("id, built_in_key, no_sign_in")
    .eq("id", kindId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (existing.error) return failed("kind read", existing.error);
  if (!existing.data) return { ok: false, error: copy.errors.gone };
  if (existing.data.built_in_key === "admin") return { ok: false, error: copy.errors.adminKindFixed };
  if (existing.data.no_sign_in && checked.codes.length > 0) return { ok: false, error: copy.errors.kindNoSignIn, field: "codes" };

  // The notice days go only when the box was sent: null is the school's notice (audit F-153).
  const noticeDays = notice.value === undefined ? {} : { notice_days: notice.value };
  const { data, error } = await actor.supabase
    .from("staff_kinds")
    .update({ name: draft.name, description: draft.description, codes: checked.codes, reach, approved_by: actor.staffId, ...noticeDays })
    .eq("id", kindId)
    .eq("school_id", actor.schoolId)
    .select("id, version");
  if (error) return kindRefusal(error, "kind update");
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff_kind",
    entityId: kindId,
    action: "staff_kind.updated",
    payload: { name: draft.name, codes: checked.codes, reach, version: data[0]!.version, ...noticeDays },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: kindId };
}

/**
 * Puts one of Rahat's default kinds back to Rahat's ticks and reach
 * (DEFAULT_KINDS), keeping the school's name and description for it.
 */
export async function resetKindToDefault(slug: string, kindId: string): Promise<SetupResult> {
  if (!isUuid(kindId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const existing = await actor.supabase
    .from("staff_kinds")
    .select("id, built_in_key")
    .eq("id", kindId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (existing.error) return failed("kind read", existing.error);
  if (!existing.data) return { ok: false, error: copy.errors.gone };
  if (existing.data.built_in_key === "admin") return { ok: false, error: copy.errors.adminKindFixed };
  const preset = defaultKind(existing.data.built_in_key);
  if (!preset) return { ok: false, error: copy.errors.notRahatsKind };

  const { data, error } = await actor.supabase
    .from("staff_kinds")
    .update({ codes: [...preset.codes], reach: preset.reach, approved_by: actor.staffId })
    .eq("id", kindId)
    .eq("school_id", actor.schoolId)
    .select("id, version");
  if (error) return kindRefusal(error, "kind reset");
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff_kind",
    entityId: kindId,
    action: "staff_kind.reset",
    payload: { codes: [...preset.codes], reach: preset.reach, version: data[0]!.version },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: kindId };
}

async function setKindStatus(slug: string, kindId: string, status: "active" | "retired"): Promise<SetupResult> {
  if (!isUuid(kindId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const existing = await actor.supabase
    .from("staff_kinds")
    .select("id, built_in_key")
    .eq("id", kindId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (existing.error) return failed("kind read", existing.error);
  if (!existing.data) return { ok: false, error: copy.errors.gone };
  if (existing.data.built_in_key === "admin") return { ok: false, error: copy.errors.adminKindFixed };

  const { data, error } = await actor.supabase
    .from("staff_kinds")
    .update({ status })
    .eq("id", kindId)
    .eq("school_id", actor.schoolId)
    .select("id");
  if (error) return kindRefusal(error, `kind ${status}`);
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff_kind",
    entityId: kindId,
    action: status === "retired" ? "staff_kind.retired" : "staff_kind.restored",
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: kindId };
}

export async function retireKind(slug: string, kindId: string): Promise<SetupResult> {
  return setKindStatus(slug, kindId, "retired");
}

export async function restoreKind(slug: string, kindId: string): Promise<SetupResult> {
  return setKindStatus(slug, kindId, "active");
}
