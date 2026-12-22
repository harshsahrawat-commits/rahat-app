import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { placeChild, takeChildOff } from "@/app/actions/transport";
import { SaveForm } from "@/components/app/SaveForm";
import ChildRides from "@/components/transport/ChildRides";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { BOTH_WAYS, TRIPS } from "@/lib/transport/form";
import { readChildren, readChildRides, readRoutesWithStops, transportForPage } from "@/lib/transport/reads";
import { ridesABus } from "@/lib/transport/riders";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";
import { type Asked, BOX, BUTTON, DaysBoxes, HINT, LABEL, Notice, PRIMARY, StopChoices, SUMMARY } from "../../parts";

// One child on the buses (docs/transport.md, part 2): Mr Khan (Transport
// in-charge) sees which bus takes Aarav (6-B) to school and home, today and as
// planned, as the family reads it (child_bus()), and gives him a stop for one
// journey or both, from a day, for good or for some days, or takes him off.
// Nothing here changes a fee.
//
// Only for whoever keeps transport at this school today, and the admin
// (transportForPage()); the rest, and a child who is not one of the school's,
// find it not there.
export const metadata: Metadata = { title: `${words.childrenTitle} — Rahat` };

export default async function TransportChildPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; studentId: string }>;
  searchParams: Promise<Asked>;
}) {
  const { school, studentId } = await params;
  const actor = await transportForPage(school);
  if (!actor || !isUuid(studentId)) notFound();
  const asked = await searchParams;
  const today = todayInIndia();
  const child = (await readChildren(actor, [studentId], today)).get(studentId);
  if (!child) notFound();
  const [rides, routes] = await Promise.all([readChildRides(actor, studentId, today), readRoutesWithStops(actor, today)]);
  const planned = TRIPS.some((trip) => rides[trip].next.length > 0);
  const rider = ridesABus(rides);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/transport/children`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.childrenTitle}
        </a>
      </p>
      <h1 className="mt-3 break-words font-heading font-semibold text-text text-[32px] leading-[1.15]">{child.name}</h1>
      {child.section ? <p className="mt-2 text-[18px] text-muted">{child.section}</p> : null}
      <Notice asked={asked} />

      <div className="mt-8">
        <ChildRides rides={rides} />
      </div>
      {planned ? <p className={`mt-3 ${HINT}`}>{words.takeBackChild}</p> : null}

      <h2 className="mt-10 font-heading text-[26px] font-semibold text-text">{words.placeTitle}</h2>
      <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{words.placeIntro}</p>
      {routes.length === 0 ? (
        <p className="mt-4 text-[18px] text-text">{words.noRoutes}</p>
      ) : (
        <SaveForm action={placeChild.bind(null, school, studentId)} className="mt-4 flex flex-col items-start gap-4">
          <StopChoices routes={routes} />
          <DaysBoxes today={today} id="place" hint={words.placeHint} reasonHint={words.familyReasonHint} />
          <button type="submit" className={PRIMARY}>
            {words.save}
          </button>
        </SaveForm>
      )}

      {rider ? (
        <details className="mt-8">
          <summary className={SUMMARY}>{words.takeOff}</summary>
          <SaveForm action={takeChildOff.bind(null, school, studentId)} className="mt-3 flex flex-col items-start gap-4">
            <label className="flex min-w-0 flex-col gap-1">
              <span className={LABEL}>{words.journey}</span>
              <select name="journey" defaultValue={BOTH_WAYS} className={`${BOX} w-60 max-w-full`}>
                <option value={BOTH_WAYS}>{words.bothWays}</option>
                {TRIPS.map((trip) => (
                  <option key={trip} value={trip}>
                    {words.way[trip]}
                  </option>
                ))}
              </select>
            </label>
            <DaysBoxes today={today} id="off" hint={words.takeOffHint} reasonHint={words.familyReasonHint} />
            <button type="submit" className={BUTTON}>
              {words.takeOff}
            </button>
          </SaveForm>
        </details>
      ) : null}
    </div>
  );
}
