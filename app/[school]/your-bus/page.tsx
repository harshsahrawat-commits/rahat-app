import type { Metadata } from "next";
import { notFound } from "next/navigation";
import FreshOnReturn from "@/components/app/FreshOnReturn";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER } from "@/lib/page-frame";
import type { Moves } from "@/lib/transport/your-bus";
import { busPersonForPage, readYourBus, type YourBus } from "@/lib/transport/your-bus-read";
import { YOUR_BUS_WORDS as words } from "@/lib/transport/your-bus-words";
import BusToday, { EarlierTaps } from "./BusToday";

// Your bus (docs/transport.md, "Driver and Marshal"; Harsh, 22 December 2026):
// what Ramesh (driver of Bus 4) and Kavita (marshal of Bus 4) see when they
// sign in, and the only page of the school that opens for them. The bus each
// is on today, the route's stops in order with the times, the children at each
// with their Section, and who joins or leaves. Kavita also taps each child on
// and off there, and reads the phones, the health and who may collect while the
// bus is on its way ("The marshal's page"); Ramesh reads none of those. A
// teacher put on a bus for a day opens the same page beside her own work.
//
// Made for a phone, unlike the rest of Rahat's pages, because these two people
// use nothing else: one column, large type, and nothing to tap while driving
// but the way to school or home.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

export default async function YourBusPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const person = await busPersonForPage(school);
  if (!person) notFound();
  const today = todayInIndia();
  const { today: bus, stillOut, coming } = await readYourBus(person);
  // The taps wait on the phone under the account that made them.
  const {
    data: { user },
  } = await person.supabase.auth.getUser();
  if (!user) notFound();

  return (
    <div className={`${PAGE_GUTTER} py-6 sm:py-10`}>
      <FreshOnReturn day={today} old={words.old(today)} />
      {bus ? (
        <Today bus={bus} day={today} school={{ id: person.schoolId, slug: school }} user={user.id} />
      ) : stillOut ? (
        <>
          <p className="text-[16px] text-muted">{words.on(today)}</p>
          <h1 className="mt-1 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title}</h1>
          <p className="mt-1 text-[18px] text-muted">
            {words.removed} {stillOut.day.journeys.some((j) => j.finishedAt === null) ? words.listStays : null}
          </p>
          <BusToday key={today} first={stillOut.day} school={{ id: person.schoolId, slug: school }} user={user.id} job={stillOut.job} />
        </>
      ) : (
        <>
          <h1 className="font-heading font-semibold text-text text-[28px] leading-[1.15]">{words.notToday}</h1>
          <p className="mt-2 text-[18px] leading-[1.5] text-muted">{words.notTodayNote}</p>
          <EarlierTaps key={today} day={today} school={{ id: person.schoolId, slug: school }} user={user.id} />
        </>
      )}
      {coming.length > 0 ? (
        <section aria-labelledby="coming" className="mt-10">
          <h2 id="coming" className="font-heading font-semibold text-text text-[22px]">
            {words.comingTitle}
          </h2>
          <ul className="mt-3 flex flex-col gap-3">
            {coming.map((turn) => (
              <li key={`${turn.busId} ${turn.job} ${turn.from}`} className="rounded-xl border border-border bg-surface p-4">
                <p className="break-words text-[18px] font-medium text-text">{words.turn(turn.bus, turn.job)}</p>
                <p className="mt-1 text-[16px] text-muted">{words.days(turn.from, turn.to)}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Today({ bus, day, school, user }: { bus: NonNullable<YourBus["today"]>; day: string; school: { id: string; slug: string }; user: string }) {
  const other = bus.job === "driver" ? "marshal" : "driver";
  return (
    <>
      <p className="text-[16px] text-muted">{words.on(day)}</p>
      <h1 className="mt-1 break-words font-heading font-semibold text-text text-[32px] leading-[1.15]">{bus.bus}</h1>
      <p className="mt-1 text-[18px] text-muted">{words.plate(bus.numberPlate)}</p>
      <dl className="mt-4 grid grid-cols-2 gap-4 sm:max-w-[32rem]">
        {(["driver", "marshal"] as const).map((job) => (
          <div key={job} className="min-w-0">
            <dt className="text-[15px] text-muted">{words.job[job]}</dt>
            <dd className={`break-words text-[18px] font-medium ${job === other && !bus.other ? "text-error" : "text-text"}`}>
              {job === bus.job ? words.you : (bus.other ?? words.noOther[job])}
            </dd>
          </div>
        ))}
      </dl>

      {/* Opened afresh each day, so a way tapped yesterday evening is not the one shown this morning. */}
      <BusToday key={day} first={bus.day} school={school} user={user} job={bus.job} />

      <section aria-labelledby="moves" className="mt-10">
        <h2 id="moves" className="font-heading font-semibold text-text text-[22px]">
          {words.movesTitle}
        </h2>
        {bus.moves.length === 0 ? <p className="mt-2 text-[16px] text-muted">{words.noMoves}</p> : null}
        <ul className="mt-3 grid items-start gap-3 lg:grid-cols-2">
          {bus.moves.map((group) => (
            <li key={group.key} className="min-w-0 rounded-xl border border-border bg-surface p-4">
              <h3 className="text-[18px] text-text">
                <span className="font-medium">{words.what[group.what] ?? group.what}</span> · {group.days}
              </h3>
              {group.children.length > LONG_LIST ? (
                <details className="mt-1">
                  <summary className="min-h-[44px] cursor-pointer py-2 text-[18px] text-primary">{words.children(group.children.length)}</summary>
                  <Movers of={group.children} />
                </details>
              ) : (
                <Movers of={group.children} />
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** More children than this on the same days stay folded under their number. */
const LONG_LIST = 6;

function Movers({ of }: { of: Moves["children"] }) {
  return (
    <ul className="mt-1 divide-y divide-border">
      {of.map((child) => (
        <li key={child.id} className="py-2">
          <p className="flex items-baseline justify-between gap-3 text-[18px]">
            <span className="min-w-0 break-words text-text">{child.name}</span>
            <span className="shrink-0 text-muted">{child.section}</span>
          </p>
          {child.lines.map((line) => (
            <p key={line} className="mt-1 break-words text-[16px] text-muted">
              {line}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}
