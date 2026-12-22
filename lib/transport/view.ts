/**
 * A school's buses as the Transport pages show them (docs/transport.md): who
 * drives a bus today, who its marshal is, and who is to have either job next.
 * Built from the rows the database answers (lib/transport/reads.ts).
 *
 * Pure, so it is tested without a database.
 */

import type { CrewJob } from "./form";

/** One turn on a bus as bus_crew_of() answers it: from a day, until a day or open. */
export type CrewTurn = { busId: string; job: CrewJob; staffId: string; from: string; to: string | null };

/** A person's turn with their name. */
export type NamedTurn = { staffId: string; name: string; from: string; to: string | null };

/** A job on a bus today, and the turns to come. */
export type JobView = { now: NamedTurn | null; next: NamedTurn[] };

/** Who has a job on a bus on `today`, and who is to have it later, earliest first. */
export function jobOn(turns: readonly CrewTurn[], names: ReadonlyMap<string, string>, busId: string, job: CrewJob, today: string): JobView {
  const mine = turns
    .filter((t) => t.busId === busId && t.job === job && (t.to === null || t.to >= today))
    .sort((a, b) => a.from.localeCompare(b.from))
    .map((t) => ({ staffId: t.staffId, name: names.get(t.staffId) ?? "", from: t.from, to: t.to }));
  return { now: mine.find((t) => t.from <= today) ?? null, next: mine.filter((t) => t.from > today) };
}

/** Names as people number their buses: Bus 4 before Bus 10. */
export function byBusName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, "en-IN", { numeric: true, sensitivity: "base" });
}

/** A colleague who can be put on a bus: whoever works at the school today or is to join. */
export type BusStaff = {
  id: string;
  name: string;
  post: string | null;
  /** Holds one of the school's bus titles (Driver, Conductor, Bus Attendant). */
  busTitle: boolean;
  /** The bus they are on today or from a coming day, when there is one. */
  onBus: string | null;
};

/** The keys Rahat gives the bus titles it ships (lib/school/presets.ts), whatever a school renames them. */
export const BUS_TITLES: readonly string[] = ["driver", "conductor", "bus_attendant"];

export type StaffSource = {
  id: string;
  full_name: string | null;
  left_on: string | null;
  staff_designations: { name: string | null; built_in_key: string | null } | null;
};

/**
 * The people to choose a driver or marshal from, by name: those with a bus
 * title and everyone else. Someone whose last day has passed, or with no name
 * yet, is left out.
 */
export function staffToChoose(rows: readonly StaffSource[], turns: readonly CrewTurn[], buses: readonly { id: string; name: string }[], today: string): BusStaff[] {
  const busName = new Map(buses.map((b) => [b.id, b.name]));
  const onBus = new Map<string, string>();
  for (const t of [...turns].sort((a, b) => a.from.localeCompare(b.from))) {
    if ((t.to === null || t.to >= today) && !onBus.has(t.staffId)) onBus.set(t.staffId, busName.get(t.busId) ?? "");
  }
  return rows
    .filter((r) => (r.left_on === null || r.left_on >= today) && (r.full_name ?? "").trim() !== "")
    .map((r) => ({
      id: r.id,
      name: r.full_name!.trim(),
      post: r.staff_designations?.name?.trim() || null,
      busTitle: BUS_TITLES.includes(r.staff_designations?.built_in_key ?? ""),
      onBus: onBus.get(r.id) || null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en-IN", { sensitivity: "base" }) || a.id.localeCompare(b.id));
}
