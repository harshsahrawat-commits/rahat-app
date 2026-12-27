"use server";

/**
 * School set-up › Settings, "Family data questions" (docs/parents-consent.md):
 * the admin chooses the member of staff who answers families' questions about
 * their child's data, with the phone or email families use. The consent page
 * must name someone a family can reach (the Act's section 6(3)); until one is
 * chosen, or once they have left the school, it names the admin.
 *
 * set_family_consent_contact() is the one way in, and checks all of it again:
 * only the admin, only someone who works at the school, and a phone or an
 * email (migration 20261225030000).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { settingsCopy } from "@/app/[school]/admin/settings/copy";
import { checkFamilyContact, type FamilyContactInput } from "@/app/[school]/admin/settings/family-contact";
import { recordEvent } from "@/lib/events";
import type { SetupResult } from "@/lib/school/setup-result";
import { DEFAULT_TERMS } from "@/lib/terms";

const words = settingsCopy(DEFAULT_TERMS).familyContact.errors;

export async function saveFamilyContact(slug: string, input: FamilyContactInput): Promise<SetupResult> {
  const checked = checkFamilyContact(input);
  if (!checked.ok) return { ok: false, error: words[checked.problem], field: checked.field };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { supabase, schoolId, staffId } = gate.actor;
  const { value } = checked;

  const { error } = await supabase.rpc("set_family_consent_contact", {
    p_school: schoolId,
    p_staff: value.staffId,
    p_phone: value.phone,
    p_email: value.email,
  });
  if (error) {
    if (error.hint === "not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    // Someone who left while the page was open, or who is not at this school.
    if (error.hint === "staff") return { ok: false, error: words.staffWrong, field: "staff" };
    console.error("[family-consent] saveFamilyContact failed:", error);
    return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
  }
  // The ledger says who was chosen, never their phone or email.
  await recordEvent(supabase, { schoolId, actorId: staffId, entityType: "family_consent_contact", entityId: value.staffId, action: "family_consent_contact.chosen" });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
