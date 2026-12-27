import ScrollToHash from "@/components/app/ScrollToHash";
import type { StaffActor } from "@/lib/school/staff-actor";
import { CONSENT_ANCHOR, consentLines } from "./consent";
import type { StudentsCopy } from "./copy";
import { type ClassRow, readFamiliesConsent, readNames } from "./read";

const TEXT_LINK =
  "inline-flex items-center min-h-[44px] text-text text-[16px] font-medium underline underline-offset-4 decoration-muted hover:decoration-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 rounded-sm";

/**
 * "Consent" at the foot of the Students page (docs/parents-consent.md):
 * Section by Section, how many families have not agreed that the school keeps
 * their child's record in Rahat and how many have not answered, with their
 * names on asking, those who said no first. For whoever admits children, and
 * only for the children they admit (families_consent(), 20261225030000);
 * nothing while no family is asked. It reads for itself, so the rest of the
 * page does not wait for it.
 */
export default async function Consents({
  actor,
  classes,
  copy,
  names,
  hrefOf,
}: {
  actor: StaffActor;
  classes: ClassRow[];
  copy: StudentsCopy;
  /** The line whose names are open, from the address (?consent=). */
  names: string | null;
  /** The page's address with these names open, or none. */
  hrefOf: (names: string | null) => string;
}) {
  const w = copy.consent;
  const lines = consentLines(classes, await readFamiliesConsent(actor), copy.confirm.unplaced);
  if (lines.length === 0) return null;
  const opened = lines.find((l) => l.key === names && l.notAgreed.length + l.waiting.length > 0) ?? null;
  const [notAgreed, waiting] = opened ? await Promise.all([readNames(actor, opened.notAgreed), readNames(actor, opened.waiting)]) : [[], []];
  const groups = [
    { title: w.notAgreed, children: notAgreed },
    { title: w.waiting, children: waiting },
  ].filter((g) => g.children.length > 0);
  return (
    <section aria-labelledby={CONSENT_ANCHOR}>
      <ScrollToHash only={CONSENT_ANCHOR} />
      <h2 id={CONSENT_ANCHOR} className="mt-12 scroll-mt-4 font-heading font-semibold text-text text-[22px] leading-tight">
        {w.heading}
      </h2>
      <p className="mt-2 text-muted text-[18px]">{w.hint}</p>
      <ul className="mt-4 grid gap-x-10 gap-y-1 lg:grid-cols-2 2xl:grid-cols-3">
        {lines.map((l) => (
          <li key={l.key} className="flex flex-wrap content-start items-center gap-x-4 min-h-[44px] text-[18px] leading-[1.5]">
            <span className="text-text">{w.line(l.label, l.notAgreed.length, l.waiting.length, l.count)}</span>
            {l.notAgreed.length + l.waiting.length > 0 ? (
              <a href={hrefOf(l === opened ? null : l.key)} aria-label={l === opened ? undefined : w.namesOf(l.label)} className={TEXT_LINK}>
                {l === opened ? w.fold : w.names}
              </a>
            ) : null}
            {l === opened
              ? groups.map((g) => (
                  <div key={g.title} className="basis-full mb-2">
                    <p className="text-muted text-[15px]">{g.title}</p>
                    <ul aria-label={`${g.title}, ${l.label}`} className="flex flex-wrap gap-x-6">
                      {g.children.map((c) => (
                        <li key={c.id}>
                          <a href={`/${actor.slug}/students/${c.id}`} aria-label={copy.openRecord(c.name)} className={TEXT_LINK}>
                            {c.name}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
