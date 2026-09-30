"use client";

/**
 * The top of "Who teaches what": for the session shown, each Class in the
 * school's order, each of its Sections, and one row for every subject taught
 * to the whole Section, with the teaching group Rahat made for it
 * ("Mathematics for 8-B") and who teaches it. The admin assigns and ends
 * teachers row by row (TeacherList); nothing else here changes anything.
 */

import { useState } from "react";
import type { Terms } from "@/lib/terms";
import type { StaffOption } from "../structure-reads";
import { FormMessage } from "../ui/fields";
import { teachingCopy } from "./copy";
import TeacherList, { type TeacherView } from "./TeacherList";

export type WholeSubjectView = {
  classSubjectId: string;
  subjectName: string;
  /** Rahat's group for this subject and Section; null if it has not been made. */
  groupId: string | null;
  open: TeacherView[];
  earlier: TeacherView[];
};

export type WholeSectionView = { id: string; label: string; subjects: WholeSubjectView[] };

export type WholeClassView = { id: string; name: string; sections: WholeSectionView[] };

const H2 = "font-heading font-semibold text-text text-[22px] sm:text-[24px] leading-[1.2] tracking-tight";
const H3 = "font-heading font-semibold text-[19px] leading-[1.3] text-text";
const H4 = "text-[16px] font-medium leading-[1.4] text-text";

export default function WholeSectionTeaching({
  school,
  terms,
  session,
  classes,
  staff,
}: {
  school: string;
  terms: Terms;
  session: { id: string; name: string };
  /** Only the Classes that have a Section this session and a subject taught to the whole Section. */
  classes: readonly WholeClassView[];
  staff: readonly StaffOption[];
}) {
  const copy = teachingCopy(terms);
  const words = copy.whole;
  const [announce, setAnnounce] = useState<string | null>(null);

  return (
    <section aria-labelledby="whole-section-teaching" className="min-w-0">
      <h2 id="whole-section-teaching" className={H2}>
        {words.heading}
      </h2>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-muted">{words.intro}</p>
      <div className="mt-4">
        <FormMessage done={announce} />
      </div>

      {/* Wide screens spend their width on Sections side by side, two or
          three to a row, never on wider rows. */}
      <div aria-label={words.listLabel(session.name)} role="list" className="mt-3 flex flex-col gap-10">
        {classes.map((c) => (
          <div key={c.id} role="listitem">
            <h3 className={H3}>{c.name}</h3>
            <div className="mt-3 grid grid-cols-1 gap-4 xl:grid-cols-2 2xl:grid-cols-3">
              {c.sections.map((s) => (
                <section key={s.id} aria-label={s.label} className="min-w-0 rounded-md border border-border bg-surface">
                  <h4 className={`${H4} border-b border-border px-4 py-3 sm:px-5`}>{s.label}</h4>
                  <ul className="divide-y divide-border px-4 sm:px-5">
                    {s.subjects.map((sub) => (
                      <li key={sub.classSubjectId} className="py-3 md:grid md:grid-cols-[minmax(7rem,10rem)_minmax(0,1fr)] md:gap-4">
                        <h5 className="py-2 text-[15px] font-medium text-text">{sub.subjectName}</h5>
                        <TeacherList
                          school={school}
                          copy={copy}
                          groupId={sub.groupId}
                          what={words.groupLabel(sub.subjectName, s.label)}
                          closed={false}
                          open={sub.open}
                          earlier={sub.earlier}
                          staff={staff}
                          onSaid={setAnnounce}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
