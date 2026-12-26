import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { isIsoDay } from "@/lib/timetable/cover-day";
import { readChildren } from "@/lib/transport/reads";
import { changesTogether } from "@/lib/transport/ride-changes";
import { readRideChangesForStaff } from "@/lib/transport/ride-news";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";

// Bus changes (docs/transport.md, part 3): every change saved on one day to
// the bus, the stop or the time of a child the reader looks after, with the
// days, what it was before, the reason and the children it is true of. "See
// changes" in "For your information" opens it when a day holds more than one,
// so the principal reads forty children at a stop with a new time as one line.
//
// For any of the school's staff: the database answers each only the children
// they look after, so it is empty for the rest. The log of every change to the
// buses themselves is the Transport page's Changes, for whoever keeps transport.
export const metadata: Metadata = { title: `${words.busChanges} — Rahat` };

const HEAD = "py-2 pr-8 font-medium";
const CELL = "break-words py-4 pr-8 text-text";

export default async function BusChangesPage({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Promise<{ on?: string | string[] }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  const { on } = await searchParams;
  const today = todayInIndia();
  if (!actor || !isIsoDay(on) || on > today) notFound();
  // A school that does not use transport in Rahat sees it nowhere.
  if (readData(await actor.supabase.rpc("transport_on", { s: actor.schoolId })) !== true) notFound();
  const changes = await readRideChangesForStaff(actor, `${on}T00:00:00+05:30`, `${addDays(on, 1)}T00:00:00+05:30`);
  const names = await readChildren(actor, [...new Set(changes.map((c) => c.studentId))], today);
  const together = changesTogether(changes).map((t) => ({
    ...t,
    children: t.children
      .map((id) => ({ id, name: names.get(id)?.name ?? words.unknown, section: names.get(id)?.section ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name, "en-IN")),
  }));

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.back}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.busChanges}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{together.length > 0 ? words.busChangesOn(on) : words.noBusChanges(on)}</p>

      {together.length > 0 ? (
        <div className="mt-8 overflow-x-auto">
          <table className="w-full min-w-[56rem] border-collapse text-left text-[16px]">
            <thead className="text-[15px] text-muted">
              <tr>
                <th scope="col" className={`w-1/2 ${HEAD}`}>
                  {words.changeHeads.what}
                </th>
                <th scope="col" className={`w-1/5 ${HEAD}`}>
                  {words.reason}
                </th>
                <th scope="col" className={HEAD}>
                  {words.childrenTitle}
                </th>
              </tr>
            </thead>
            <tbody>
              {together.map((t) => (
                <tr key={JSON.stringify([t.reason, t.lines])} className="border-t border-border align-top">
                  <td className={CELL}>
                    {t.lines.map((line) => (
                      <span key={line} className="mt-2 block first:mt-0">
                        {line}
                      </span>
                    ))}
                  </td>
                  <td className={CELL}>{t.reason ?? words.nothing}</td>
                  <td className="py-4 text-text">
                    <span className="block text-[15px] text-muted">{words.listCount(t.children.length)}</span>
                    <ul className="flex flex-wrap gap-x-5 gap-y-1">
                      {t.children.map((c) => (
                        <li key={c.id}>
                          <a href={`/${school}/students/${c.id}#bus`} className="font-medium text-primary underline underline-offset-4">
                            {c.name}
                          </a>
                          {c.section ? <span className="text-muted"> {c.section}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
