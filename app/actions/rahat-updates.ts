"use server";

/**
 * The Rahat team releases a new update in Rahat to one school (Harsh's answer
 * F-285, 5 December 2026; docs/adapting-plan.md, section 5.8, row F3): a
 * title and what's new, Full version or Beta, for everyone at the school
 * unless the team narrows it to the staff or the families. Who is asking is
 * read again from their sign-in and the database is asked whether they are on
 * the team with today's authenticator code; team_release_update() (migration
 * 20261224130000) asks the same before it writes, refuses anyone else, and
 * keeps a second press of the same form to one update. Once released, an
 * update is never changed.
 *
 * The team also links the feedback an update answers (b68): each person at
 * the school whose feedback is in a linked group then reads a thank-you on
 * that update, they alone. team_thank_for_update() (migration 20261224140000)
 * asks again whether the person is on the team, and links only a group built
 * for that school or for every school that holds feedback from it; a link is
 * never changed.
 */

import { revalidatePath } from "next/cache";
import { releaseInputOf, thankInputOf, type ReleaseField } from "@/lib/updates/release";
import { TEAM_UPDATES_WORDS } from "@/lib/updates/words";
import { createClient } from "@/lib/supabase/server";
import { onTeamWithCode } from "@/lib/supabase/team-code-step";

const r = TEAM_UPDATES_WORDS.refusals;

export type ReleaseResult = { ok: true; value: undefined } | { ok: false; error: string; field?: ReleaseField };

const refuse = (error: string, field?: ReleaseField): ReleaseResult => (field ? { ok: false, error, field } : { ok: false, error });

/** A refusal from team_release_update(), in the team's words, by its hint. */
function refusal(error: { code?: string; hint?: string; message?: string }): ReleaseResult {
  switch (error.hint) {
    case "rahat_update_not_team":
      return refuse(r.notFound);
    case "rahat_update_no_school":
      return refuse(r.noSchool);
    case "rahat_update_empty":
      return refuse(r.empty);
    case "rahat_update_too_long":
      return refuse(r.tooLong);
    case "rahat_update_release":
      return refuse(r.release, "release");
    case "rahat_update_for":
      return refuse(r.for, "forWhom");
    default:
      console.error("[rahat-updates] releasing an update failed:", error.code, error.message);
      return refuse(r.tryAgain);
  }
}

/** The team releases one update to one school. */
export async function releaseRahatUpdate(input: {
  schoolId?: unknown;
  title?: unknown;
  words?: unknown;
  release?: unknown;
  forWhom?: unknown;
  key?: unknown;
}): Promise<ReleaseResult> {
  const checked = releaseInputOf(input);
  if (!checked.ok) return refuse(r[checked.error], checked.field);
  const u = checked.value;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return refuse(r.signIn);
  const onTeam = await onTeamWithCode(supabase);
  if (onTeam.error) {
    console.error("[rahat-updates] asking who is on the team failed:", onTeam.error.code, onTeam.error.message);
    return refuse(r.tryAgain);
  }
  if (onTeam.data !== true) return refuse(r.notFound);

  const released = await supabase.rpc("team_release_update", {
    p_school: u.schoolId,
    p_title: u.title,
    p_words: u.words,
    p_release: u.release,
    p_for: u.forWhom,
    p_key: u.key,
  });
  if (released.error) return refusal(released.error);
  // The team's page for the school lists what it released; the school's own pages read theirs on every visit.
  revalidatePath("/team", "layout");
  return { ok: true, value: undefined };
}

const t = TEAM_UPDATES_WORDS.thanks.refusals;

export type ThankResult = { ok: true; value: undefined } | { ok: false; error: string };

const no = (error: string): ThankResult => ({ ok: false, error });

/** The team links one group of feedback to one update, so the group's senders at the school read a thank-you on it. */
export async function thankSendersForUpdate(input: { updateId?: unknown; groupId?: unknown }): Promise<ThankResult> {
  const checked = thankInputOf(input);
  if (!checked.ok) return no(r.tryAgain);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return no(r.signIn);
  const onTeam = await onTeamWithCode(supabase);
  if (onTeam.error) {
    console.error("[rahat-updates] asking who is on the team failed:", onTeam.error.code, onTeam.error.message);
    return no(r.tryAgain);
  }
  if (onTeam.data !== true) return no(r.notFound);

  const linked = await supabase.rpc("team_thank_for_update", { p_update: checked.value.updateId, p_group: checked.value.groupId });
  if (linked.error) {
    switch (linked.error.hint) {
      case "rahat_update_not_team":
        return no(r.notFound);
      case "rahat_update_none":
        return no(t.gone);
      case "rahat_thanks_group":
        return no(t.group);
      default:
        console.error("[rahat-updates] linking feedback to an update failed:", linked.error.code, linked.error.message);
        return no(r.tryAgain);
    }
  }
  // The team's page shows the link; the school's own pages read their thank-you on every visit.
  revalidatePath("/team", "layout");
  return { ok: true, value: undefined };
}
