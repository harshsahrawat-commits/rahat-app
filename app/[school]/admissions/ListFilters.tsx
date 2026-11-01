"use client";

/**
 * The session and Class menus of the applications list: choosing one changes
 * the address (?session=, ?class=), and the page reads the list again with it.
 * The status filters beside them are plain links. With every filter cleared
 * the address is ?all=1, the whole list, so that the page does not open the
 * person's remembered filters instead (./remembered-filters.ts).
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SelectField } from "@/app/[school]/admin/ui/fields";

type Option = { id: string; name: string };

export default function ListFilters({
  sessions,
  classes,
  labels,
}: {
  sessions: Option[];
  classes: Option[];
  labels: { session: string; allSessions: string; klass: string; allClasses: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function choose(key: "session" | "class", value: string) {
    const next = new URLSearchParams(params.toString());
    next.delete("all");
    if (value) next.set(key, value);
    else next.delete(key);
    const query = next.toString();
    router.replace(`${pathname}?${query || "all=1"}`, { scroll: false });
  }

  return (
    <div className="flex flex-wrap gap-4">
      <SelectField
        id="applications-session"
        label={labels.session}
        value={params.get("session") ?? ""}
        onChange={(e) => choose("session", e.target.value)}
        width="w-full sm:w-[14rem]"
      >
        <option value="">{labels.allSessions}</option>
        {sessions.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </SelectField>
      <SelectField
        id="applications-class"
        label={labels.klass}
        value={params.get("class") ?? ""}
        onChange={(e) => choose("class", e.target.value)}
        width="w-full sm:w-[14rem]"
      >
        <option value="">{labels.allClasses}</option>
        {classes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </SelectField>
    </div>
  );
}
