import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import { clockInWords } from "@/lib/timetable/times";
import type { ChangeStep } from "@/lib/transport/changes";
import { type ChangesOf, readBuses, readChanges, readRoutes, transportForPage } from "@/lib/transport/reads";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";

// Changes (docs/transport.md, part 2): every change to the school's buses with
// who made it, when, why, for which days, what it was and what it became,
// newest first, all of them or those of one bus or one route. The owner asked
// that the logs record each change to a route (22 December 2026). The database
// writes the lines, and nobody can alter one.
//
// Only for whoever keeps transport at this school today, and the admin
// (transportForPage()); the rest find it not there.
export const metadata: Metadata = { title: `${words.changes} — Rahat` };

const HEADS = ["what", "days", "was", "becomes"] as const;

export default async function TransportChangesPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ bus?: string; route?: string; page?: string }>;
}) {
  const { school } = await params;
  const actor = await transportForPage(school);
  if (!actor) notFound();
  const asked = await searchParams;
  const today = todayInIndia();
  const [{ buses }, routes] = await Promise.all([readBuses(actor, today), readRoutes(actor, today)]);
  // One bus or route of the school's own in use; anything else in the address shows every change.
  const bus = isUuid(asked.bus) ? buses.find((b) => b.id === asked.bus) : undefined;
  const route = !bus && isUuid(asked.route) ? routes.find((r) => r.id === asked.route) : undefined;
  const of: ChangesOf = bus ? { bus: bus.id } : route ? { route: route.id } : null;
  const page = /^[1-9]\d{0,4}$/.test(asked.page ?? "") ? Number(asked.page) : 1;
  const { steps, older } = await readChanges(actor, of, page, today);

  const here = `/${school}/transport/changes`;
  const about = bus ? `bus=${bus.id}&` : route ? `route=${route.id}&` : "";
  const back = bus
    ? { to: `/${school}/transport/buses/${bus.id}`, name: bus.name }
    : route
      ? { to: `/${school}/transport/routes/${route.id}`, name: route.name }
      : { to: `/${school}/transport`, name: words.title };

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={back.to} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {back.name}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.changes}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{of ? words.changesOf(back.name) : words.changesIntro}</p>
      {of ? (
        <p className="mt-2">
          <a href={here} className="text-[16px] font-medium text-primary underline underline-offset-4">
            {words.allChanges}
          </a>
        </p>
      ) : null}

      {steps.length === 0 ? (
        <p className="mt-8 text-[18px] text-text">{page > 1 ? words.noMoreChanges : words.noChanges}</p>
      ) : (
        <div className="mt-8 overflow-x-auto">
          <table className="w-full min-w-[56rem] border-collapse text-left text-[16px]">
            <thead className="text-[15px] text-muted">
              <tr>
                {HEADS.map((head) => (
                  <th key={head} scope="col" className={`py-2 pr-6 font-medium ${head === "days" ? "w-1/5" : "w-1/4"}`}>
                    {words.changeHeads[head]}
                  </th>
                ))}
              </tr>
            </thead>
            {steps.map((step) => (
              <Step key={step.key} step={step} />
            ))}
          </table>
        </div>
      )}

      {page > 1 || older ? (
        <nav aria-label={words.changes} className="mt-8 flex gap-6 text-[16px]">
          {page > 1 ? (
            <a href={`${here}?${about}page=${page - 1}`} className="font-medium text-primary underline underline-offset-4">
              {words.newer}
            </a>
          ) : null}
          {older ? (
            <a href={`${here}?${about}page=${page + 1}`} className="font-medium text-primary underline underline-offset-4">
              {words.older}
            </a>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

function Step({ step }: { step: ChangeStep }) {
  return (
    <tbody className="border-t border-border">
      <tr>
        <th scope="rowgroup" colSpan={HEADS.length} className="pt-4 text-[15px] font-normal text-muted">
          {words.madeBy(step.by, step.day, clockInWords(step.time))}
          {step.reason ? <span className="block text-text">{step.reason}</span> : null}
        </th>
      </tr>
      {step.lines.map((line) => (
        <tr key={line.id} className="align-top">
          <td className="break-words py-3 pr-6">
            <span className="block text-[14px] text-muted">{line.what}</span>
            <span className="text-text">{line.thing}</span>
          </td>
          <td className="py-3 pr-6 text-text">{line.days ?? words.nothing}</td>
          <Side said={line.was} look="text-muted" />
          <Side said={line.becomes} look="text-text" />
        </tr>
      ))}
    </tbody>
  );
}

function Side({ said, look }: { said: readonly string[]; look: string }) {
  return (
    <td className={`break-words py-3 pr-6 tabular-nums ${look}`}>
      {said.length === 0
        ? words.nothing
        : said.map((one) => (
            <span key={one} className="block">
              {one}
            </span>
          ))}
    </td>
  );
}
