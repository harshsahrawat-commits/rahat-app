/**
 * Your bus, read for the signed-in driver or marshal (docs/transport.md,
 * "Driver and Marshal"). Every read goes through their own client, and the
 * database's own functions decide which bus is theirs today and which
 * children are on it (migration 20261223130000): nothing here narrows it.
 */

import { cache } from "react";
import { addDays } from "@/lib/attendance/register";
import { staffForPage } from "@/lib/school/staff-actor";
import { myBusSchools } from "@/lib/supabase/access";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import { isCrewJob, type CrewJob } from "./form";
import { journeysOf, movesInWords, type Journeys, type Moves } from "./your-bus";

type BusPerson = { supabase: Awaited<ReturnType<typeof createClient>>; schoolId: string };

/**
 * Who may open Your bus: a driver or a marshal of the school in the address,
 * and any of its staff while it uses transport, because a teacher can be put
 * on a bus for a day. Null for everyone else, and after a last day.
 */
export const busPersonForPage = cache(async (slug: string): Promise<BusPerson | null> => {
  const own = (await myBusSchools()).find((s) => s.slug === slug && !s.hasLeft);
  if (own) return { supabase: await createClient(), schoolId: own.id };
  const actor = await staffForPage(slug);
  if (!actor || readData(await actor.supabase.rpc("transport_on", { s: actor.schoolId })) !== true) return null;
  return { supabase: actor.supabase, schoolId: actor.schoolId };
});

/** The person's turn on a bus: which bus, which of the two jobs, and the days. */
export type Turn = { busId: string; bus: string; numberPlate: string | null; job: CrewJob; from: string; to: string | null };

export type YourBus = {
  /** Today's bus with the other of its two people, its stops, children and changes; null when they are on none. */
  today: (Turn & { other: string | null; journeys: Journeys; moves: Moves[] }) | null;
  coming: Turn[];
};

/** The person's own turns from today on, soonest first, each with whether it is today's and the other of the bus's two. */
async function turnsOf({ supabase, schoolId }: BusPerson) {
  const rows = readData(await supabase.rpc("my_bus_turns", { p_school: schoolId })) ?? [];
  return rows.flatMap((r) =>
    isCrewJob(r.job) ? [{ busId: r.bus_id, bus: r.bus, numberPlate: r.number_plate, job: r.job, from: r.valid_from, to: r.valid_to, isToday: r.is_today, other: r.with_name }] : [],
  );
}

/**
 * Today's turn and those that begin within a week, for the home page of a
 * teacher put on a bus for a day: Your bus is in no menu of theirs, so this is
 * how they find it.
 */
export async function busTurnsSoon(person: BusPerson, today: string): Promise<Turn[]> {
  const until = addDays(today, 7);
  return (await turnsOf(person)).filter((t) => t.isToday || (t.from > today && t.from <= until)).map(plain);
}

const plain = ({ busId, bus, numberPlate, job, from, to }: Turn): Turn => ({ busId, bus, numberPlate, job, from, to });

export async function readYourBus({ supabase, schoolId }: BusPerson, today: string): Promise<YourBus> {
  const at = { p_school: schoolId };
  const turns = await turnsOf({ supabase, schoolId });
  const coming = turns.filter((t) => !t.isToday).map(plain);
  const now = turns.find((t) => t.isToday);
  if (!now) return { today: null, coming };

  const [stops, children, moving] = await Promise.all([supabase.rpc("my_bus_stops", at), supabase.rpc("my_bus_children", at), supabase.rpc("my_bus_joining_leaving", at)]);
  const moves = readData(moving) ?? [];
  const already = moves.filter((m) => m.what !== "leaves" && m.on_day <= today);
  return { today: { ...now, journeys: journeysOf(readData(stops) ?? [], readData(children) ?? [], already), moves: movesInWords(moves) }, coming };
}
