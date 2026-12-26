/**
 * A list of homework, drawn the same wherever it is read: the teacher's
 * Homework page, a child's page on both sides, and Your Class. What is due
 * comes first, under its day; the days gone by are folded away under "Past".
 * The order and the words are lib/homework/by-day.ts.
 *
 * `open` gives the address of the piece's own page, where whoever sets the
 * class's homework changes it and marks who did not do it, or null for one
 * the reader may only read; a family is given none. `fileAt` gives the address a
 * worksheet opens at, which differs between staff and a family; it opens in a
 * tab of its own, so the list stays where it was. On one child's page
 * `handedInFileAt` does the same for the photos his family handed in, and
 * `foot` draws what stands under a piece there: the family's "Hand in".
 *
 * No hooks, so it renders on the server and in the family's pages alike.
 */

import type { ReactNode } from "react";
import { HOMEWORK_LINK, HomeworkFileLinks } from "@/components/homework/HomeworkFileLinks";
import { handedInLine, homeworkByDay, notDoneLine, setLine, type HomeworkDay, type HomeworkItem } from "@/lib/homework/by-day";
import { HOMEWORK_PAST_DAYS } from "@/lib/homework/rules";
import { PROSE } from "@/lib/page-frame";
import { dayNamed } from "@/lib/recheck/copy";

type Shown<T> = {
  open?: (item: T) => string | null;
  fileAt: (fileId: string) => string;
  /** Only where the list is one child's, since only then does a piece carry what was handed in. */
  handedInFileAt?: (fileId: string) => string;
  foot?: (item: T) => ReactNode;
  /** As many days a row as there is room for, measured on the list's own column (#94). */
  wide?: boolean;
};

export default function HomeworkList<T extends HomeworkItem>({
  items,
  today,
  none,
  ...shown
}: {
  items: readonly T[];
  today: string;
  /** What it says when nothing is due. */
  none: string;
} & Shown<T>) {
  const { ahead, past } = homeworkByDay(items, today);
  return (
    <>
      {ahead.length === 0 ? <p className={`mt-4 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{none}</p> : <Days days={ahead} {...shown} />}
      {past.length > 0 ? (
        <details className="mt-8">
          <summary className="min-h-[44px] cursor-pointer font-heading text-[20px] font-semibold text-text">Past</summary>
          <p className="mt-1 text-[15px] text-muted">{`The last ${HOMEWORK_PAST_DAYS} days.`}</p>
          <Days days={past} {...shown} />
        </details>
      ) : null}
    </>
  );
}

function Days<T extends HomeworkItem>({ days, open, fileAt, handedInFileAt, foot, wide = false }: { days: readonly HomeworkDay<T>[] } & Shown<T>) {
  const list = (
    <ul className={`mt-4 grid items-start gap-x-6 gap-y-8 ${wide ? "@3xl:grid-cols-2 @6xl:grid-cols-3" : ""}`}>
      {days.map((d) => (
        <li key={d.day} className="min-w-0">
          <h3 className="text-[18px] font-medium text-text">{d.heading}</h3>
          <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-bg">
            {d.items.map((item) => {
              const href = open?.(item) ?? null;
              return (
                <li key={item.id} className="flex flex-wrap items-start gap-x-6 gap-y-1 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-[16rem]">
                    <p className="text-[18px] font-medium text-text">{item.title}</p>
                    <p className={`mt-1 whitespace-pre-line break-words text-[18px] leading-[1.55] text-text ${PROSE}`}>{item.body}</p>
                    <HomeworkFileLinks label={`Worksheets for ${item.title}`} files={item.files} at={fileAt} />
                    {item.handedIn && handedInFileAt ? (
                      <div className="mt-1">
                        <p className="text-[15px] font-medium text-text">{handedInLine(item.handedIn)}</p>
                        <HomeworkFileLinks label={`Handed in for ${item.title}`} files={item.handedIn.files} at={handedInFileAt} />
                      </div>
                    ) : null}
                    {notDoneLine(item) ? <p className="mt-1 text-[15px] font-medium text-text">{notDoneLine(item)}</p> : null}
                    <p className="mt-1 text-[15px] text-muted">{setLine(item)}</p>
                    {foot?.(item)}
                  </div>
                  {href ? (
                    <a
                      href={href}
                      aria-label={`Open ${item.title} homework due ${dayNamed(item.dueOn)}`}
                      className={`${HOMEWORK_LINK} text-muted decoration-muted/40 hover:text-text`}
                    >
                      Open
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
  return wide ? <div className="@container">{list}</div> : list;
}
