import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { isBusKind, type BusKind } from "@/lib/school/bus-kinds";
import { codeStepDue, teamCodeTyped } from "./team-code-step";

/**
 * What a server action answers when it could not read who is asking (#33).
 * Actions find who is asking in the school named in the address
 * (staffForAction in lib/school/staff-actor.ts), never from a person's first
 * staff row (#312).
 */
export const COULDNT_REACH = "Couldn't reach Rahat just now. Try again.";

/**
 * The signed-in user's account kind (staff.role) in one school, or null when
 * they have no staff row there. Scoped to the school in the address, never
 * any school the person belongs to (#312). A failed read THROWS (to the
 * "couldn't load" boundary) instead of passing for "no role": the admin's
 * set-up area is gated on this, and a database hiccup must not look like
 * "this page doesn't exist" (issue #33).
 */
export async function staffRoleIn(schoolId: string): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const row = readData(
    await supabase
      .from("staff")
      .select("role")
      .eq("school_id", schoolId)
      .eq("user_id", user.id)
      .maybeSingle(),
  );
  return row?.role ?? null;
}

/**
 * Resolve a /[school] route slug to its id, scoped to the signed-in user's
 * membership. `schools` RLS is `is_school_staff(id)`, so a slug the user does
 * not belong to, a school whose staff they have left (#307), or a forged/typo
 * slug returns null — a wrong school in the address yields nothing rather than
 * another school's data, and never reveals whether that school exists. A failed read throws instead of returning null, so it
 * shows "couldn't load, try again", not "Page not found" on the person's own
 * school (issue #33). Cached per request so the layout's guard and a page's
 * read share one query (RSC-only; not used in the action path, so the
 * cross-test cache concern doesn't apply).
 */
export const schoolBySlug = cache(
  async (slug: string): Promise<{ id: string; slug: string } | null> => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const row = readData(
      await supabase.from("schools").select("id, slug").eq("slug", slug).maybeSingle(),
    );
    return row ?? null;
  },
);

export type MySchool = {
  id: string;
  slug: string;
  name: string;
  /** staff.role there: the person's account kind in that school. */
  role: string;
  /** Their last day there, or null while no last day is set. */
  leftOn: string | null;
  /** Whether that last day has passed, by the date in India. */
  hasLeft: boolean;
};

/**
 * Every school the signed-in person has a staff row in, by name, with their
 * account kind there and whether their last day has passed (my_schools(),
 * migration 20261026120000). It reads only the person's own rows, so it still
 * finds a school they have left, which the schools rule no longer shows them
 * (#307): /app sends a person to the right school or lets them choose (#312),
 * and the school layout tells a leaver their time there has ended.
 *
 * [] when nobody is signed in, or for a parent. A failed read THROWS (issue
 * #33): /app must not send a teacher to the parent page because the database
 * hiccupped. Cached per request, so the layout's checks share one call
 * (RSC-only, like schoolBySlug).
 */
export const mySchools = cache(async (): Promise<MySchool[]> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const rows = readData(await supabase.rpc("my_schools"));
  return (rows ?? []).map((r) => ({
    id: r.school_id,
    slug: r.slug,
    name: r.name,
    role: r.role,
    leftOn: r.left_on,
    hasLeft: r.has_left,
  }));
});

/** A school the signed-in person is a driver or a marshal at, by a sign-in that opens their own bus alone. */
export type MyBusSchool = MySchool & {
  /** Rahat's key for their kind of account, which stands in for the role of an ordinary member of staff. */
  role: BusKind;
  /** Their own name on the school's staff record. */
  fullName: string;
};

/**
 * The schools the signed-in person is a driver or a marshal at (Harsh, 22
 * December 2026; my_bus_schools(), migration 20261223130000). Their account
 * is not in mySchools(): it opens their own bus and nothing else of the
 * school, so no page asks for them by accident (docs/transport.md). A school
 * they have left is in it too, for its farewell.
 *
 * [] when nobody is signed in, and for everyone else. A failed read THROWS
 * (issue #33), like mySchools(). Cached per request, for the same reasons.
 */
export const myBusSchools = cache(async (): Promise<MyBusSchool[]> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const rows = readData(await supabase.rpc("my_bus_schools"));
  return (rows ?? []).flatMap((r) =>
    isBusKind(r.kind) ? [{ id: r.school_id, slug: r.slug, name: r.name, role: r.kind, fullName: r.full_name, leftOn: r.left_on, hasLeft: r.has_left }] : [],
  );
});

/**
 * Whether a school address exists at all, whoever runs it (#228). Only asked
 * after schoolBySlug() found nothing, so that a refusal can say "This page
 * belongs to a school you don't work at" (or, to a parent, that the page is
 * for the school's staff) instead of "This page doesn't exist". It answers that
 * one question and nothing else about the school (school_exists(), migration
 * 20261003120000). A failed read answers false: the page then says it doesn't
 * exist, which reveals nothing.
 *
 * Nobody signed in answers false without asking: only signed-in people may run
 * school_exists(), so the database would refuse and log it (#373), and the
 * layout sends a signed-out visitor to sign-in anyway. With no session,
 * getUser() answers from the cookies without a call to the Auth server.
 */
export const schoolExists = cache(async (slug: string): Promise<boolean> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const res = await supabase.rpc("school_exists", { p_slug: slug });
  return !res.error && res.data === true;
});

/**
 * Whether the signed-in person is on the Rahat team: Rahat's own people, who
 * hold each school's onboarding case file and are on no school's staff
 * (is_rahat_team(), migration 20261124010000; docs/adapting-plan.md, section
 * 5.1). The team's pages under /team are gated on it, and /app sends a
 * member there.
 *
 * False when nobody is signed in. A failed read THROWS (issue #33): the team
 * area must not say "This page doesn't exist" to its own member because the
 * database hiccupped. This decides only what a page shows; what a person may
 * read of a case is decided in the database, where the Rahat team's own
 * functions ask the same question and nobody holds a right on a case table.
 * Cached per request, so the layout and its page share one call (RSC-only,
 * like schoolBySlug).
 */
export const isRahatTeam = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  return readData(await supabase.rpc("is_rahat_team")) === true;
});

/**
 * Whether the signed-in person is on the Rahat team's list today, however
 * they signed in: asked of team_member_name() (migration 20261124010000),
 * which answers with the member's name for a sign-in at any level, while
 * is_rahat_team() answers no until the authenticator app's code is typed
 * (#1003). It only decides where a page sends someone who still owes the
 * code, such as a member whose sign-in began with an emailed code from
 * before they joined the team; it opens nothing of the team's. False when
 * nobody is signed in. A failed read THROWS (issue #33). Cached per request.
 */
export const onTeamList = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  return readData(await supabase.rpc("team_member_name")) != null;
});

/**
 * Whether this sign-in has passed the Rahat team's second step, the code from
 * an authenticator app typed after the password (#1003, Harsh, 21 December
 * 2026). Supabase marks such a sign-in `aal2`; one that stopped after the
 * password is `aal1`. Read from the sign-in's claims through getClaims(),
 * which checks the token's signature, so a cookie someone edited by hand
 * never passes. The team's layout sends a member whose sign-in is not `aal2`
 * to /sign-in/team/code, and each team page shows nothing until it is.
 * False when nobody is signed in or the claims cannot be checked. Cached per
 * request, so the layout and its page share one check.
 */
export const hasTypedTeamCode = cache(async (): Promise<boolean> => teamCodeTyped(await createClient()));

/**
 * Whether this sign-in still owes the Rahat team's second step: it began with
 * the password and the authenticator app's code has not been typed (#1003).
 * Read from the sign-in's checked claims, never from is_rahat_team(), which
 * answers no until the code is typed. The code page shows its form only then,
 * the team's layout sends such a sign-in to the code page before anything
 * else, and /app sends it to the team's area. Cached per request.
 */
export const teamCodeStepDue = cache(async (): Promise<boolean> => codeStepDue(await createClient()));
