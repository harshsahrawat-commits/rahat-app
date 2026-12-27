"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { childPath, type ChildGroup, type ClosedChildren } from "./parent-view";
import { PARENT_COPY } from "./copy";
import ConsentClosed from "./ConsentClosed";
import FamilyLists from "./FamilyLists";

/**
 * The family, once the parent has confirmed it: each child is a door to their
 * own page.
 *
 * One child goes straight through — a list of one is a screen that exists only
 * to be tapped past. Two or more get the list, grouped by school, because a
 * family with children at two Rahat schools is the case the whole parent model
 * was shaped around.
 *
 * Children are links, not buttons, now that each has an address: a parent can
 * keep their child's page open, send it to the other parent, or come back to it
 * from the browser's history.
 *
 * A child whose pages a "Don't agree" closed is named under the others, with
 * the way back (ConsentClosed.tsx); then the list shows even for one child, so
 * that way is never skipped.
 *
 * Above the list, "Waiting for you" and "For your information" for every child
 * (FamilyLists.tsx; the owner, 29 October 2026), each item naming its child.
 */
export default function FamilyHome({
  groups,
  total,
  closed,
}: {
  groups: ChildGroup[];
  total: number;
  closed: ClosedChildren | null;
}) {
  const router = useRouter();
  const onlyChildId = total === 1 && closed === null ? (groups[0]?.children[0]?.id ?? null) : null;

  useEffect(() => {
    if (onlyChildId !== null) router.replace(childPath(onlyChildId));
  }, [onlyChildId, router]);

  if (onlyChildId !== null) {
    return (
      <p role="status" aria-live="polite" className="text-muted text-[18px]">
        {PARENT_COPY.loading}
      </p>
    );
  }

  if (total === 0 && closed !== null) return <ConsentClosed closed={closed} alone />;

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {PARENT_COPY.family.heading}
      </h1>

      <div className="mt-10">
        <FamilyLists />
      </div>

      <div className="mt-14 flex flex-col gap-8">
        {groups.map((group) => (
          <section key={group.schoolId}>
            {/* No label at all when the school is unknown — never invented copy. */}
            {group.schoolName ? (
              <h2 className="text-muted text-[15px]">{group.schoolName}</h2>
            ) : null}
            {/* Children side by side when there is room, each card the same
                width, rather than one card stretched across a monitor. */}
            <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3">
              {group.children.map((child) => (
                <li key={child.id}>
                  <Link
                    href={childPath(child.id)}
                    className="block bg-surface border border-border rounded-md px-5 py-4 hover:border-edge transition-colors min-h-[64px]"
                  >
                    <span className="block font-heading font-semibold text-text text-[22px] leading-[1.25]">
                      {child.fullName}
                    </span>
                    {child.classLabel ? (
                      <span className="block mt-1 text-muted text-[15px]">
                        {child.classLabel}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {closed !== null ? <ConsentClosed closed={closed} /> : null}
      </div>
    </div>
  );
}
