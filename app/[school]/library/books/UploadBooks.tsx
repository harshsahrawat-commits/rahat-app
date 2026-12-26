"use client";

/**
 * "Upload sheet" on Books (docs/library.md, part 8): the sheet to choose,
 * Check, what Rahat read (each column, which the Library can change, the rows
 * to fix, how many copies are new) and one Save once no row is left to fix.
 *
 * The file stays in the browser between the check and the save, and the save
 * reads it again on the server (app/actions/library-sheet.ts). Its bytes are
 * copied each time: Chrome will not send a chosen file that changed on disk
 * after it was chosen, so then the file is chosen again; the box is emptied as
 * it is opened, because it says nothing when the same file is chosen twice.
 */

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { checkLibrarySheet, saveLibrarySheet, type SheetCheck } from "@/app/actions/library-sheet";
import Button from "@/components/ui/Button";
import { ROLES, SHEET_MAX_BYTES, type Role } from "@/lib/library/sheet";
import { SHEET_WORDS as W } from "@/lib/library/sheet-words";

type Checked = Extract<SheetCheck, { ok: true }>;
type Refused = { ok: false; error: string };

/** Rows of the sheet with what is said of each, and how many more there are. */
function SheetRows({ rows, more }: { rows: { row: number; words: string }[]; more: number }) {
  return (
    <>
      <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-bg">
        {rows.map((r, i) => (
          <li key={`${r.row}-${i}`} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 px-4 py-2 text-[15px]">
            <span className="font-medium text-text">{W.row(r.row)}</span>
            <span className="text-text">{r.words}</span>
          </li>
        ))}
      </ul>
      {more > 0 ? <p className="mt-2 text-[15px] text-muted">{W.moreProblems(more)}</p> : null}
    </>
  );
}

export default function UploadBooks({ slug }: { slug: string }) {
  const id = useId();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  function forget() {
    setChecked(null);
    setRoles(null);
    setFile(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  function choose(chosen: File | null) {
    setFile(chosen);
    setChecked(null);
    setRoles(null);
    setSaid(null);
  }

  /** Sends the chosen file and the columns to an action; a refusal in words when it cannot. */
  async function send<T>(doing: "check" | "save", withRoles: Role[] | null, action: (slug: string, form: FormData) => Promise<T | Refused>): Promise<T | Refused> {
    if (!file) return { ok: false, error: W.errors.noFile };
    // Refused here too: a server action's body stops at 3 MB, past which no words would come back.
    if (file.size > SHEET_MAX_BYTES) return { ok: false, error: W.errors.tooBig };
    setBusy(doing);
    try {
      const form = new FormData();
      try {
        form.set("file", new File([await file.arrayBuffer()], file.name, { type: file.type }));
      } catch {
        forget();
        return { ok: false, error: W.errors.changed };
      }
      if (withRoles) form.set("roles", JSON.stringify(withRoles));
      return await action(slug, form);
    } catch {
      return { ok: false, error: W.errors.couldnt };
    } finally {
      setBusy(null);
    }
  }

  async function check(withRoles: Role[] | null) {
    if (busy) return;
    setSaid(null);
    setChecked(null);
    const result = await send("check", withRoles, checkLibrarySheet);
    if (!result.ok) return setSaid({ ok: false, text: result.error });
    setChecked(result);
    setRoles(result.columns.map((c) => c.role));
  }

  async function save() {
    if (busy) return;
    setSaid(null);
    const result = await send("save", roles, saveLibrarySheet);
    if (!result.ok) return setSaid({ ok: false, text: result.error });
    forget();
    setSaid({ ok: true, text: W.saved(result.books, result.copies, result.already, result.numbered, result.priced) });
    router.refresh();
  }

  function changeRole(i: number, role: Role) {
    if (!roles) return;
    const next = roles.map((r, j) => (j === i ? role : r));
    setRoles(next);
    void check(next);
  }

  const canSave = !!checked && !checked.columnError && checked.wrongRows === 0 && checked.ready + checked.priced > 0;

  return (
    <details className="rounded-xl border border-border bg-surface">
      <summary className="flex min-h-[56px] cursor-pointer items-center px-5 text-[18px] font-semibold text-text marker:text-muted">{W.title}</summary>
      <div className="border-t border-border px-5 pb-6 pt-4">
        <p className="max-w-[70ch] text-[16px] leading-[1.55] text-muted">{W.intro}</p>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void check(roles);
          }}
          className="mt-5 flex flex-wrap items-end gap-4"
        >
          <label htmlFor={`${id}-file`} className="flex flex-col gap-1">
            <span className="text-[15px] font-medium text-text">{W.file}</span>
            <input
              ref={fileRef}
              id={`${id}-file`}
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              disabled={busy !== null}
              onClick={(e) => {
                e.currentTarget.value = "";
                choose(null);
              }}
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
              className="block w-full max-w-[28rem] text-[15px] text-text file:mr-3 file:rounded-md file:border file:border-edge file:bg-bg file:px-3 file:py-1.5 file:text-[15px] file:text-text"
            />
          </label>
          <Button type="submit" variant="secondary" busy={busy !== null}>
            {busy === "check" ? W.checking : W.check}
          </Button>
          {canSave ? (
            <Button type="button" busy={busy !== null} onClick={() => void save()}>
              {busy === "save" ? W.saving : W.save}
            </Button>
          ) : null}
        </form>

        {said ? (
          <p role={said.ok ? "status" : "alert"} className={`mt-4 text-[16px] ${said.ok ? "text-text" : "text-error"}`}>
            {said.text}
          </p>
        ) : null}

        {checked && roles ? (
          <div className="mt-6 flex flex-col gap-6" role="status">
            <section aria-labelledby={`${id}-columns`}>
              <h3 id={`${id}-columns`} className="text-[18px] font-semibold text-text">
                {W.columnsTitle}
              </h3>
              <p className="mt-1 text-[15px] text-muted">{W.columnsHint}</p>
              {checked.tabs ? <p className="mt-2 text-[16px] font-medium text-text">{checked.tabs}</p> : null}
              <div className="mt-3 grid gap-x-6 gap-y-2 md:grid-cols-2">
                {checked.columns.map((c, i) => (
                  <label key={`${c.heading}-${i}`} className="flex min-w-0 items-center justify-between gap-3 border-b border-border py-2">
                    <span className="min-w-0 truncate text-[16px] text-text" title={c.heading}>
                      {c.heading}
                    </span>
                    <select
                      value={roles[i]}
                      disabled={busy !== null}
                      aria-label={`${W.holds}: ${c.heading}`}
                      onChange={(e) => changeRole(i, e.target.value as Role)}
                      className="min-h-[40px] shrink-0 rounded-md border border-edge bg-bg px-3 text-[15px] text-text"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {W.roles[r]}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              {checked.columnError ? <p className="mt-3 text-[16px] font-medium text-error">{checked.columnError}</p> : null}
            </section>

            {!checked.columnError ? (
              <div className="flex flex-col gap-1 text-[16px] leading-[1.55]">
                <p className="text-text">{W.ready(checked.ready)}</p>
                {checked.priced > 0 ? <p className="text-text">{W.priced(checked.priced)}</p> : null}
                {checked.unnumbered > 0 ? <p className="text-text">{W.unnumbered(checked.unnumbered)}</p> : null}
                {checked.already > 0 ? <p className="text-muted">{W.already(checked.already)}</p> : null}
              </div>
            ) : null}

            {checked.others.length > 0 ? (
              <section aria-labelledby={`${id}-others`}>
                <h3 id={`${id}-others`} className="text-[18px] font-semibold text-text">
                  {W.othersTitle(checked.others.length + checked.moreOthers)}
                </h3>
                <p className="mt-1 text-[15px] text-muted">{W.othersHint}</p>
                <SheetRows rows={checked.others} more={checked.moreOthers} />
              </section>
            ) : null}

            {checked.wrongRows > 0 ? (
              <section aria-labelledby={`${id}-problems`}>
                <h3 id={`${id}-problems`} className="text-[18px] font-semibold text-error">
                  {W.problemsTitle(checked.wrongRows)}
                </h3>
                <p className="mt-1 text-[15px] text-muted">{W.problemsHint}</p>
                <SheetRows rows={checked.problems} more={checked.moreRows} />
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
    </details>
  );
}
