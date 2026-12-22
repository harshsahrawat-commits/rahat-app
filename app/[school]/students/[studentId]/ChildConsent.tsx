import type { OfficeConsent } from "../consent";
import { CONSENT_COPY as w } from "./copy";

/**
 * On a child's record, whether the family agreed that the school keeps it in
 * Rahat (docs/parents-consent.md): each parent's answer that stands, with who
 * and the day, and the ones they replaced under Earlier, since the school has
 * to be able to show what was answered. "Not answered" while the page in force
 * waits for a parent. For the admin, whoever admits children and whoever reads
 * the family's part (child_consents(), 20261225030000). Nothing here changes
 * an answer: only the parent does.
 */
export default function ChildConsent({ consent }: { consent: OfficeConsent }) {
  return (
    <section aria-labelledby="child-consent-heading" className="mt-10">
      <h2 id="child-consent-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {w.heading}
      </h2>
      <p className="mt-2 text-[15px] text-muted">{w.hint}</p>
      {consent.waiting ? <p className="mt-3 text-text text-[18px]">{w.waiting}</p> : null}
      {consent.standing.map((line) => (
        <p key={line} className="mt-3 text-text text-[18px]">
          {line}
        </p>
      ))}
      {consent.earlier.length > 0 ? (
        <>
          <h3 className="mt-5 text-muted text-[15px]">{w.earlier}</h3>
          <ul aria-label={w.earlier} className="mt-1 flex flex-col gap-1">
            {consent.earlier.map((line, i) => (
              <li key={i} className="text-[15px] leading-[1.5] text-text">
                {line}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
