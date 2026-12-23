import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { addStop, changeRoute, removeRoute, setRouteBus } from "@/app/actions/transport";
import { ConfirmDeleteSave } from "@/components/app/ConfirmDeleteSave";
import { SaveForm } from "@/components/app/SaveForm";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { NO_BUS } from "@/lib/transport/form";
import { readBuses, readRoutes, readStops, transportForPage } from "@/lib/transport/reads";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";
import { ADD, type Asked, BUTTON, BusChoice, DaysBoxes, HINT, Notice, PlaceBox, SUMMARY } from "../../parts";
import { StopRows, TimeBoxes } from "./StopRows";

// One route's page (docs/transport.md, part 2): Mr Khan (Transport in-charge)
// gives it its bus, and its stops with the time children are picked up and
// dropped at each, for good or for some days, as when Bus 9 runs it for the
// week Bus 4 is in the workshop, or a closed road moves a stop's time.
//
// The database tells the families a change reaches (bus_rides_changed()), and
// refuses one that would leave a child without a seat, a bus or a time.
//
// Only for whoever keeps transport at this school today, and the admin
// (transportForPage()); the rest, and a route that is not one of the school's
// or was removed, find it not there.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

export default async function RoutePage({ params, searchParams }: { params: Promise<{ school: string; routeId: string }>; searchParams: Promise<Asked> }) {
  const { school, routeId } = await params;
  const actor = await transportForPage(school);
  if (!actor || !isUuid(routeId)) notFound();
  const asked = await searchParams;
  const today = todayInIndia();
  const [{ buses }, routes, stops] = await Promise.all([readBuses(actor, today), readRoutes(actor, today), readStops(actor, routeId, today)]);
  const route = routes.find((r) => r.id === routeId);
  if (!route) notFound();
  const busName = (id: string | null) => buses.find((b) => b.id === id)?.name ?? words.noBus;
  const { now, next } = route.bus;

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/transport`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.title}
        </a>
      </p>
      <h1 id="page-name" className="mt-3 break-words font-heading font-semibold text-text text-[32px] leading-[1.15]">{route.name}</h1>
      <Notice asked={asked} />
      <details className="mt-2">
        <summary className={SUMMARY}>{words.edit}</summary>
        <SaveForm action={changeRoute.bind(null, school, route.id)} className="mt-3 flex flex-wrap items-end gap-3">
          <PlaceBox label={words.route} name={route.name} />
          <button type="submit" className={BUTTON}>
            {words.save}
          </button>
        </SaveForm>
        <div className="mt-4">
          <ConfirmDeleteSave
            label={words.remove}
            className={BUTTON}
            describedBy="page-name"
            what={route.name}
            note={words.removeRouteNote}
            action={removeRoute.bind(null, school, route.id)}
            fields={{}}
          />
        </div>
      </details>

      <p className="mt-2">
        <a href={`/${school}/transport/changes?route=${route.id}`} className="text-[16px] font-medium text-primary underline underline-offset-4">
          {words.changes}
        </a>
      </p>

      <section id="bus" className="mt-10">
        <h2 className="font-heading text-[26px] font-semibold text-text">{words.bus}</h2>
        <Notice asked={asked} at="bus" />
        <p className="mt-2">
          {now.value ? (
            <a href={`/${school}/transport/buses/${now.value}`} className="text-[22px] font-semibold text-text underline underline-offset-4 decoration-muted/40">
              {busName(now.value)}
            </a>
          ) : (
            <span className="text-[22px] text-error">{words.noBusToday}</span>
          )}
          {now.to ? <span className="ml-3 text-[15px] text-muted">{words.upTo(now.to)}</span> : null}
        </p>
        {next.map((span) => (
          <p key={span.from} className="mt-1 text-[16px] text-text">
            {words.planned(busName(span.value), span.from, span.to)}
          </p>
        ))}
        {next.length > 0 ? <p className={`mt-1 ${HINT}`}>{words.takeBack}</p> : null}
        <details className="mt-2">
          <summary className={SUMMARY}>{words.changeBus}</summary>
          <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{words.routeBusIntro}</p>
          <SaveForm action={setRouteBus.bind(null, school, route.id)} className="mt-3 flex flex-col items-start gap-3">
            <BusChoice buses={buses} none={NO_BUS} />
            <DaysBoxes today={today} id="route-bus" hint={words.routeBusHint} reasonHint={words.familyReasonHint} fromToday />
            <button type="submit" className={BUTTON}>
              {words.save}
            </button>
          </SaveForm>
        </details>
      </section>

      <section id="stops" className="mt-10">
        <h2 className="font-heading text-[26px] font-semibold text-text">{words.stopsTitle}</h2>
        <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{words.stopsIntro}</p>
        <Notice asked={asked} at="stops" />
        {stops.length === 0 ? (
          <p className="mt-4 text-[18px] text-text">{words.noStops}</p>
        ) : (
          <table className="mt-4 w-full border-collapse text-left text-[16px]">
            <thead className="text-[15px] text-muted">
              <tr>
                {[words.stop, words.time.to_school, words.time.to_home].map((head) => (
                  <th key={head} scope="col" className="w-1/3 py-2 pr-4 font-medium">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            {stops.map((stop) => (
              <StopRows key={stop.id} school={school} routeId={route.id} stop={stop} today={today} />
            ))}
          </table>
        )}
        <SaveForm action={addStop.bind(null, school, route.id)} className={ADD}>
          <div className="flex flex-wrap items-start gap-4">
            <PlaceBox label={words.stop} />
            <TimeBoxes hintId="new-stop-times" />
          </div>
          <DaysBoxes today={today} id="new-stop" hint={words.addDaysHint} reasonHint={words.crewReasonHint} />
          <div>
            <button type="submit" className={BUTTON}>
              {words.addStop}
            </button>
          </div>
        </SaveForm>
      </section>
    </div>
  );
}
