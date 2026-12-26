"use client";

/**
 * Choose children: the Sections with how many of each are in the club or
 * team, and one Section's children with a tick for each. Nothing is kept
 * until Save, which saves the whole Section or none of it, and the foot of
 * the screen says beforehand how many are added and how many taken out.
 *
 * One Section at a time by a plain page load, and the same once it is saved,
 * as on Give houses (../../../admin/clubs/houses/HousesManager.tsx), because
 * Next.js 15.5 can leave a long page on screen after an in-app move or a
 * save (#252). While something here is not saved, a press on another Section
 * asks for Save or Undo first.
 */

import { useState } from "react";
import { saveGroupChildren } from "@/app/actions/clubs";
import { isTicked, unsavedChildren, type Ticks } from "@/lib/school/group-children";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../../../admin/copy";
import { PrimaryButton, TextButton } from "../../../admin/ui/buttons";
import { FormMessage } from "../../../admin/ui/fields";
import { useSetupAction } from "../../../admin/ui/useSetupAction";
import { groupCopy } from "../../copy";
import SectionLinks from "../../SectionLinks";
import type { ChooseChildrenPage } from "./read";

export default function ChildrenManager({
  school,
  terms,
  group,
  sections,
  shown,
  saved,
}: {
  school: string;
  terms: Terms;
  group: { id: string; name: string };
  sections: ChooseChildrenPage["sections"];
  shown: NonNullable<ChooseChildrenPage["shown"]>;
  /** How many children the save that brought the person here changed; null when none did. */
  saved: number | null;
}) {
  const words = groupCopy(terms);
  const copy = words.choose;
  const [ticks, setTicks] = useState<Ticks>({});
  const [saveFirst, setSaveFirst] = useState(false);
  // Saved, and the page is loading afresh.
  const [leaving, setLeaving] = useState(false);
  const action = useSetupAction();
  const busy = action.pending || leaving;

  const label = shown.label ?? words.children.noSection;
  const unsaved = unsavedChildren(shown.children, ticks);
  const joining = unsaved.filter((c) => c.joins).length;
  const inIt = shown.children.filter((c) => isTicked(c, ticks)).length;
  const href = (id: string) => `/${school}/clubs/${group.id}/children?section=${encodeURIComponent(id)}`;

  return (
    <div className="mt-8 grid items-start gap-8 @min-[56rem]:grid-cols-[17rem_minmax(0,1fr)]">
      <SectionLinks
        label={copy.sections}
        sections={sections.map((s) => ({ id: s.id, label: s.label ?? words.children.noSection, state: copy.inIt(s.inIt), marked: s.inIt > 0 }))}
        shown={shown.id}
        href={href}
        onPress={(event) => {
          if (unsaved.length === 0 && !busy) return;
          event.preventDefault();
          setSaveFirst(!busy);
        }}
      />

      <section aria-labelledby="section-shown" className="min-w-0">
        <div className="flex min-h-[57px] flex-wrap items-center gap-x-5 gap-y-2 border-b border-border pb-3">
          <h2 id="section-shown" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
            {label}
          </h2>
          <FormMessage error={null} done={saved !== null && unsaved.length === 0 ? copy.saved(shown.label, saved) : null} />
        </div>
        {shown.children.length === 0 ? (
          <p className="mt-4 text-[15px] text-muted">{shown.label === null ? copy.allPlaced(group.name) : copy.noChildren(shown.label)}</p>
        ) : (
          <>
            <ul aria-label={copy.children(label)} className="gap-x-12 @min-[60rem]:columns-2 @min-[104rem]:columns-3">
              {shown.children.map((c) => (
                <li key={c.id} className="break-inside-avoid border-b border-border">
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-x-3 py-2 text-[17px] text-text">
                    <input
                      type="checkbox"
                      checked={isTicked(c, ticks)}
                      disabled={busy}
                      onChange={(e) => {
                        action.setError(null);
                        setSaveFirst(false);
                        setTicks({ ...ticks, [c.id]: e.target.checked });
                      }}
                      className="h-5 w-5 shrink-0 accent-primary"
                    />
                    <span aria-hidden="true" className="w-7 shrink-0 text-right text-[15px] tabular-nums text-muted">
                      {c.rollNo ?? ""}
                    </span>
                    <span className="min-w-0">{c.name}</span>
                    {c.post ? <span className="text-[15px] text-muted">{words.captains.posts[c.post]}</span> : null}
                  </label>
                </li>
              ))}
            </ul>
            {/* Kept at the foot of the screen while the list scrolls, as on Give houses. */}
            <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-t border-border bg-bg px-1 py-3">
              <p className="text-[15px] tabular-nums text-text">{copy.count(inIt, shown.children.length, group.name)}</p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <FormMessage error={action.error ?? (saveFirst && unsaved.length > 0 ? copy.saveFirst(label) : null)} done={null} />
                {unsaved.length > 0 && !busy ? (
                  <>
                    <p className="text-[15px] text-muted">{copy.unsaved(joining, unsaved.length - joining)}</p>
                    <TextButton
                      type="button"
                      onClick={() => {
                        action.setError(null);
                        setSaveFirst(false);
                        setTicks({});
                      }}
                    >
                      {copy.undo}
                    </TextButton>
                  </>
                ) : null}
                <PrimaryButton
                  type="button"
                  busy={busy || unsaved.length === 0}
                  onClick={() => {
                    setSaveFirst(false);
                    action.run(() => saveGroupChildren(school, group.id, unsaved), {
                      onDone: ({ changed }) => {
                        setLeaving(true);
                        window.location.assign(`${href(shown.id)}&saved=${changed}`);
                      },
                    });
                  }}
                >
                  {busy ? ADMIN_COPY.common.saving : ADMIN_COPY.common.save}
                </PrimaryButton>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
