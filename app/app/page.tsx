import { redirect } from "next/navigation";
import { myBusSchools, mySchools, onTeamList, teamCodeStepDue } from "@/lib/supabase/access";
import { entryFor } from "./entry";
import SchoolChooser from "./SchoolChooser";

// /app is the stable entry point — sign-in, the auth callback, and the header
// logo all point here. Middleware already enforces auth, so everyone arriving
// here is signed in. What this page decides is WHICH surface they belong to.
//
// THE FORK. School membership is the discriminator: a member of a school is
// staff and goes to /[school]; everyone else is a parent and goes to /parent.
// Parents have no staff row and no school membership by design — that is the
// whole shape of the parent model, not an edge case.
//
// The old fallback here was /sign-in, and it was a loop: middleware redirects a
// signed-in user off /sign-in back to /app, which sent them to /sign-in again.
// It was never hit only because no parent surface existed to arrive from.
//
// A user who is BOTH staff and parent lands on the staff dashboard. Accepted
// for this slice — /parent stays reachable directly.
//
// A DRIVER OR A MARSHAL (Harsh, 22 December 2026) is staff too, by a sign-in
// that opens their own bus alone, so myBusSchools() is asked beside
// mySchools(): without it /app would take Ramesh (driver) for a parent.
//
// WHICH SCHOOL (#312, #307): entryFor() in ./entry.ts. One school, straight
// there; several, the one a remembered address names or a choice; a school
// they have left, only when they work nowhere else, for its farewell.
//
// THE RAHAT TEAM. Rahat's own people are on no school's staff, so before
// someone with no school to go to is taken for a parent, the database is
// asked whether they are on the Rahat team's list (onTeamList(), which
// answers before the authenticator app's code is typed, unlike
// is_rahat_team(), #1003), and a member goes to the team's area, /team,
// where the team's layout asks for the code. A sign-in that began with the
// password goes there too: only the team can sign in with a password. Staff are
// never asked: their school answers first, and a sign-in costs them no extra
// question.
//
// A REMEMBERED ADDRESS. The auth callback and middleware hand over the address
// a person was heading for as ?next. This is the one place that knows their
// school, so it is the one place that decides whether to honour it:
// destinationFor() goes there only when it is beneath their own school (or the
// parent surface), and otherwise home. Honouring it blindly is how a sign-in
// begun at /login ended on "Page not found".
export default async function AppEntry({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  // A repeated ?next param arrives as an array — take the first string.
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const schools = [...(await mySchools()), ...(await myBusSchools())];
  const onTeam = schools.every((s) => s.hasLeft) && ((await teamCodeStepDue()) || (await onTeamList()));
  const entry = entryFor(next, schools, onTeam);
  if ("choose" in entry) return <SchoolChooser schools={entry.choose} />;
  // An admin's home is the school's set-up area (lib/redirects.ts).
  redirect(entry.goTo);
}
