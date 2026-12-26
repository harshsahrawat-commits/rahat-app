/**
 * The reads behind School set-up › Clubs, houses and teams › House points:
 * each running house with its total of the current session
 * (house_points_totals()), the entries behind the totals, newest first, and
 * the days points may be given for. Read with the admin's own client, whom
 * alone the database shows the entries; a failed read throws
 * (readData), so a house never looks to have none because a read failed.
 */

import { isHouseColour, type HouseColour } from "@/lib/school/student-groups";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { todayInIndia } from "../../subjects/logic";
import type { HouseView } from "../houses/read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type PointsEntry = {
  id: string;
  /** The day the house earned them. */
  on: string;
  house: { name: string; colour: HouseColour | null; closed: boolean };
  points: number;
  reason: string | null;
  /** The day the admin took them back; null while they count. */
  takenBackOn: string | null;
};

export type PointsPage = {
  /** The session the school is in, with the first and the last day points may be given for: none (`to` before `from`) until it begins. */
  session: { name: string; from: string; to: string } | null;
  houses: (HouseView & { points: number })[];
  entries: PointsEntry[];
  /** Older entries are there and not listed. */
  more: boolean;
};

/** The entries listed until the admin asks for all of them. */
export const NEWEST = 100;
const PAGE_SIZE = 1000;

async function readEntries(supabase: ServerSupabase, schoolId: string, from: string, to: string, all: boolean) {
  const page = async (first: number, size: number) =>
    readData(
      await supabase
        .from("house_points")
        .select("id, group_id, points, reason, given_on, taken_back_at")
        .eq("school_id", schoolId)
        .gte("given_on", from)
        .lte("given_on", to)
        .order("given_on", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(first, first + size - 1),
    ) ?? [];
  if (!all) return page(0, NEWEST + 1);
  const rows: Awaited<ReturnType<typeof page>> = [];
  for (;;) {
    const next = await page(rows.length, PAGE_SIZE);
    if (next.length === 0) return rows;
    rows.push(...next);
  }
}

export async function readPointsPage(supabase: ServerSupabase, schoolId: string, all: boolean, today: string): Promise<PointsPage> {
  const [sessionsRes, schoolRes, groupsRes, totalsRes] = await Promise.all([
    supabase.from("academic_sessions").select("id, name, starts_on, ends_on").eq("school_id", schoolId),
    supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
    supabase.from("student_groups").select("id, name, colour, closed_on").eq("school_id", schoolId).eq("kind", "house").order("name"),
    supabase.rpc("house_points_totals", { p_school: schoolId }),
  ]);
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const session = (readData(sessionsRes) ?? []).find((s) => s.id === currentId) ?? null;
  const groups = (readData(groupsRes) ?? []).map((g) => ({ id: g.id, name: g.name, colour: isHouseColour(g.colour) ? g.colour : null, closed: g.closed_on !== null }));
  const totals = new Map((readData(totalsRes) ?? []).map((t) => [t.group_id, t.points] as const));
  const houses = groups.flatMap((g) => (g.closed ? [] : [{ id: g.id, name: g.name, colour: g.colour, points: totals.get(g.id) ?? 0 }]));
  if (!session) return { session: null, houses, entries: [], more: false };

  const rows = await readEntries(supabase, schoolId, session.starts_on, session.ends_on, all);
  const byId = new Map(groups.map((g) => [g.id, g] as const));
  const entries = rows.map((r) => {
    const house = byId.get(r.group_id);
    return {
      id: r.id,
      on: r.given_on,
      house: { name: house?.name ?? "", colour: house?.colour ?? null, closed: house?.closed ?? false },
      points: r.points,
      reason: r.reason,
      takenBackOn: r.taken_back_at === null ? null : todayInIndia(new Date(r.taken_back_at)),
    };
  });
  return {
    session: { name: session.name, from: session.starts_on, to: session.ends_on < today ? session.ends_on : today },
    houses,
    entries: all ? entries : entries.slice(0, NEWEST),
    more: !all && entries.length > NEWEST,
  };
}
