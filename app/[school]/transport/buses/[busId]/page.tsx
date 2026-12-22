import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { changeBus, removeBus, setBusCrew } from "@/app/actions/transport";
import { ConfirmDeleteSave } from "@/components/app/ConfirmDeleteSave";
import { SaveForm } from "@/components/app/SaveForm";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { CREW_JOBS, NOBODY, type CrewJob } from "@/lib/transport/form";
import { readBuses, readBusStaff, readRoutes, transportForPage } from "@/lib/transport/reads";
import { jobOn, routesOf, type BusStaff, type JobView } from "@/lib/transport/view";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";
import { type Asked, BOX, BUTTON, BusBoxes, DaysBoxes, LABEL, Notice, SUMMARY } from "../../parts";

// One bus's page (docs/transport.md, part 2): Mr Khan (Transport in-charge)
// changes its name, number plate and seats, and names its driver and marshal,
// for good or for some days, as when Suresh (driver) drives it while Ramesh
// (driver) is on leave. Below are the routes it runs, each a link to its page.
//
// Only for whoever keeps transport at this school today, and the admin
// (transportForPage()); the rest, and a bus that is not one of the school's or
// was removed, find it not there.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

export default async function BusPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; busId: string }>;
  searchParams: Promise<Asked>;
}) {
  const { school, busId } = await params;
  const actor = await transportForPage(school);
  if (!actor || !isUuid(busId)) notFound();
  const asked = await searchParams;
  const today = todayInIndia();
  const all = await readBuses(actor, today);
  const bus = all.buses.find((b) => b.id === busId);
  if (!bus) notFound();
  const [staff, routes] = await Promise.all([readBusStaff(actor, all, today), readRoutes(actor, today)]);
  const mine = routesOf(bus.id, routes);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/transport`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.title}
        </a>
      </p>
      <h1 id="page-name" className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{bus.name}</h1>
      <p className="mt-2 text-[18px] text-muted">
        {bus.numberPlate ? `${bus.numberPlate} · ` : ""}
        {words.seatsCount(bus.seats)}
      </p>
      <Notice asked={asked} />
      <details className="mt-2">
        <summary className={SUMMARY}>{words.edit}</summary>
        <SaveForm action={changeBus.bind(null, school, bus.id)} className="mt-3 flex flex-col gap-4">
          <BusBoxes bus={bus} />
          <div>
            <button type="submit" className={BUTTON}>
              {words.save}
            </button>
          </div>
        </SaveForm>
        <div className="mt-4">
          <ConfirmDeleteSave
            label={words.remove}
            className={BUTTON}
            describedBy="page-name"
            what={bus.name}
            note={words.removeBusNote}
            action={removeBus.bind(null, school, bus.id)}
            fields={{}}
          />
        </div>
      </details>

      <p className="mt-2">
        <a href={`/${school}/transport/changes?bus=${bus.id}`} className="text-[16px] font-medium text-primary underline underline-offset-4">
          {words.changes}
        </a>
      </p>

      <section id="crew" className="mt-10">
        <h2 className="font-heading text-[26px] font-semibold text-text">{words.crewTitle}</h2>
        <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{words.crewIntro}</p>
        <Notice asked={asked} at="crew" />
        {staff.length === 0 ? <p className="mt-3 text-[16px] text-text">{words.noStaff}</p> : null}
        <ul className="mt-4 grid gap-4 xl:grid-cols-2">
          {CREW_JOBS.map((job) => (
            <li key={job} className="min-w-0">
              <CrewCard school={school} busId={bus.id} job={job} view={jobOn(all.turns, all.names, bus.id, job, today)} staff={staff} today={today} />
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12">
        <h2 className="font-heading text-[26px] font-semibold text-text">{words.routesTitle}</h2>
        {mine.length === 0 ? <p className="mt-2 text-[16px] text-muted">{words.noRouteOnBus}</p> : null}
        <ul className="mt-2 flex flex-col">
          {mine.map(({ route, when }) => (
            <li key={route.id} className="py-2 text-[18px]">
              <a href={`/${school}/transport/routes/${route.id}`} className="font-medium text-primary underline underline-offset-4">
                {route.name}
              </a>
              <span className="ml-3 text-[16px] text-muted">
                {words.stopsCount(route.stopCount)}
                {when.from > today ? ` · ${words.planned(bus.name, when.from, when.to)}` : when.to ? ` · ${words.upTo(when.to)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function CrewCard({ school, busId, job, view, staff, today }: { school: string; busId: string; job: CrewJob; view: JobView; staff: BusStaff[]; today: string }) {
  const { now, next } = view;
  const groups = [
    { name: words.busStaff, people: staff.filter((p) => p.busTitle) },
    { name: words.otherStaff, people: staff.filter((p) => !p.busTitle) },
  ].filter((g) => g.people.length > 0);
  return (
    <div className="h-full rounded-xl border border-border bg-surface p-5">
      <p className="text-[15px] text-muted">{words.job[job]}</p>
      {now ? (
        <p className="mt-1">
          <span className="text-[22px] font-semibold text-text">{now.name}</span>
          <span className="ml-3 text-[15px] text-muted">{now.to ? words.upTo(now.to) : words.since(now.from)}</span>
        </p>
      ) : (
        <p className="mt-1 text-[18px] text-error">{words.nobodyToday[job]}</p>
      )}
      {next.map((turn) => (
        <p key={turn.from} className="mt-1 text-[16px] text-text">
          {turn.name} <span className="text-muted">· {turn.to ? words.days(turn.from, turn.to) : words.onwards(turn.from)}</span>
        </p>
      ))}
      <SaveForm action={setBusCrew.bind(null, school, busId)} className="mt-4 flex flex-col items-start gap-3">
        <input type="hidden" name="job" value={job} />
        <label className="flex min-w-0 flex-col gap-1">
          <span className={LABEL}>{words.job[job]}</span>
          <select name="person" required defaultValue="" className={`${BOX} w-80 max-w-full`}>
            <option value="" disabled>
              {words.choose}
            </option>
            <option value={NOBODY}>{words.nobody}</option>
            {groups.map((group) => (
              <optgroup key={group.name} label={group.name}>
                {group.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {words.person(p.name, p.post, p.onBus)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <DaysBoxes today={today} id={job} hint={words.daysHint} reasonHint={words.crewReasonHint} />
        <button type="submit" className={BUTTON}>
          {words.save}
        </button>
      </SaveForm>
    </div>
  );
}
