import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { addStop, changeRoute, changeStop, moveChildren, removeRoute, removeStop, setRouteBus, setStopTimes } from "@/app/actions/transport";
import { ConfirmDeleteSave } from "@/components/app/ConfirmDeleteSave";
import { SaveForm } from "@/components/app/SaveForm";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { clockInWords } from "@/lib/timetable/times";
import { NO_BUS, TRIPS, type Trip } from "@/lib/transport/form";
import { readBuses, readChildren, readPlaces, readRoutesWithStops, transportForPage, type ChildHere } from "@/lib/transport/reads";
import { ridersOf, seatsLeft, type Rider } from "@/lib/transport/riders";
import { firstOf, type Stop } from "@/lib/transport/view";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";
import { ADD, type Asked, BOX, BUTTON, BusChoice, DaysBoxes, HINT, LABEL, Notice, PlaceBox, StopChoices, SUMMARY } from "../../parts";

// One route's page (docs/transport.md, part 2): Mr Khan (Transport in-charge)
// gives it its bus, and its stops with the time children are picked up and
// dropped at each, for good or for some days, as when Bus 9 runs it for the
// week Bus 4 is in the workshop, or a closed road moves a stop's time. Below
// are the seats left on each journey and the children who ride it, who can be
// moved to another stop or route together.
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
  const [{ buses }, routes] = await Promise.all([readBuses(actor, today), readRoutesWithStops(actor, today)]);
  const found = routes.find((r) => r.route.id === routeId);
  if (!found) notFound();
  const { route, stops } = found;
  const places = await readPlaces(actor, { stops: stops.map((s) => s.id) }, today);
  const children = await readChildren(actor, [...new Set(places.map((p) => p.studentId))], today);
  const riders = ridersOf(places, stops, children, today);
  const seats = new Map(buses.map((b) => [b.id, b.seats]));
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

      <section id="children" className="mt-10">
        <h2 className="font-heading text-[26px] font-semibold text-text">{words.childrenTitle}</h2>
        <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{words.routeChildrenIntro}</p>
        <p className="mt-2">
          <a href={`/${school}/transport/children`} className="text-[16px] font-medium text-primary underline underline-offset-4">
            {words.findChild}
          </a>
          <a href={`/${school}/transport/routes/${route.id}/list`} className="ml-6 text-[16px] font-medium text-primary underline underline-offset-4">
            {words.busList}
          </a>
        </p>
        <Notice asked={asked} at="children" />
        <dl className="mt-4 flex flex-wrap gap-x-12 gap-y-3">
          {TRIPS.map((trip) => {
            const left = seatsLeft(route.bus, seats, places, trip, today);
            return (
              <div key={trip}>
                <dt className="text-[15px] text-muted">{words.way[trip]}</dt>
                <dd className={`text-[18px] font-medium ${(left.now.value ?? 0) > 0 ? "text-text" : "text-error"}`}>{words.seatsLeft(left.now.value)}</dd>
                {left.next.map((span) => (
                  <dd key={span.from} className="text-[14px] text-muted">
                    {words.planned(words.seatsLeft(span.value), span.from, span.to)}
                  </dd>
                ))}
              </div>
            );
          })}
        </dl>
        {riders.length === 0 ? (
          <p className="mt-4 text-[18px] text-text">{words.noRiders}</p>
        ) : (
          <SaveForm action={moveChildren.bind(null, school, route.id)} className="mt-4">
            <RidersTable school={school} riders={riders} names={children} stops={stops} />
            <details className="mt-4">
              <summary className={SUMMARY}>{words.move}</summary>
              <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{words.moveIntro}</p>
              <div className="mt-3 flex flex-col items-start gap-4">
                <StopChoices routes={routes} />
                <DaysBoxes today={today} id="move" hint={words.placeHint} reasonHint={words.familyReasonHint} />
                <button type="submit" className={BUTTON}>
                  {words.move}
                </button>
              </div>
            </details>
          </SaveForm>
        )}
      </section>
    </div>
  );
}

/** The children of the route, each with a box to tick for Move, and the stop of each journey, today and as planned. */
function RidersTable({
  school,
  riders,
  names,
  stops,
}: {
  school: string;
  riders: readonly Rider[];
  names: ReadonlyMap<string, ChildHere>;
  stops: readonly Stop[];
}) {
  const stopName = (id: string | null) => stops.find((s) => s.id === id)?.name ?? words.offRoute;
  return (
    <table className="w-full border-collapse text-left text-[16px]">
      <thead className="text-[15px] text-muted">
        <tr>
          <td className="w-12" />
          {[words.child, words.section, ...TRIPS.map((trip) => words.way[trip])].map((head) => (
            <th key={head} scope="col" className="py-2 pr-6 font-medium">
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {riders.map((rider) => {
          const name = names.get(rider.id)?.name ?? words.unknown;
          return (
            <tr key={rider.id} className="border-t border-border align-top">
              <td className="py-3">
                <input type="checkbox" name="child" value={rider.id} aria-label={words.tick(name)} className="h-6 w-6 accent-primary" />
              </td>
              <th scope="row" className="break-words py-3 pr-6 font-medium">
                <a href={`/${school}/transport/children/${rider.id}`} className="text-primary underline underline-offset-4">
                  {name}
                </a>
              </th>
              <td className="py-3 pr-6 text-text">{names.get(rider.id)?.section ?? words.nothing}</td>
              {TRIPS.map((trip) => {
                const { now, next } = rider.stops[trip];
                return (
                  <td key={trip} className="break-words py-3 pr-6">
                    <span className={now.value ? "text-text" : "text-muted"}>{now.value ? stopName(now.value) : words.nothing}</span>
                    {next.map((span) => (
                      <span key={span.from} className="block text-[14px] text-muted">
                        {words.planned(stopName(span.value), span.from, span.to)}
                      </span>
                    ))}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const timeInWords = (at: string | null) => (at ? clockInWords(at) : words.notUsed);

function StopRows({ school, routeId, stop, today }: { school: string; routeId: string; stop: Stop; today: string }) {
  const planned = (trip: Trip) => stop.times[trip].next.length > 0;
  // Where the bus stops today and a change is planned, today's time can be kept instead.
  const kept = TRIPS.filter((trip) => planned(trip) && stop.times[trip].now.value !== null);
  return (
    <tbody className="border-t border-border">
      <tr className="align-top">
        <th scope="row" id={`name-${stop.id}`} className="break-words pt-3 pr-4 text-[18px] font-medium text-text">
          {stop.name}
        </th>
        {TRIPS.map((trip) => (
          <td key={trip} className="pt-3 pr-4 tabular-nums">
            <span className={stop.times[trip].now.value ? "text-[18px] text-text" : "text-muted"}>{timeInWords(stop.times[trip].now.value)}</span>
            {stop.times[trip].next.map((span) => (
              <span key={span.from} className="block text-[14px] text-muted">
                {words.planned(timeInWords(span.value), span.from, span.to)}
              </span>
            ))}
          </td>
        ))}
      </tr>
      <tr>
        <td colSpan={3} className="pb-1">
          <details>
            <summary className={SUMMARY} aria-label={words.changeStop(stop.name)}>
              {words.edit}
            </summary>
            <SaveForm action={setStopTimes.bind(null, school, routeId, stop.id)} className="mt-2 flex flex-col items-start gap-3">
              {/* Each box starts with today's time, or the first one planned where the bus does not stop there today. */}
              <TimeBoxes times={{ to_school: firstOf(stop.times.to_school), to_home: firstOf(stop.times.to_home) }} keep={kept} hintId={`times-${stop.id}`} />
              {kept.length > 0 ? <p className={HINT}>{words.keepTimeHint}</p> : null}
              {TRIPS.some((trip) => planned(trip) && !kept.includes(trip)) ? <p className={HINT}>{words.notBegunHint}</p> : null}
              <DaysBoxes today={today} id={`stop-${stop.id}`} hint={words.timesHint} reasonHint={words.familyReasonHint} fromToday />
              <button type="submit" className={BUTTON}>
                {words.save}
              </button>
            </SaveForm>
            <SaveForm action={changeStop.bind(null, school, routeId, stop.id)} className="mt-6 flex flex-wrap items-end gap-3">
              <PlaceBox label={words.stop} name={stop.name} />
              <button type="submit" className={BUTTON}>
                {words.save}
              </button>
            </SaveForm>
            <div className="my-4">
              <ConfirmDeleteSave
                label={words.remove}
                className={BUTTON}
                describedBy={`name-${stop.id}`}
                what={stop.name}
                note={words.removeStopNote}
                action={removeStop.bind(null, school, routeId, stop.id)}
                fields={{}}
              />
            </div>
          </details>
        </td>
      </tr>
    </tbody>
  );
}

/**
 * A stop's two times. With `times`, what each box started with goes along, so
 * only a changed one is saved, or one ticked Keep, which takes back what is
 * planned for it (timesToChange).
 */
function TimeBoxes({ times, keep = [], hintId }: { times?: Record<Trip, string | null>; keep?: readonly Trip[]; hintId: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-4">
        {TRIPS.map((trip) => (
          <div key={trip} className="flex flex-col gap-1">
            <label className="flex flex-col gap-1">
              <span className={LABEL}>{words.time[trip]}</span>
              <input name={trip} type="time" defaultValue={times?.[trip] ?? ""} aria-describedby={hintId} className={BOX} />
            </label>
            {times ? <input type="hidden" name={`shown_${trip}`} value={times[trip] ?? ""} /> : null}
            {keep.includes(trip) ? (
              <label className="flex min-h-[44px] items-center gap-2 text-[15px] text-text">
                <input type="checkbox" name={`keep_${trip}`} value="1" aria-label={words.keepTimeOf(words.time[trip])} className="h-6 w-6 accent-primary" />
                {words.keepTime}
              </label>
            ) : null}
          </div>
        ))}
      </div>
      <p id={hintId} className={HINT}>
        {words.oneWayHint}
      </p>
    </div>
  );
}
