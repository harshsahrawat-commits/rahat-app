/**
 * Your bus, read for the signed-in driver or marshal (docs/transport.md,
 * "Driver and Marshal"). Every read goes through their own client, and the
 * database's own functions decide which bus is theirs today, which children
 * are on it and what of them each may read (migrations 20261223130000 and
 * 20261224030000): nothing here narrows it.
 */

import { cache } from "react";
import { addDays } from "@/lib/attendance/register";
import { staffForPage } from "@/lib/school/staff-actor";
import { myBusSchools } from "@/lib/supabase/access";
import { readData } from "@/lib/supabase/read-guard";
import { createClient } from "@/lib/supabase/server";
import type { BusDay } from "./bus-day";
import { readBusDay } from "./bus-day-read";
import { isCrewJob, type CrewJob } from "./form";
import { movesInWords, type Moves } from "./your-bus";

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
  /** Today's bus with the other of its two people, its day so far and its changes; null when they are on none. */
  today: (Turn & { other: string | null; day: BusDay; moves: Moves[] }) | null;
  /** Their bus was removed while its children were on the road: that journey, until it is empty. */
  stillOut: { job: CrewJob; day: BusDay } | null;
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

export async function readYourBus({ supabase, schoolId }: BusPerson): Promise<YourBus> {
  const turns = await turnsOf({ supabase, schoolId });
  const coming = turns.filter((t) => !t.isToday).map(plain);
  const now = turns.find((t) => t.isToday);
  if (!now) return { today: null, stillOut: await stillOutOf({ supabase, schoolId }), coming };

  const [day, moving] = await Promise.all([readBusDay(supabase, schoolId), supabase.rpc("my_bus_joining_leaving", { p_school: schoolId })]);
  return { today: { ...now, day, moves: movesInWords(readData(moving) ?? []) }, stillOut: null, coming };
}

/**
 * A removed bus is in nobody's turns, but the database keeps the journey it is
 * on for its two people until it is empty. It does not say which of the two
 * they are: only the marshal is answered what keeps each child safe
 * (bus_safety()).
 */
async function stillOutOf({ supabase, schoolId }: BusPerson): Promise<YourBus["stillOut"]> {
  if ((readData(await supabase.rpc("my_bus_journeys", { p_school: schoolId })) ?? []).length === 0) return null;
  const day = await readBusDay(supabase, schoolId);
  return { job: day.safety.length > 0 ? "marshal" : "driver", day };
}
