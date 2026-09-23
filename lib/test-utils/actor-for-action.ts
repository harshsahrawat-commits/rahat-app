/**
 * A stand-in for actorForAction() (lib/supabase/access.ts) built from the
 * stand-ins a test file already has for the older helpers (currentActor,
 * requireRole, currentStaff), with the same rules as the real one: a failed
 * read answers COULDNT_REACH, a missing role answers `notAllowed`, no school
 * answers `signInAgain`. The real actorForAction() is tested directly in
 * lib/supabase/access.test.ts; this keeps the action tests about the actions.
 *
 * Mocking the module's export is necessary because the real actorForAction()
 * calls the module's own currentStaff(), which a vi.mock override of the
 * export cannot reach. Load it inside the factory with a dynamic import (a
 * vi.mock factory runs before the file's own imports).
 */
// Types only from the module under mock: a value import from it would run
// inside that module's own vi.mock factory. COULDNT_REACH is passed in instead.
import type { ActionActor, StaffMembership } from "@/lib/supabase/access";
import { roleSatisfies } from "@/lib/roles";

type Options = { roles?: string[]; notAllowed?: string; signInAgain?: string };

export function fakeActorForAction(deps: {
  /** The real module's COULDNT_REACH (pass `actual.COULDNT_REACH`). */
  couldntReach: string;
  currentActor?: () => Promise<{ schoolId: string; staffId: string } | null>;
  requireRole?: (roles: string[]) => Promise<boolean>;
  currentStaff?: () => Promise<StaffMembership[]>;
}): (options?: Options) => Promise<ActionActor> {
  return async (options: Options = {}) => {
    try {
      if (deps.currentStaff) {
        const staff = await deps.currentStaff();
        const { roles } = options;
        if (roles && !staff.some((s) => roleSatisfies(s.role, roles))) {
          return { ok: false, error: options.notAllowed ?? "You can't do this." };
        }
        const active = staff[0];
        if (!active) return { ok: false, error: options.signInAgain ?? "Sign in again." };
        return { ok: true, schoolId: active.school_id, staffId: active.id, role: active.role };
      }
      if (options.roles && deps.requireRole && !(await deps.requireRole(options.roles))) {
        return { ok: false, error: options.notAllowed ?? "You can't do this." };
      }
      const actor = deps.currentActor ? await deps.currentActor() : null;
      if (!actor) return { ok: false, error: options.signInAgain ?? "Sign in again." };
      return { ok: true, role: "office", ...actor };
    } catch {
      return { ok: false, error: deps.couldntReach };
    }
  };
}
