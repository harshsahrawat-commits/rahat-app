"use client";

/**
 * "Give the sign-in" on an accepted application's page (docs/admissions.md,
 * step 9), for whoever holds "admit children": when the parent's sign-in
 * could not be given on accepting, this gives it again, with the welcome
 * email. It stays on the page after succeeding so its message stays too; the
 * page redraws with the sign-in's new state (useSetupAction).
 */

import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { giveSignInAgain } from "@/app/actions/parent-sign-in";
import type { Terms } from "@/lib/terms";
import { applicationCopy } from "./copy";

export default function GiveSignIn({ school, applicationId, terms, given }: { school: string; applicationId: string; terms: Terms; given: boolean }) {
  const words = applicationCopy(terms).parentSignIn;
  const action = useSetupAction();
  return (
    <div className="flex flex-col gap-3">
      {given ? null : (
        <div>
          <PrimaryButton
            type="button"
            busy={action.pending}
            onClick={() =>
              action.run(() => giveSignInAgain(school, applicationId), {
                doneMessage: (r) => (!r.emailed ? words.done.notEmailed : r.kind === "created" ? words.done.created(r.email) : words.done.existing(r.email)),
              })
            }
          >
            {words.give}
          </PrimaryButton>
        </div>
      )}
      <FormMessage error={action.error} done={action.done} />
    </div>
  );
}
