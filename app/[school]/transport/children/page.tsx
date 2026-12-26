import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { studentsCopy } from "@/app/[school]/students/copy";
import { searchChildren } from "@/app/[school]/students/read";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import { clockInWords } from "@/lib/timetable/times";
import { TRIPS, type Trip } from "@/lib/transport/form";
import { readBuses, readPlaces, readRoutesWithStops, transportForPage } from "@/lib/transport/reads";
import { rideAt, stopsOf } from "@/lib/transport/riders";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";
import { FindChild } from "../parts";

// Children (docs/transport.md, part 2): Mr Khan (Transport in-charge) finds a
// child by name or admission number, sees which bus takes them to school and
// home today, and opens the child to put them on a bus, move them or take
// them off. The children found are the Students page's own (searchChildren()).
//
// Only for whoever keeps transport at this school today, and the admin
// (transportForPage()); the rest find it not there.
export const metadata: Metadata = { title: `${words.childrenTitle} — Rahat` };

export default async function TransportChildrenPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { school } = await params;
  const actor = await transportForPage(school);
  if (!actor) notFound();
  const asked = (await searchParams).q;
  const q = (typeof asked === "string" ? asked : "").trim().slice(0, 80);
  const today = todayInIndia();
  const found = q ? await searchChildren(actor, q, today) : null;
  const ids = found?.children.map((c) => c.id) ?? [];
  const [places, routes, { buses }, settings] = ids.length
    ? await Promise.all([
        readPlaces(actor, { children: ids }, today),
        readRoutesWithStops(actor, today),
        readBuses(actor, today),
        readSchoolSettings(actor.supabase, actor.schoolId),
      ])
    : [[], [], { buses: [] }, null];
  const copy = settings ? studentsCopy(termsFor(settings)) : null;

  /** Where a child boards or gets off today, in words. */
  const rideToday = (studentId: string, trip: Trip) => {
    const stopId = stopsOf(places, studentId, today)[trip].now.value;
    const ride = stopId ? rideAt(routes, stopId, trip, today) : null;
    if (!ride) return null;
    return words.ride(ride.stop, ride.at ? clockInWords(ride.at) : null, ride.route, buses.find((b) => b.id === ride.busId)?.name ?? words.noBus);
  };

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/transport`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.title}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.childrenTitle}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.childrenIntro}</p>
      <div className="mt-6">
        <FindChild school={school} q={q} />
      </div>

      {found && found.children.length === 0 ? <p className="mt-8 text-[18px] text-text">{words.noMatch}</p> : null}
      {found && copy && found.children.length > 0 ? (
        <>
          {found.more ? <p className="mt-8 text-[16px] text-muted">{words.moreMatch}</p> : null}
          <table className="mt-6 w-full border-collapse text-left text-[16px]">
            <thead className="text-[15px] text-muted">
              <tr>
                {[words.child, words.section, ...TRIPS.map((trip) => words.way[trip])].map((head) => (
                  <th key={head} scope="col" className="w-1/4 py-2 pr-6 font-medium">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {found.children.map((child) => (
                <tr key={child.id} className="border-t border-border align-top">
                  <th scope="row" className="break-words py-3 pr-6 font-medium">
                    <a href={`/${school}/transport/children/${child.id}`} className="text-[18px] text-primary underline underline-offset-4">
                      {child.name}
                    </a>
                    {child.admissionNo ? <span className="block text-[14px] font-normal text-muted">{copy.adm(child.admissionNo)}</span> : null}
                  </th>
                  <td className="break-words py-3 pr-6 text-text">{copy.place(child.place)}</td>
                  {TRIPS.map((trip) => {
                    const ride = rideToday(child.id, trip);
                    return (
                      <td key={trip} className={`break-words py-3 pr-6 ${ride ? "text-text" : "text-muted"}`}>
                        {ride ?? words.noStopNow}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </div>
  );
}
