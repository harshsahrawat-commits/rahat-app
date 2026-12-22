import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import NotFoundView, { NotFoundHeader } from "@/components/app/NotFoundView";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { TEAM_CODE_SIGN_IN } from "@/lib/feature-flags";
import { hasTypedTeamCode, isRahatTeam, onTeamList, teamCodeStepDue } from "@/lib/supabase/access";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import { TEAM_COPY } from "./team-view";

/**
 * The Rahat team's own area: Rahat's people, who are on no school's staff and
 * hold each school's onboarding case file (docs/adapting-plan.md, section
 * 5.1; the owner's decisions 8 and 18). They sign in at the team's password
 * page (no emailed code opens a team account), then type the code from their
 * authenticator app (#1003), and /app sends them here. A member whose sign-in
 * stopped after the password is sent back to type the code.
 *
 * FOR THE TEAM ONLY. Anyone else who types this address, a school's admin and
 * principal included, is told the page doesn't exist: the case file is not
 * theirs to know of. That view is RETURNED, never raised with notFound(), for
 * the reason app/[school]/layout.tsx gives (a notFound() thrown from a layout
 * paints an unstyled page). It is not what keeps a case safe either: nobody
 * holds a right on a case table, and the Rahat team's functions that reach
 * one (case_rows() and the rest) ask the same question. Each page checks
 * again because Next builds a page whether or not its layout renders it.
 *
 * Not indexed: this is Rahat's own working area behind a session.
 */
export async function generateMetadata(): Promise<Metadata> {
  const member = await isRahatTeam();
  return {
    title: member ? TEAM_COPY.tabTitle : "Page not found — Rahat",
    robots: { index: false, follow: false },
  };
}

export default async function TeamLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Belt and braces: middleware already sends a signed-out visitor to sign in.
  if (!user) redirect("/sign-in");

  // A sign-in that began with the password and has not typed the
  // authenticator app's code yet types it first (#1003), before the database
  // is asked who is on the team: is_rahat_team() answers no until the code is
  // typed. Only the team can sign in with a password, so nobody else is sent
  // to the code step.
  if (await teamCodeStepDue()) redirect(TEAM_CODE_SIGN_IN);
  // So does a member on the team's list whose sign-in has not typed the code
  // by another way in (an emailed code from before they joined the team): the
  // code page asks them to sign in again with the password.
  if (!(await hasTypedTeamCode()) && (await onTeamList())) redirect(TEAM_CODE_SIGN_IN);

  if (!(await isRahatTeam())) {
    return (
      <>
        <NotFoundHeader />
        <main id="main">
          <NotFoundView actionLabel="Home" />
        </main>
      </>
    );
  }

  // Belt and braces: the password alone opens nothing here (#1003).
  if (!(await hasTypedTeamCode())) redirect(TEAM_CODE_SIGN_IN);

  // The member's own name as the team recorded it; their address stands in
  // when it is empty. Asked of team_member_name(): nobody holds a right on
  // the team's list itself, a member included.
  const name = readData(await supabase.rpc("team_member_name")) || user.email || "";

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-border bg-bg/95 backdrop-blur-sm">
        <div className={`${PAGE_GUTTER} flex h-16 items-center justify-between gap-6`}>
          {/* Written out, not TEAM_HOME, so the product map reads where it leads. */}
          <Link
            href="/team"
            aria-label="Rahat team, home"
            className="flex items-baseline gap-3 leading-none"
          >
            <span className="font-wordmark text-[24px] font-semibold tracking-tight text-text">Rahat</span>
            <span className="text-[15px] font-medium text-muted">{TEAM_COPY.area}</span>
          </Link>
          <div className="flex min-w-0 items-center gap-5">
            <span className="truncate text-[15px] text-muted">{name}</span>
            <form action={signOut}>
              <button
                type="submit"
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text transition-colors duration-150 hover:border-muted"
              >
                {TEAM_COPY.signOut}
              </button>
            </form>
          </div>
        </div>
      </header>
      <main id="main" className={`${PAGE_GUTTER} py-8 sm:py-12`}>
        {children}
      </main>
    </>
  );
}
