import ScrollToHash from "@/components/app/ScrollToHash";
import type { StaffActor } from "@/lib/school/staff-actor";
import AskFamilies from "./AskFamilies";
import { askChoices, CONFIRM_ANCHOR, confirmLines, sessionBegun } from "./confirmation";
import type { StudentsCopy } from "./copy";
import { type ClassRow, readEarliestStart, readNames, readNotConfirmed } from "./read";

const TEXT_LINK =
  "inline-flex items-center min-h-[44px] text-text text-[16px] font-medium underline underline-offset-4 decoration-muted hover:decoration-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 rounded-sm";

/**
 * "Confirmation" at the foot of the Students page (the families plan, P5,
 * reading 4; check 6): "Ask families", and Section by Section how many
 * families have not confirmed their child's details since they fell due, with
 * their names on asking. For whoever admits children, and only for the
 * children they admit (families_not_confirmed(), 20261222185000). It reads for
 * itself, so the rest of the page does not wait for it.
 */
export default async function Confirmations({
  actor,
  classes,
  copy,
  names,
  hrefOf,
  today,
}: {
  actor: StaffActor;
  classes: ClassRow[];
  copy: StudentsCopy;
  /** The line whose names are open, from the address (?names=). */
  names: string | null;
  /** The page's address with these names open, or none. */
  hrefOf: (names: string | null) => string;
  /** Today in India, YYYY-MM-DD. */
  today: string;
}) {
  const w = copy.confirm;
  const [rows, earliestStart] = await Promise.all([readNotConfirmed(actor), readEarliestStart(actor)]);
  const lines = confirmLines(classes, rows, w.unplaced);
  const begun = sessionBegun(earliestStart, today);
  if (lines.length === 0) return null;
  const opened = lines.find((l) => l.key === names && l.open.length > 0) ?? null;
  const children = opened ? await readNames(actor, opened.open) : [];
  return (
    <section aria-labelledby={CONFIRM_ANCHOR}>
      <ScrollToHash only={CONFIRM_ANCHOR} />
      <h2 id={CONFIRM_ANCHOR} className="mt-12 scroll-mt-4 font-heading font-semibold text-text text-[22px] leading-tight">
        {w.heading}
      </h2>
      <p className="mt-2 text-muted text-[18px]">{w.hint}</p>
      <AskFamilies school={actor.slug} choices={askChoices(lines, w.everyone)} words={w.form} />
      <ul className="mt-4 grid gap-x-10 gap-y-1 lg:grid-cols-2 2xl:grid-cols-3">
        {lines.map((l) => (
          <li key={l.key} className="flex flex-wrap content-start items-center gap-x-4 min-h-[44px] text-[18px] leading-[1.5]">
            <span className="text-text">{w.line(l.label, l.open.length, l.count, begun)}</span>
            {l.open.length > 0 ? (
              <a href={hrefOf(l === opened ? null : l.key)} aria-label={l === opened ? undefined : w.namesOf(l.label)} className={TEXT_LINK}>
                {l === opened ? w.fold : w.names}
              </a>
            ) : null}
            {l === opened ? (
              <ul aria-label={w.namesOf(l.label)} className="basis-full mb-2 flex flex-wrap gap-x-6">
                {children.map((c) => (
                  <li key={c.id}>
                    <a href={`/${actor.slug}/students/${c.id}`} aria-label={copy.openRecord(c.name)} className={TEXT_LINK}>
                      {c.name}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
