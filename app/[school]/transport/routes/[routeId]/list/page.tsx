import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PrintButton from "@/app/[school]/admissions/poster/PrintButton";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { readData } from "@/lib/supabase/read-guard";
import { isIsoDay } from "@/lib/timetable/cover-day";
import { clockInWords } from "@/lib/timetable/times";
import { CREW_JOBS, TRIPS, type Trip } from "@/lib/transport/form";
import { readBuses, readChildren, readInEmergency, readPlaces, readRoutesWithStops, transportForPage } from "@/lib/transport/reads";
import { ridersOn, type Rider } from "@/lib/transport/riders";
import { jobOn, onDay } from "@/lib/transport/view";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";
import { BOX, BUTTON, LABEL } from "../../../parts";

// The Bus list (docs/transport.md, part 2): one route on one day, on paper,
// for the day a phone or Rahat fails on the road. Mr Khan (Transport
// in-charge) prints it for the bus: its driver and marshal, and each child in
// the order the bus meets them, with the stop and time of each journey, the
// blood group and a family phone, as CBSE asks of a school bus. Conditions and
// allergies stay in the child's "In an emergency" box and are not on paper.
//
// Only for whoever keeps transport at this school today, and the admin
// (transportForPage()); the rest, and a route that is not one of the school's
// or was removed, find it not there.
export const metadata: Metadata = { title: `${words.busList} — Rahat` };

export default async function BusListPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; routeId: string }>;
  searchParams: Promise<{ day?: string | string[] }>;
}) {
  const { school, routeId } = await params;
  const actor = await transportForPage(school);
  if (!actor || !isUuid(routeId)) notFound();
  const today = todayInIndia();
  const asked = (await searchParams).day;
  // Today, or a day to come: the pages read the buses from today on.
  const day = isIsoDay(asked) && asked > today ? asked : today;
  const [{ buses, turns, names }, routes, schoolRow] = await Promise.all([
    readBuses(actor, today),
    readRoutesWithStops(actor, today),
    actor.supabase.from("schools").select("name").eq("id", actor.schoolId).maybeSingle(),
  ]);
  const found = routes.find((r) => r.route.id === routeId);
  const schoolName = readData(schoolRow)?.name;
  if (!found || !schoolName) notFound();
  const { route, stops } = found;
  const places = await readPlaces(actor, { stops: stops.map((s) => s.id) }, today);
  const children = await readChildren(actor, [...new Set(places.map((p) => p.studentId))], day);
  const riders = ridersOn(places, stops, children, day);
  const boxes = await readInEmergency(actor, riders.map((r) => r.id));
  const bus = buses.find((b) => b.id === onDay(route.bus, day)) ?? null;

  /** Where a child boards or gets off that day, and when the bus is there. */
  const stopOf = (rider: Rider, trip: Trip) => {
    const stop = stops.find((s) => s.id === rider.stops[trip].now.value);
    const at = stop ? onDay(stop.times[trip], day) : null;
    return stop ? `${stop.name}${at ? `, ${clockInWords(at)}` : ""}` : words.nothing;
  };

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      {/* Printing leaves only the list, black on white whatever the screen's colours. */}
      <style>{PRINT_STYLE}</style>
      <p>
        <a href={`/${school}/transport/routes/${route.id}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {route.name}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.busList}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.busListIntro}</p>
      <form action={`/${school}/transport/routes/${route.id}/list`} className="mt-6 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{words.day}</span>
          <input name="day" type="date" required min={today} defaultValue={day} className={BOX} />
        </label>
        <button type="submit" className={BUTTON}>
          {words.show}
        </button>
      </form>

      {riders.length === 0 ? (
        <p className="mt-8 text-[18px] text-text">{words.noRidersOn(day)}</p>
      ) : (
        <>
          <div className="mt-6 flex flex-col items-start gap-2">
            <PrintButton>{words.print}</PrintButton>
            <p className="text-[15px] text-muted">{words.printHint}</p>
          </div>
          <div className="bus-list mt-8 overflow-x-auto rounded-sm border border-border bg-white p-6 text-[#1d1214]">
            <p className="text-[16px] font-semibold">{schoolName}</p>
            <h2 className="mt-1 break-words font-heading text-[24px] font-semibold leading-[1.2]">{words.busListFor(day)}</h2>
            <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-2 text-[15px]">
              {[
                [words.route, route.name],
                [words.bus, bus?.name ?? words.noBus],
                [words.plate, bus?.numberPlate ?? words.notGiven],
                ...CREW_JOBS.map((job) => [words.job[job], (bus && jobOn(turns, names, bus.id, job, day).now?.name) || words.nobody]),
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[15px]">{words.listCount(riders.length)}</p>
            <table className="mt-2 w-full border-collapse text-left text-[14px]">
              <thead>
                <tr>
                  {[words.listHeads.number, words.child, words.section, ...TRIPS.map((trip) => words.way[trip]), words.listHeads.blood, words.listHeads.family].map((head) => (
                    <th key={head} scope="col" className="border border-[#1d1214] px-2 py-1 font-semibold">
                      {head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {riders.map((rider, i) => {
                  const box = boxes.get(rider.id);
                  return (
                    <tr key={rider.id} className="align-top">
                      <td className="border border-[#1d1214] px-2 py-1 tabular-nums">{i + 1}</td>
                      <th scope="row" className="break-words border border-[#1d1214] px-2 py-1 font-semibold">
                        {children.get(rider.id)?.name ?? words.unknown}
                      </th>
                      <td className="border border-[#1d1214] px-2 py-1">{children.get(rider.id)?.section ?? words.nothing}</td>
                      {TRIPS.map((trip) => (
                        <td key={trip} className="break-words border border-[#1d1214] px-2 py-1">
                          {stopOf(rider, trip)}
                        </td>
                      ))}
                      <td className="border border-[#1d1214] px-2 py-1">{box?.bloodGroup ?? words.notGiven}</td>
                      <td className="break-words border border-[#1d1214] px-2 py-1">
                        {box?.contact ? <span className="block">{box.contact}</span> : null}
                        <span className="tabular-nums">{box?.phone ?? words.notGiven}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

const PRINT_STYLE = `
@media print {
  @page { size: A4 landscape; margin: 10mm; }
  html, body { background: #ffffff !important; }
  body * { visibility: hidden !important; }
  .bus-list, .bus-list * { visibility: visible !important; }
  .bus-list {
    position: absolute !important; left: 0; top: 0; width: 100% !important; margin: 0 !important;
    padding: 0 !important; border: 0 !important; overflow: visible !important;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .bus-list tr { break-inside: avoid; }
}
`;
