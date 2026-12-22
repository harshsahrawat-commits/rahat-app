/**
 * The search above My memory's cards (the memory plan, pull request 5;
 * layout B): words to find, and whether to show what is no longer true. A
 * plain form that puts its choices in the address (?q=&closed=1), so it
 * works without the browser running anything and a search can be kept as a
 * link; the page reads it (components/memory/my-memory.ts, readFilter).
 * "Clear" goes back to every card. The page looks for the words by meaning
 * in Supermemory (pull request 8), or matches them itself when it cannot.
 */

import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { MY_MEMORY_COPY as COPY } from "@/components/memory/copy";
import type { MemoryFilter } from "@/components/memory/my-memory";

type Props = {
  /** The page's own address. */
  action: string;
  filter: MemoryFilter;
  /** Whether anything is filtered, so Clear appears. */
  filtered: boolean;
};

export default function MemoryFilterForm({ action, filter, filtered }: Props) {
  return (
    <form method="get" action={`${action}#your-notes`} role="search" className="flex flex-wrap items-end gap-x-6 gap-y-4">
      <TextField id="memory-q" name="q" type="search" label={COPY.search} defaultValue={filter.words} maxLength={200} width={WIDTH.wide} />
      <label className="inline-flex min-h-[44px] w-fit cursor-pointer items-center gap-3 text-[18px] text-text">
        <input type="checkbox" name="closed" value="1" defaultChecked={filter.closed} className="h-5 w-5 accent-primary" />
        {COPY.includeClosed}
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit">{COPY.find}</PrimaryButton>
        {filtered ? (
          // A plain link, not next/link: on a long page Next.js 15.5 can stall an in-app move (#252).
          // delete-confirm-allow: empties the search; nothing is deleted.
          <a href={action} className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline">
            {COPY.clear}
          </a>
        ) : null}
      </div>
    </form>
  );
}
