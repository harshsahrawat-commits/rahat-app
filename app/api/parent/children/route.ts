import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

// A parent opening the app hits this once per session and again on each switch
// back. One cheap indexed read, no model call — sized so a flaky connection
// retrying a handful of times is never punished.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/parent/children — every child the signed-in parent is a guardian of,
 * across every school, and whether the person is also on a school's staff. The
 * child switcher's data source, and the first endpoint all three surfaces
 * (web, Android, iOS) share.
 *
 * WHOSE CHILDREN. The list is the children `parent_children_display()`
 * returns: the CALLER'S OWN confirmed children, by their guardian rows,
 * across every school (a parent has no single active school, so no school is
 * hard-coded). Until 2 October 2026 the list was every student the caller's
 * row-level rules let them read, on the reasoning that for a parent the two
 * are the same. For a member of staff they are not: staff read their whole
 * school, so a teacher who opened the parent pages saw every child of the
 * school as "Your children" (#202, gap 5). The owner decided the parent side
 * shows only a person's own children, so the students read is now limited to
 * the ids the display function names, and row-level security still applies
 * underneath it.
 *
 * THE DISPLAY FIELDS come from the same function. `schools`, `sections` and
 * `enrollments` admit only staff, which a parent never is, so the school name
 * and the Section's label are not reachable through the parent's own reads.
 * `parent_children_display()` (migration 20260805130000, last changed by
 * 20261202200000) is SECURITY DEFINER, takes no arguments, and returns seven
 * columns for the caller's own children: the child, the school and its name,
 * the Section's label, whether he is still at the school, and, for a child
 * who has left, his last day and the last day his family reads him (the school's days on, 90 by default).
 * Both display fields are nullable: a child with no place in a Section in the
 * school's current session has no label.
 *
 * STAFF. `staff` says whether the caller holds a staff row (row-level rules let
 * a member of staff read their own). The parent pages send a member of staff
 * with no family here back to their own home (the owner's decision, #202).
 *
 * NAME. `name` is the name the school recorded for the caller on their own
 * guardian record, for the foot of the side menu, where staff see their own
 * name (#446). A parent reads their own guardian rows once they have said yes
 * to a child (guardians_select_parent). A parent at two schools has a row at
 * each; the first one recorded gives the name. It is left out when there is
 * none, and when that read fails: the menu then shows the address they sign
 * in with, as before, rather than losing the children.
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) {
    return json({ ok: false, error: "Sign in again." }, 401);
  }

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(retryAfterSec),
    });
  }

  const [{ data: display, error: displayError }, { data: staffRows, error: staffError }, { data: onBus, error: busError }, guardians] = await Promise.all([
    session.supabase.rpc("parent_children_display"),
    session.supabase.from("staff").select("id").eq("user_id", session.user.id).limit(1),
    session.supabase.rpc("my_bus_schools"),
    session.supabase
      .from("guardians")
      .select("full_name")
      .eq("user_id", session.user.id)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(5),
  ]);
  if (displayError || staffError || busError) return failed(session.user.id, displayError ?? staffError ?? busError);
  if (guardians.error) console.error("[parent/children] name read failed:", guardians.error);
  const name = (guardians.data ?? []).map((g) => g.full_name?.trim()).find((n) => n) || undefined;

  const labels = new Map(
    (display ?? []).map((row) => [
      row.student_id,
      {
        schoolName: row.school_name,
        classLabel: row.class_label,
        lastDay: row.last_day,
        readsUntil: row.reads_until,
        atSchool: row.at_school,
      },
    ]),
  );
  // A driver or a marshal is staff too, by a sign-in kept apart from the others' (docs/transport.md).
  const staff = (staffRows ?? []).length > 0 || (onBus ?? []).some((s) => !s.has_left);
  if (labels.size === 0) return json({ ok: true, staff, name, children: [] });

  const { data, error } = await session.supabase
    .from("students")
    .select("id, full_name, school_id, verified_at")
    .in("id", [...labels.keys()])
    .is("archived_at", null)
    .order("full_name", { ascending: true });
  if (error) return failed(session.user.id, error);

  // Whether each child's school keeps fees, and its library, in Rahat, so the
  // side menu shows Fees and Library only then (docs/fees.md, part 6, check 10;
  // docs/library.md, part 10). A failed read hides the row;
  // for the library it is null, so the Library page asks again instead of
  // saying the school keeps none.
  const schools = [...new Set((data ?? []).map((row) => row.school_id))];
  const onAt = async (module: "fees_on" | "library_on") =>
    new Map(
      await Promise.all(
        schools.map(async (school) => {
          const { data: on, error: onError } = await session.supabase.rpc(module, { s: school });
          if (onError) console.error(`[parent/children] ${module} read failed:`, onError);
          return [school, onError ? null : on === true] as const;
        }),
      ),
    );
  const [feesOn, libraryOn] = await Promise.all([onAt("fees_on"), onAt("library_on")]);

  return json({
    ok: true,
    staff,
    name,
    children: (data ?? []).map((row) => ({
      id: row.id,
      fullName: row.full_name,
      schoolId: row.school_id,
      schoolName: labels.get(row.id)?.schoolName ?? null,
      classLabel: labels.get(row.id)?.classLabel ?? null,
      // "Confirmation state" in the sense the record uses it: a human verifier
      // signed this identity off. Nothing displays as confirmed without one.
      identityConfirmed: row.verified_at !== null,
      identityConfirmedAt: row.verified_at,
      // A child who has left: his last day, and the last day his family reads
      // him (the school's days on, 90 by default); the list leaves him out after that (the leaving
      // plan, Part 8). The Rahat bar follows atSchool.
      lastDay: labels.get(row.id)?.lastDay ?? null,
      readsUntil: labels.get(row.id)?.readsUntil ?? null,
      atSchool: labels.get(row.id)?.atSchool ?? true,
      fees: feesOn.get(row.school_id) ?? false,
      library: libraryOn.get(row.school_id) ?? null,
    })),
  });
}

/** A read failed: never the parent's fault, so the rate slot goes back and the
 *  answer is "couldn't load", never an empty family. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/children] read failed:", error);
  return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
}

/** Every parent response is private and uncacheable — one family's register. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
