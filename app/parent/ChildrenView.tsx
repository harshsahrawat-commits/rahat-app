"use client";

import { useEffect, useState } from "react";
import { fetchChild } from "./parent-api";
import {
  identityFields,
  type ChildGroup,
  type ChildRecord,
  type ChildRow,
  type Loaded,
} from "./parent-view";
import { PARENT_COPY } from "./copy";

/**
 * The family, once the parent has confirmed it.
 *
 * One child goes straight to their record — a switcher over a list of one is a
 * screen that exists only to be tapped through. Two or more get the switcher,
 * grouped by school, because a family with children at two Rahat schools is the
 * case the whole parent model was shaped around.
 *
 * READ-ONLY IN THIS SLICE. The two-button correction flow arrives later, and
 * the line under the record says so plainly rather than leaving a parent
 * hunting for an edit button that is not there.
 *
 * THE SCHOOL NAME COMES FROM THE LIST, not the single-child endpoint: that
 * response carries a school id and no name, and turning an id into a name is
 * exactly the read a parent has no policy for. The switcher already holds it.
 */
export default function ChildrenView({
  groups,
  total,
}: {
  groups: ChildGroup[];
  total: number;
}) {
  const rows = groups.flatMap((group) => group.children);
  const onlyChildId = total === 1 ? (rows[0]?.id ?? null) : null;

  const [selectedId, setSelectedId] = useState<string | null>(onlyChildId);
  const [record, setRecord] = useState<Loaded<ChildRecord> | null>(null);

  useEffect(() => {
    if (selectedId === null) {
      setRecord(null);
      return;
    }
    let live = true;
    setRecord(null);
    void fetchChild(selectedId).then((result) => {
      if (live) setRecord(result);
    });
    return () => {
      live = false;
    };
  }, [selectedId]);

  if (selectedId === null) {
    return (
      <div>
        <h1 className="font-heading font-semibold text-text text-[28px] sm:text-[34px] leading-[1.15] tracking-tight">
          {PARENT_COPY.family.heading}
        </h1>

        <div className="mt-8 flex flex-col gap-8">
          {groups.map((group) => (
            <section key={group.schoolId}>
              {/* No label at all when the school is unknown — never invented copy. */}
              {group.schoolName ? (
                <h2 className="text-muted text-[14px] uppercase tracking-[0.08em]">
                  {group.schoolName}
                </h2>
              ) : null}
              <ul className="mt-3 flex flex-col gap-3">
                {group.children.map((child) => (
                  <li key={child.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(child.id)}
                      className="w-full text-left bg-surface border border-border rounded-md px-5 py-4 hover:border-muted/50 transition-colors cursor-pointer min-h-[64px]"
                    >
                      <span className="block font-heading font-semibold text-text text-[19px] leading-[1.25]">
                        {child.fullName}
                      </span>
                      {child.classLabel ? (
                        <span className="block mt-1 text-muted text-[15px]">
                          {child.classLabel}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    );
  }

  const listRow: ChildRow | undefined = rows.find((child) => child.id === selectedId);
  const showBack = total > 1;

  return (
    <div>
      {showBack ? (
        <button
          type="button"
          onClick={() => setSelectedId(null)}
          className="text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted transition-colors text-[15px] cursor-pointer min-h-[44px]"
        >
          {PARENT_COPY.family.back}
        </button>
      ) : null}

      {record === null ? (
        <p role="status" aria-live="polite" className="text-muted text-[17px]">
          {PARENT_COPY.loading}
        </p>
      ) : !record.ok ? (
        <div>
          <h1 className="font-heading font-semibold text-text text-[26px] sm:text-[32px] leading-[1.15] tracking-tight">
            {PARENT_COPY.failed.heading}
          </h1>
          {/* The endpoint's own words, unrewritten. */}
          <p className="mt-4 text-muted text-[17px] leading-[1.6]">{record.error}</p>
        </div>
      ) : (
        <div className={showBack ? "mt-6" : undefined}>
          <h1 className="font-heading font-semibold text-text text-[28px] sm:text-[34px] leading-[1.15] tracking-tight">
            {record.value.fullName}
          </h1>
          {listRow?.classLabel ? (
            <p className="mt-2 text-muted text-[16px]">{listRow.classLabel}</p>
          ) : null}

          <dl className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5">
            {identityFields(record.value, listRow?.schoolName ?? null).map((field) => (
              <div key={field.label}>
                <dt className="text-muted text-[13px]">{field.label}</dt>
                <dd className="mt-1 text-text text-[16px]">{field.value}</dd>
              </div>
            ))}
          </dl>

          <p className="mt-10 text-muted text-[15px] leading-[1.6] max-w-[52ch]">
            {PARENT_COPY.family.correction}
          </p>
        </div>
      )}
    </div>
  );
}
