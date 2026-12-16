"use client";

/**
 * Who receives a leaver's working files, on their page in School set-up
 * (L7a and L7b of docs/leaving-plan.md, Part 4): the admin chooses a
 * colleague (choose_files_receiver(), through chooseFilesReceiver()), or
 * leaves it to the next Class teacher: the colleague Apply gave their Class
 * teacher post to while still holding it, else whoever holds that post on the
 * day, however it was given (in Roles too, #1153), else the admin, as the
 * hourly clock decides (leaver_files_receiver()). Shown once a last day is saved; once the files
 * have passed it says to whom. On an admin's own page it only says another admin chooses.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { chooseFilesReceiver } from "@/app/actions/leaving-list";
import { LEAVING_LIST_WORDS as w } from "@/lib/school/leaving-stands";
import { PrimaryButton } from "../../ui/buttons";
import { FormMessage, SelectField, WIDTH } from "../../ui/fields";
import type { FilesReceiverView } from "./leaving-read";

/** On a leaving admin's own page: whom another admin chose, else who chooses. */
function ownLine(view: FilesReceiverView): string {
  const chosen = view.earlier ?? view.colleagues.find((c) => c.id === view.chosenId);
  return chosen ? w.filesOwnChosen(chosen.name) : w.filesOwn;
}

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";

export default function FilesReceiver({ school, staffId, view }: { school: string; staffId: string; view: FilesReceiverView }) {
  const router = useRouter();
  const [chosen, setChosen] = useState(view.chosenId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    // The earlier choice stands as it is: Rahat would not accept it again, so nothing is saved.
    if (view.earlier && chosen === view.earlier.id) return setDone(w.filesEarlierStays(view.earlier.name));
    setBusy(true);
    setError(null);
    setDone(null);
    const result = await chooseFilesReceiver(school, { staffId, receiverId: chosen || null }).catch(() => null);
    setBusy(false);
    if (!result) return setError(w.tryAgain);
    if (!result.ok) return setError(result.error);
    setDone(w.filesSaved(view.colleagues.find((c) => c.id === chosen)?.name ?? null));
    router.refresh();
  }

  return (
    <section aria-labelledby="person-files" className="min-w-0 border-t border-border pt-8">
      <h2 id="person-files" className={H2}>
        {w.filesHeading}
      </h2>
      {view.passed ? (
        <p className="mt-2 max-w-[60rem] text-[15px] text-text">{w.filesPassedTo(view.passed.name, view.passed.on)}</p>
      ) : view.own ? (
        <p className="mt-2 max-w-[60rem] text-[15px] text-muted">{ownLine(view)}</p>
      ) : (
        <form noValidate onSubmit={(e) => void save(e)} className="mt-2 flex max-w-[60rem] flex-col gap-3">
          <p className="text-[15px] text-muted">{w.filesIntro}</p>
          <div className="flex flex-wrap items-end gap-3">
            <SelectField
              id="person-files-receiver"
              label={w.filesLabel}
              value={chosen}
              onChange={(e) => {
                if (!busy) setChosen(e.target.value);
              }}
              aria-readonly={busy || undefined}
              width={WIDTH.name}
            >
              <option value="">{w.filesNobody}</option>
              {view.earlier ? <option value={view.earlier.id}>{w.filesEarlier(view.earlier.name)}</option> : null}
              {view.colleagues.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectField>
            <PrimaryButton type="submit" busy={busy}>
              {w.filesSave}
            </PrimaryButton>
          </div>
          <FormMessage done={done} error={error} />
        </form>
      )}
    </section>
  );
}
