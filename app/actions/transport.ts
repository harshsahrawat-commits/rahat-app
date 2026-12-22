"use server";

/**
 * The Transport pages' saves (docs/transport.md, part 2): whoever keeps
 * transport, and the admin, add, change and remove a bus, and name its driver
 * and marshal for good or for some days. Each runs from a SaveForm
 * (components/app/SaveForm.tsx) or a Remove box and answers with the page's
 * address, with ?saved or ?error=<word> (lib/transport/words.ts,
 * TRANSPORT_ERRORS), which the form opens.
 *
 * The database holds every rule (migration 20261223090000): who may write
 * (the bus tables' write rules, schools_i_keep_transport()), a name used
 * once, seats that never fall below the children riding, and one person with
 * one job on one bus at a time (set_bus_crew()). It writes every change in the
 * log itself (bus_changes). The checks here come first only so a mistake
 * arrives in plain words.
 *
 * Removing sets removed_at and erases nothing: a child's past places are read
 * through the bus they rode.
 *
 * The school comes from the address (#34), and the person is re-read from
 * their sign-in (staffForAction, supabase.auth.getUser()). A read that fails
 * answers "try again", never a wrong refusal (#142).
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { saveMark } from "@/lib/fees/plan-form";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { BUS_NAME_MAX, NOBODY, changeDaysFrom, isCrewJob, nameFrom, plateFrom, seatsFrom } from "@/lib/transport/form";
import type { TransportError } from "@/lib/transport/words";

type Outcome = { ok: true } | { ok: false; error: TransportError };

const no = (error: TransportError): Outcome => ({ ok: false, error });

/** The database's refusals (their hints), as the page's words. */
const REFUSALS: Readonly<Record<string, TransportError>> = {
  transport_not_yours: "not_yours",
  transport_removed: "removed",
  bus_has_routes: "has_routes",
  bus_full: "seats_taken",
  bus_day: "day",
  bus_crew_begun: "crew_begun",
  bus_crew_not_here: "crew_not_here",
  bus_crew_elsewhere: "crew_elsewhere",
};

function refused(error: { code?: string; hint?: string | null }, what: string): Outcome {
  const known = error.hint ? REFUSALS[error.hint] : undefined;
  if (known) return no(known);
  if (error.code === "23505") return no("name_taken");
  if (error.code === "42501") return no("not_yours");
  console.error(`[transport] ${what} failed:`, error);
  return no("try_again");
}

/** The person and the school, or why not. */
async function who(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: TransportError }> {
  const got = await staffForAction(slug);
  if (got.ok) return got;
  return { ok: false, error: got.refusal === "sign_in" ? "sign_in" : got.refusal === "try_again" ? "try_again" : "not_yours" };
}

/**
 * The page's address with the outcome, for the form to open. A save made
 * further down the page names its part (at), so the page opens there and says
 * the outcome there. The address carries a value new on every save (n), so
 * the load is never only a jump to the #part (#252).
 */
function answer(slug: string, path: string, outcome: Outcome, at?: string): string {
  revalidatePath(`/${slug}/transport`, "layout");
  const query = `${outcome.ok ? "saved=1" : `error=${outcome.error}`}${at ? `&at=${at}` : ""}&n=${saveMark()}`;
  return `/${slug}/transport${path}?${query}${at ? `#${at}` : ""}`;
}

const busPath = (busId: string) => (isUuid(busId) ? `/buses/${busId}` : "");

/** What a change of one row answered: no row means it is not this person's to change, or not there. */
function changed(got: { data: unknown[] | null; error: { code?: string; hint?: string | null } | null }, what: string): Outcome {
  if (got.error) return refused(got.error, what);
  return got.data && got.data.length > 0 ? { ok: true } : no("not_yours");
}

// ─── a bus ──────────────────────────────────────────────────────────────────

type BusBoxes = { name: string; number_plate: string | null; seats: number };

function busFrom(form: FormData): BusBoxes | { error: TransportError } {
  const name = nameFrom(form.get("name"), BUS_NAME_MAX);
  if (!name) return { error: "bus_name" };
  const plate = plateFrom(form.get("plate"));
  if (plate === undefined) return { error: "plate" };
  const seats = seatsFrom(form.get("seats"));
  if (!seats) return { error: "seats" };
  return { name, number_plate: plate, seats };
}

/** Adds a bus, and opens its page. */
export async function addBus(slug: string, form: FormData): Promise<string> {
  const got = await insertBus(slug, form);
  return got.ok ? answer(slug, busPath(got.id), { ok: true }) : answer(slug, "", got);
}

async function insertBus(slug: string, form: FormData): Promise<{ ok: true; id: string } | { ok: false; error: TransportError }> {
  const me = await who(slug);
  if (!me.ok) return me;
  const bus = busFrom(form);
  if ("error" in bus) return { ok: false, error: bus.error };
  const { data, error } = await me.actor.supabase
    .from("buses")
    .insert({ school_id: me.actor.schoolId, ...bus })
    .select("id")
    .single();
  if (error) {
    const outcome = refused(error, "adding a bus");
    return outcome.ok ? { ok: false, error: "try_again" } : outcome;
  }
  return { ok: true, id: data.id };
}

/** Changes a bus's name, number plate and seats. */
export async function changeBus(slug: string, busId: string, form: FormData): Promise<string> {
  return answer(slug, busPath(busId), await saveBus(slug, busId, form));
}

async function saveBus(slug: string, busId: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!isUuid(busId)) return no("try_again");
  const bus = busFrom(form);
  if ("error" in bus) return no(bus.error);
  const { supabase, schoolId } = me.actor;
  return changed(await supabase.from("buses").update(bus).eq("id", busId).eq("school_id", schoolId).select("id"), "changing a bus");
}

/** Takes a bus with no route left out of use, and opens the list of buses. */
export async function removeBus(slug: string, busId: string): Promise<string> {
  const outcome = await endBus(slug, busId);
  return answer(slug, outcome.ok ? "" : busPath(busId), outcome);
}

async function endBus(slug: string, busId: string): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!isUuid(busId)) return no("try_again");
  const { supabase, schoolId } = me.actor;
  return changed(await supabase.from("buses").update({ removed_at: new Date().toISOString() }).eq("id", busId).eq("school_id", schoolId).select("id"), "removing a bus");
}

// ─── its driver and marshal ─────────────────────────────────────────────────

/** From a day, until a day or for good, names a bus's driver or marshal, or nobody. */
export async function setBusCrew(slug: string, busId: string, form: FormData): Promise<string> {
  return answer(slug, busPath(busId), await saveCrew(slug, busId, form), "crew");
}

async function saveCrew(slug: string, busId: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const job = form.get("job");
  const person = form.get("person");
  if (!isUuid(busId) || !isCrewJob(job)) return no("try_again");
  if (typeof person !== "string" || (person !== NOBODY && !isUuid(person))) return no("person");
  const days = changeDaysFrom({ from: form.get("from"), until: form.get("until"), reason: form.get("reason") }, todayInIndia());
  if ("error" in days) return no(days.error);
  const { error } = await me.actor.supabase.rpc("set_bus_crew", {
    p_bus: busId,
    p_job: job,
    p_staff: person === NOBODY ? null : person,
    p_from: days.from,
    // Left out, the function takes it as for good, and with no reason.
    p_until: days.until ?? undefined,
    p_reason: days.reason ?? undefined,
  });
  return error ? refused(error, "naming a driver or marshal") : { ok: true };
}
