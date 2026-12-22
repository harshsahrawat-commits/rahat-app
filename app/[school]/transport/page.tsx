import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { addBus, addRoute } from "@/app/actions/transport";
import { SaveForm } from "@/components/app/SaveForm";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { CREW_JOBS } from "@/lib/transport/form";
import { readBuses, readRoutes, transportForPage, type Bus, type SchoolBuses } from "@/lib/transport/reads";
import { jobOn, type Route } from "@/lib/transport/view";
import { UPLOAD_WORDS } from "@/lib/transport/upload-words";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";
import { ADD, type Asked, BUTTON, BusBoxes, BusChoice, DaysBoxes, Notice, PRIMARY, PlaceBox } from "./parts";

// The Transport page (docs/transport.md, part 2): Mr Khan (Transport
// in-charge) sees every bus of the school with its seats, who drives it today
// and who its marshal is, and every route with the bus that runs it. He opens
// one to change it, and adds a bus or a route.
//
// Only for whoever keeps transport at this school today with the transport
// module on, and the admin (transportForPage(), the database's
// schools_i_keep_transport()); the rest find it not there.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

export default async function TransportPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<Asked>;
}) {
  const { school } = await params;
  const actor = await transportForPage(school);
  if (!actor) notFound();
  const asked = await searchParams;
  const today = todayInIndia();
  const [all, routes] = await Promise.all([readBuses(actor, today), readRoutes(actor, today)]);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.back}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro}</p>
      <p className="mt-2 flex gap-6">
        <a href={`/${school}/transport/children`} className="text-[16px] font-medium text-primary underline underline-offset-4">
          {words.childrenTitle}
        </a>
        <a href={`/${school}/transport/changes`} className="text-[16px] font-medium text-primary underline underline-offset-4">
          {words.changes}
        </a>
        <a href={`/${school}/transport/upload`} className="text-[16px] font-medium text-primary underline underline-offset-4">
          {UPLOAD_WORDS.title}
        </a>
      </p>
      <Notice asked={asked} />

      {all.buses.length === 0 ? (
        <p className="mt-8 text-[18px] text-text">
          {words.noBuses} {UPLOAD_WORDS.emptyHint}
        </p>
      ) : null}
      <ul className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {all.buses.map((bus) => (
          <li key={bus.id} className="min-w-0">
            <BusCard school={school} bus={bus} all={all} today={today} />
          </li>
        ))}
      </ul>

      <SaveForm action={addBus.bind(null, school)} className={ADD}>
        <BusBoxes />
        <div>
          <button type="submit" className={PRIMARY}>
            {words.addBus}
          </button>
        </div>
      </SaveForm>

      <section id="routes" className="mt-12">
        <h2 className="font-heading text-[26px] font-semibold text-text">{words.routesTitle}</h2>
        <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{words.routesIntro}</p>
        <Notice asked={asked} at="routes" />
        {routes.length === 0 ? <p className="mt-4 text-[18px] text-text">{words.noRoutes}</p> : null}
        <ul className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {routes.map((route) => (
            <li key={route.id} className="min-w-0">
              <RouteCard school={school} route={route} buses={all.buses} />
            </li>
          ))}
        </ul>
        {all.buses.length === 0 ? (
          <p className="mt-4 text-[16px] text-muted">{words.busFirst}</p>
        ) : (
          <SaveForm action={addRoute.bind(null, school)} className={ADD}>
            <div className="flex flex-wrap items-start gap-4">
              <PlaceBox label={words.route} hint={words.routeHint} />
              <BusChoice buses={all.buses} />
            </div>
            <DaysBoxes today={today} id="route" hint={words.addDaysHint} reasonHint={words.crewReasonHint} />
            <div>
              <button type="submit" className={BUTTON}>
                {words.addRoute}
              </button>
            </div>
          </SaveForm>
        )}
      </section>
    </div>
  );
}

const CARD =
  "flex h-full min-w-0 flex-col rounded-xl border border-border bg-surface p-5 hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

function RouteCard({ school, route, buses }: { school: string; route: Route; buses: readonly Bus[] }) {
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

function BusCard({ school, bus, all, today }: { school: string; bus: Bus; all: SchoolBuses; today: string }) {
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
                {next[0] ? <span className="block text-[14px] text-muted">{words.nextOne(next[0].name, next[0].from)}</span> : null}
              </dd>
            </div>
          );
        })}
      </dl>
    </a>
  );
}
