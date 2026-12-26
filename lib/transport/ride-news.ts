/**
 * The news of the children's changed buses for the school's staff
 * (docs/transport.md, part 3): whoever keeps transport, the principal and the
 * child's Class teacher. The home page's "For your information" reads the last
 * 30 days (lib/waiting/bus-change-item.ts) and the day's list one day
 * (app/[school]/bus-changes). A family reads its own child's in GET
 * /api/parent/waiting.
 *
 * Who hears of a change is the database's answer, bus_rides_changed(), which
 * answers no rows at a school without the transport module, so nothing more is
 * asked there. A failed read throws, through readData(): "no change" must
 * never stand for "couldn't read".
 *
 * Server-only.
 */

import { everyRow } from "@/lib/fees/reads";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { namesToRead } from "@/lib/waiting/bus-change-item";
import { asStaff, toRideChanges, type RideChange } from "./ride-changes";

type Reader = Pick<StaffActor, "supabase" | "schoolId">;

const IDS_A_READ = 50;

/** The changes saved from a moment on, before another when one is given, for the children this person looks after; the newest first. */
export async function readRideChangesForStaff(actor: Reader, since: string, before?: string): Promise<RideChange[]> {
  const { supabase, schoolId } = actor;
  // One save can touch every child on the buses, past the 1,000 rows one
  // request returns, so page by page, in an order that leaves no two rows tied.
  const rows = await everyRow((from, to) => {
    const asked = supabase.rpc("bus_rides_changed", { p_school: schoolId, p_since: since });
    return (before ? asked.lt("changed_at", before) : asked)
      .order("changed_at", { ascending: false })
      .order("student_id", { ascending: true })
      .order("trip", { ascending: false })
      .order("valid_from", { ascending: true })
      .range(from, to);
  });
  if (rows.length === 0) return [];
  const [keeps, leads, inMyClass] = await Promise.all([
    supabase.rpc("schools_i_keep_transport").then(readData),
    supabase.rpc("schools_i_principal").then(readData),
    supabase.rpc("children_i_class_teach").then(readData),
  ]);
  return toRideChanges(asStaff(rows, { wholeSchool: [...(keeps ?? []), ...(leads ?? [])].includes(schoolId), inMyClass: inMyClass ?? [] }));
}

/** The changes since a moment, with the names the staff's items say. */
export async function busNews(actor: Reader, since: string): Promise<{ changes: RideChange[]; names: Map<string, string> }> {
  const changes = await readRideChangesForStaff(actor, since);
  const ids = namesToRead(changes);
  const parts = Array.from({ length: Math.ceil(ids.length / IDS_A_READ) }, (_, i) => ids.slice(i * IDS_A_READ, (i + 1) * IDS_A_READ));
  const read = await Promise.all(
    parts.map(async (part) => readData(await actor.supabase.from("students").select("id, full_name").eq("school_id", actor.schoolId).in("id", part)) ?? []),
  );
  return { changes, names: new Map(read.flat().map((c) => [c.id, c.full_name])) };
}
