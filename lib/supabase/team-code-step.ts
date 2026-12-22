// Whether a sign-in has passed the Rahat team's second step, the code from an
// authenticator app typed after the password (#1003, Harsh, 21 December
// 2026). Supabase marks such a sign-in `aal2`; one that stopped after the
// password is `aal1`. Every place that lets the team in, pages, server actions
// and the team's /api routes, asks this beside is_rahat_team(), so the
// password alone opens nothing of a case. The database asks the same:
// is_rahat_team() answers yes only at aal2 (migration 20261222150000).

import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/** The part of a Supabase client this needs: its checked claims. */
type ClaimsReader = {
  auth: { getClaims: (jwt?: string) => Promise<{ data: { claims: { aal?: unknown; amr?: unknown } } | null; error: unknown }> };
};

/**
 * True once the authenticator app's code was typed. Read through getClaims(),
 * which checks the sign-in token's signature, so a cookie edited by hand never
 * passes. False when nobody is signed in or the claims cannot be checked.
 * `token` is a caller's bearer token (lib/supabase/api-session.ts): a client
 * made for one holds no stored sign-in, so its claims are read from it.
 */
export async function teamCodeTyped(supabase: ClaimsReader, token?: string): Promise<boolean> {
  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data) return false;
  return data.claims.aal === "aal2";
}

/**
 * True while a sign-in that began with a password has not typed the code yet:
 * Supabase lists the ways a sign-in was proved in its `amr` claim, and only
 * the Rahat team can sign in with a password (migration 20261221233000). This
 * is how the code page, the team's layout and /app know to ask for the code
 * without asking is_rahat_team(), which answers no until the code is typed
 * (migration 20261222150000). False when the claims cannot be
 * checked, and for an emailed code's sign-in, which is never asked for one.
 */
export async function codeStepDue(supabase: ClaimsReader): Promise<boolean> {
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) return false;
  const { aal, amr } = data.claims;
  const byPassword = Array.isArray(amr) && amr.some((entry) => (entry as { method?: unknown } | null)?.method === "password");
  return byPassword && aal !== "aal2";
}

/**
 * is_rahat_team(), answered false for a team member who has not typed the
 * code yet, in the shape of the database's own answer so each caller keeps
 * its refusal: such a member is told the page doesn't exist, like anyone off
 * the team. The code is asked only once the person is known to be on the team.
 */
export async function onTeamWithCode(
  supabase: SupabaseClient<Database>,
  token?: string,
): Promise<{ data: boolean | null; error: PostgrestError | null }> {
  const onTeam = await supabase.rpc("is_rahat_team");
  if (onTeam.error) return { data: null, error: onTeam.error };
  if (onTeam.data !== true) return { data: false, error: null };
  return { data: await teamCodeTyped(supabase, token), error: null };
}
