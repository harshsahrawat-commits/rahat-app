import { redirect } from "next/navigation";
import { currentSchool } from "@/lib/supabase/access";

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
// In M1 every staff user belongs to exactly one school, so this always lands
// directly. (Multi-school users — founder/support, post-M1 — will get a picker.)
export default async function AppEntry() {
  const school = await currentSchool();
  if (!school) redirect("/parent");
  redirect(`/${school.slug}`);
}
