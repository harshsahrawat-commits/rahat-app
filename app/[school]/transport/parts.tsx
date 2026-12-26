import { BUS_NAME_MAX, NO_CHANGE, PLACE_NAME_MAX, PLATE_MAX, REASON_MAX, SEATS_MAX, TRIPS } from "@/lib/transport/form";
import { clockInWords } from "@/lib/timetable/times";
import { stopsForTrip, type RouteWithStops } from "@/lib/transport/riders";
import { firstOf } from "@/lib/transport/view";
import { TRANSPORT_WORDS as words, transportError } from "@/lib/transport/words";

// What the Transport pages share (docs/transport.md, part 2): how a save went,
// a bus's name, number plate and seats, the same whether it is added or
// changed, a route's or a stop's name, which bus runs a route, the stops a
// child boards and gets off at, the box that finds a child, and the days and
// the reason of a change for some days or for good.
// The looks are the Fee plan page's (app/[school]/fees/plan/page.tsx).

export const BOX =
  "min-h-[44px] rounded-md border border-edge bg-bg px-4 py-2 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
export const BUTTON =
  "inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-5 py-3 text-[15px] font-medium text-text hover:border-muted";
export const PRIMARY =
  "inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-5 py-3 text-[15px] font-medium text-on-primary hover:bg-primary-hover";
export const LABEL = "text-[15px] font-medium text-text";
export const HINT = "text-[14px] text-muted";
export const SUMMARY = "inline-flex min-h-[44px] cursor-pointer items-center text-[15px] font-medium text-primary";
/** A box to add something with, apart from what is there already. */
export const ADD = "mt-6 flex flex-col gap-4 rounded-xl border border-dashed border-edge p-5";

/** What a save leaves in the page's address (app/actions/transport.ts, answer()). */
export type Asked = { saved?: string; error?: string; at?: string };

/** How the last save went, said at the part of the page it was made in (`at`), or at the top. */
export function Notice({ asked, at = "" }: { asked: Asked; at?: string }) {
  if ((asked.at ?? "") !== at) return null;
  const error = transportError(asked.error);
  if (error) {
    return (
      <p role="alert" className="mt-4 text-[16px] text-error">
        {error}
      </p>
    );
  }
  return asked.saved ? (
    <p role="status" className="mt-4 text-[16px] text-text">
      {words.saved}
    </p>
  ) : null;
}

/** A bus's name, number plate and seats; empty for a new bus. */
export function BusBoxes({ bus }: { bus?: { name: string; numberPlate: string | null; seats: number } }) {
  return (
    <div className="flex flex-wrap items-start gap-4">
      <label className="flex min-w-0 flex-col gap-1">
        <span className={LABEL}>{words.bus}</span>
        <input name="name" required maxLength={BUS_NAME_MAX} defaultValue={bus?.name} aria-describedby="bus-hint" className={BOX} />
        <span id="bus-hint" className={HINT}>
          {words.busHint}
        </span>
      </label>
      <label className="flex min-w-0 flex-col gap-1">
        <span className={LABEL}>{words.plate}</span>
        <input name="plate" maxLength={PLATE_MAX} defaultValue={bus?.numberPlate ?? ""} className={BOX} />
      </label>
      <label className="flex min-w-0 flex-col gap-1">
        <span className={LABEL}>{words.seats}</span>
        <input name="seats" required type="number" min={1} max={SEATS_MAX} step={1} defaultValue={bus?.seats} aria-describedby="seats-hint" className={`${BOX} w-32`} />
        <span id="seats-hint" className={HINT}>
          {words.seatsHint}
        </span>
      </label>
    </div>
  );
}

/** A route's or a stop's name. */
export function PlaceBox({ label, name, hint }: { label: string; name?: string; hint?: string }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className={LABEL}>{label}</span>
      <input name="name" required maxLength={PLACE_NAME_MAX} defaultValue={name} placeholder={hint} className={`${BOX} w-80 max-w-full`} />
    </label>
  );
}

/** The bus that runs a route, chosen from the school's; `none` offers a route without one. */
export function BusChoice({ buses, none }: { buses: readonly { id: string; name: string }[]; none?: string }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className={LABEL}>{words.bus}</span>
      <select name="bus" required defaultValue="" className={`${BOX} w-60 max-w-full`}>
        <option value="" disabled>
          {words.choose}
        </option>
        {none ? <option value={none}>{words.noBus}</option> : null}
        {buses.map((bus) => (
          <option key={bus.id} value={bus.id}>
            {bus.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The stop a child boards at on the way to school, and the one they get off at on the way home; either is left as it is. */
export function StopChoices({ routes }: { routes: readonly RouteWithStops[] }) {
  return (
    <div className="flex flex-wrap gap-4">
      {TRIPS.map((trip) => (
        <label key={trip} className="flex min-w-0 flex-col gap-1">
          <span className={LABEL}>{words.way[trip]}</span>
          <select name={trip} defaultValue={NO_CHANGE} className={`${BOX} w-80 max-w-full`}>
            <option value={NO_CHANGE}>{words.noChange}</option>
            {stopsForTrip(routes, trip).map(({ route, stops }) => (
              <optgroup key={route.id} label={route.name}>
                {stops.map((stop) => (
                  <option key={stop.id} value={stop.id}>
                    {stop.name}, {clockInWords(firstOf(stop.times[trip])!)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

/** Finds a child by name or admission number, on the Children page. */
export function FindChild({ school, q }: { school: string; q?: string }) {
  return (
    <form action={`/${school}/transport/children`} className="flex flex-wrap items-end gap-3">
      <label className="flex min-w-0 flex-col gap-1">
        <span className={LABEL}>{words.findChild}</span>
        <input name="q" type="search" required defaultValue={q} maxLength={80} aria-describedby="find-child" className={`${BOX} w-80 max-w-full`} />
      </label>
      <button type="submit" className={BUTTON}>
        {words.find}
      </button>
      <p id="find-child" className={`basis-full ${HINT}`}>
        {words.findHint}
      </p>
    </form>
  );
}

/**
 * The first day of a change, its last day when it is for some days, and why.
 * A route's bus and a stop's times change from today or later (`fromToday`);
 * a driver's turn or a child's place may be written down late.
 */
export function DaysBoxes({ today, id, hint, reasonHint, fromToday = false }: { today: string; id: string; hint: string; reasonHint: string; fromToday?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{words.from}</span>
          <input name="from" type="date" required min={fromToday ? today : undefined} defaultValue={today} className={BOX} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{words.until}</span>
          <input name="until" type="date" min={today} aria-describedby={`${id}-days`} className={BOX} />
        </label>
        <label className="flex min-w-0 grow flex-col gap-1">
          <span className={LABEL}>{words.reason}</span>
          <input name="reason" maxLength={REASON_MAX} aria-describedby={`${id}-reason`} className={BOX} />
        </label>
      </div>
      <p id={`${id}-days`} className={HINT}>
        {hint}
      </p>
      <p id={`${id}-reason`} className={HINT}>
        {words.reason}: {reasonHint}
      </p>
    </div>
  );
}
