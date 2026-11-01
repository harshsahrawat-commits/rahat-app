/**
 * The filter above the list on My memory (the memory plan, pull request 5):
 * words to find, a child (or "Not about a child"), a kind, and whether to
 * show what is no longer true. A plain form that puts its choices in the
 * address (?q=&about=&kind=&closed=1), so it works without the browser
 * running anything and a filtered list can be kept as a link; the page reads
 * it (components/memory/my-memory.ts, readFilter). "Clear" goes back to the
 * whole list. Search through Supermemory comes later (pull request 8).
 */

import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { MY_MEMORY_COPY as COPY } from "@/components/memory/copy";
import type { MemoryFilter } from "@/components/memory/my-memory";

type Props = {
  /** The page's own address. */
  action: string;
  filter: MemoryFilter;
  /** The children the person has written about, by name. */
  childOptions: readonly { id: string; name: string }[];
  /** Whether anything is filtered, so Clear appears. */
  filtered: boolean;
};

export default function MemoryFilterForm({ action, filter, childOptions, filtered }: Props) {
  return (
    <form method="get" action={`${action}#your-notes`} role="search" className="mt-4 flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 sm:p-6">
      <TextField id="memory-q" name="q" type="search" label={COPY.search} defaultValue={filter.words} maxLength={200} width={WIDTH.wide} />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <SelectField id="memory-about" name="about" label={COPY.child} defaultValue={filter.about} width={WIDTH.name}>
          <option value="">{COPY.anyChild}</option>
          <option value="none">{COPY.notAboutChild}</option>
          {childOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <SelectField id="memory-kind" name="kind" label={COPY.show} defaultValue={filter.kind} width={WIDTH.name}>
          <option value="all">{COPY.everything}</option>
          <option value="notes">{COPY.notes}</option>
          <option value="promises">{COPY.promises}</option>
          <option value="record">{COPY.onRecord}</option>
        </SelectField>
      </div>
      <label className="inline-flex min-h-[44px] w-fit cursor-pointer items-center gap-3 text-[18px] text-text">
        <input type="checkbox" name="closed" value="1" defaultChecked={filter.closed} className="h-5 w-5 accent-primary" />
        {COPY.includeClosed}
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit">{COPY.find}</PrimaryButton>
        {filtered ? (
          <a href={`${action}#your-notes`} className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline">
            {COPY.clear}
          </a>
        ) : null}
      </div>
    </form>
  );
}
