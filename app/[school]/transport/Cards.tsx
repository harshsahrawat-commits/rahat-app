import { CREW_JOBS } from "@/lib/transport/form";
import type { Bus, SchoolBuses } from "@/lib/transport/reads";
import { jobOn, type Route } from "@/lib/transport/view";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";

// The cards of the Transport page (docs/transport.md, part 2): one for each bus
// and one for each route, which open its own page. Apart from the page so a
// test can draw them.

const CARD =
  "flex h-full min-w-0 flex-col rounded-xl border border-border bg-surface p-5 hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/** A route: its bus today, the next change of it, and how many stops it has. */
export function RouteCard({ school, route, buses }: { school: string; route: Route; buses: readonly Bus[] }) {
  const busName = (id: string | null) => buses.find((b) => b.id === id)?.name ?? words.noBus;
  const { now, next } = route.bus;
  return (
    <a href={`/${school}/transport/routes/${route.id}`} className={CARD}>
      <h3 className="break-words text-[22px] font-semibold text-text">{route.name}</h3>
      <p className={`mt-1 text-[16px] ${now.value ? "text-text" : "text-error"}`}>{now.value ? busName(now.value) : words.noBusToday}</p>
      {next[0] ? <p className="text-[14px] text-muted">{words.planned(busName(next[0].value), next[0].from, next[0].to)}</p> : null}
      <p className="mt-1 text-[16px] text-muted">{words.stopsCount(route.stopCount)}</p>
    </a>
  );
}

/** A bus: its seats, who has each job today and up to which day when that ends, and who is next, from which day until which. */
export function BusCard({ school, bus, all, today }: { school: string; bus: Bus; all: SchoolBuses; today: string }) {
  return (
    <a href={`/${school}/transport/buses/${bus.id}`} className={CARD}>
      <h2 className="text-[22px] font-semibold text-text">{bus.name}</h2>
      <p className="mt-1 text-[16px] text-muted">
        {bus.numberPlate ? `${bus.numberPlate} · ` : ""}
        {words.seatsCount(bus.seats)}
      </p>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[16px]">
        {CREW_JOBS.map((job) => {
          const { now, next } = jobOn(all.turns, all.names, bus.id, job, today);
          return (
            <div key={job} className="contents">
              <dt className="text-muted">{words.job[job]}</dt>
              <dd className="min-w-0 break-words text-text">
                {now ? now.name : <span className="text-error">{words.nobodyToday[job]}</span>}
                {now?.to ? <span className="block text-[14px] text-muted">{words.upTo(now.to)}</span> : null}
                {next[0] ? <span className="block text-[14px] text-muted">{words.planned(next[0].name, next[0].from, next[0].to)}</span> : null}
              </dd>
            </div>
          );
        })}
      </dl>
    </a>
  );
}
