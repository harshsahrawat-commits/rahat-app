"use client";

/**
 * "Upload the month's sheet" on a month of Salaries (docs/pay.md; group 2's
 * salary flow, pull request 4; the owner's 2a of 15 November 2026): the
 * template to download, the sheet to choose, an optional day paid, "Check
 * the sheet", what Rahat read (each column, which the accounts office can
 * change, the rows to fix, the rows that do not add up, who on the staff is
 * not on it), and one Save once no row is left to fix.
 *
 * The file stays in the browser between the check and the save, and the
 * save reads it again on the server (app/actions/pay-sheet.ts), so what is
 * saved is what was checked, as the school stands at that moment. Its bytes
 * are copied each time: Chrome will not send a chosen file that changed on
 * disk after it was chosen, so then the file is chosen again. Each check
 * that reads cleanly gets a new key, so pressing Save again after an answer
 * that never came saves once (record_pay_sheet()).
 */

import { useId, useRef, useState } from "react";
import { checkPaySheet, paySheetTemplate, savePaySheet, type SheetCheck } from "@/app/actions/pay-sheet";
import Button from "@/components/ui/Button";
import { SALARIES_WORDS as S } from "@/lib/pay/salaries-words";
import { ROLES, SHEET_MAX_BYTES, type Role } from "@/lib/pay/sheet";
import { SHEET_WORDS as words } from "@/lib/pay/sheet-words";

type Checked = Extract<SheetCheck, { ok: true }>;

const FIELD =
  "min-h-[44px] rounded-md border border-edge bg-bg px-4 py-2 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

export default function UploadSheet({ slug, month, days }: { slug: string; month: string; days: { min: string; max: string } }) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [paidOn, setPaidOn] = useState("");
  const [checked, setChecked] = useState<Checked | null>(null);
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [busy, setBusy] = useState<"template" | "check" | "save" | null>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const key = useRef<string | null>(null);

  /** The form for an action: a copy of the chosen file's bytes, the day and the columns; null when the file changed on disk. */
  async function form(withRoles: Role[] | null): Promise<FormData | null> {
    const data = new FormData();
    if (!file) return data;
    try {
      data.set("file", new File([await file.arrayBuffer()], file.name, { type: file.type }));
    } catch {
      return null;
    }
    if (paidOn) data.set("paidOn", paidOn);
    if (withRoles) data.set("roles", JSON.stringify(withRoles));
    return data;
  }

  function forget() {
    setChecked(null);
    setRoles(null);
    setFile(null);
    key.current = null;
    if (fileRef.current) fileRef.current.value = "";
  }

  async function download() {
    if (busy) return;
    setBusy("template");
    setSaid(null);
    try {
      const result = await paySheetTemplate(slug, month);
      if (!result.ok) {
        setSaid({ ok: false, text: result.error });
        return;
      }
      const bytes = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = result.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // The browser has taken the file by now; the address is let go a little later for slow ones.
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setSaid({ ok: false, text: S.couldntSave });
    } finally {
      setBusy(null);
    }
  }

  async function check(withRoles: Role[] | null) {
    if (busy) return;
    setSaid(null);
    setChecked(null);
    key.current = null;
    if (!file) {
      setSaid({ ok: false, text: words.errors.noFile });
      return;
    }
    // Refused here too: a server action's body stops at 3 MB, past which no words would come back.
    if (file.size > SHEET_MAX_BYTES) {
      setSaid({ ok: false, text: words.errors.tooBig });
      return;
    }
    setBusy("check");
    try {
      const data = await form(withRoles);
      if (!data) {
        forget();
        setSaid({ ok: false, text: words.errors.changed });
        return;
      }
      const result = await checkPaySheet(slug, month, data);
      if (!result.ok) {
        setSaid({ ok: false, text: result.error });
        return;
      }
      setChecked(result);
      setRoles(result.columns.map((c) => c.role));
      if (!result.columnError && result.problems.length === 0) key.current = crypto.randomUUID();
    } catch {
      setSaid({ ok: false, text: S.couldntSave });
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (busy || !key.current) return;
    setBusy("save");
    setSaid(null);
    try {
      const data = await form(roles);
      if (!data) {
        forget();
        setSaid({ ok: false, text: words.errors.changed });
        return;
      }
      const result = await savePaySheet(slug, month, key.current, data);
      if (result.ok) {
        forget();
        setSaid({ ok: true, text: [words.saved(result.changed, result.already), result.emailNote].filter(Boolean).join(" ") });
      } else {
        setSaid({ ok: false, text: result.error });
      }
    } catch {
      setSaid({ ok: false, text: S.couldntSave });
    } finally {
      setBusy(null);
    }
  }

  function changeRole(i: number, role: Role) {
    if (!roles) return;
    const next = roles.map((r, j) => (j === i ? role : r));
    setRoles(next);
    void check(next);
  }

  const canSave = !!checked && !checked.columnError && checked.problems.length === 0 && checked.ready > 0 && !!key.current;

  return (
    <details className="group mt-8 rounded-xl border border-border bg-surface">
      <summary className="flex min-h-[56px] cursor-pointer items-center px-5 text-[18px] font-semibold text-text marker:text-muted">
        {words.title}
      </summary>
      <div className="border-t border-border px-5 pb-6 pt-4">
        <p className="max-w-[70ch] text-[16px] leading-[1.55] text-muted">{words.intro}</p>
        <p className="mt-3 text-[15px] leading-[1.55] text-muted">
          <button
            type="button"
            onClick={() => void download()}
            aria-disabled={busy !== null || undefined}
            className="font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline"
          >
            {busy === "template" ? words.templating : words.template}
          </button>{" "}
          {words.templateHint}
        </p>

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            // The columns as last chosen; none once another file is chosen.
            void check(roles);
          }}
          className="mt-5 flex flex-wrap items-end gap-4"
        >
          <label htmlFor={`${id}-file`} className="flex flex-col gap-1">
            <span className="text-[15px] font-medium text-text">{words.file}</span>
            <input
              ref={fileRef}
              id={`${id}-file`}
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              disabled={busy !== null}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setChecked(null);
                setRoles(null);
                setSaid(null);
                key.current = null;
              }}
              className="block w-full max-w-[28rem] text-[15px] text-text file:mr-3 file:rounded-md file:border file:border-edge file:bg-bg file:px-3 file:py-1.5 file:text-[15px] file:text-text"
            />
          </label>
          <label htmlFor={`${id}-day`} className="flex flex-col gap-1">
            <span className="text-[15px] font-medium text-text">{words.paidOn}</span>
            <input
              id={`${id}-day`}
              type="date"
              value={paidOn}
              min={days.min}
              max={days.max}
              aria-describedby={`${id}-day-hint`}
              onChange={(e) => {
                setPaidOn(e.target.value);
                setChecked(null);
                key.current = null;
              }}
              className={FIELD}
            />
          </label>
          <Button type="submit" variant="secondary" busy={busy !== null}>
            {busy === "check" ? words.checking : words.check}
          </Button>
          {canSave ? (
            <Button type="button" busy={busy !== null} onClick={() => void save()}>
              {busy === "save" ? words.saving : words.save}
            </Button>
          ) : null}
          <p id={`${id}-day-hint`} className="w-full max-w-[70ch] text-[15px] text-muted">
            {words.paidOnHint}
          </p>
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
                {words.columnsTitle}
              </h3>
              <p className="mt-1 text-[15px] text-muted">{words.columnsHint}</p>
              <div className="mt-3 grid gap-x-6 gap-y-2 md:grid-cols-2 2xl:grid-cols-3">
                {checked.columns.map((c, i) => (
                  <label key={`${c.heading}-${i}`} className="flex min-w-0 items-center justify-between gap-3 border-b border-border py-2">
                    <span className="min-w-0 truncate text-[16px] text-text" title={c.heading}>
                      {c.heading}
                    </span>
                    <select
                      value={roles[i]}
                      disabled={busy !== null}
                      aria-label={`${words.holds}: ${c.heading}`}
                      onChange={(e) => changeRole(i, e.target.value as Role)}
                      className="min-h-[40px] shrink-0 rounded-md border border-edge bg-bg px-3 text-[15px] text-text"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {words.roles[r]}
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
                <p className="text-text">{words.ready(checked.ready)}</p>
                {checked.already > 0 ? <p className="text-muted">{words.already(checked.already)}</p> : null}
                {checked.leftOut > 0 ? <p className="text-muted">{words.leftOut(checked.leftOut)}</p> : null}
              </div>
            ) : null}

            {checked.problems.length > 0 ? (
              <section aria-labelledby={`${id}-problems`}>
                <h3 id={`${id}-problems`} className="text-[18px] font-semibold text-error">
                  {words.problemsTitle(new Set(checked.problems.map((p) => p.row)).size)}
                </h3>
                <p className="mt-1 text-[15px] text-muted">{words.problemsHint}</p>
                <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-bg">
                  {checked.problems.map((p, i) => (
                    <li key={`${p.row}-${i}`} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 px-4 py-2 text-[15px]">
                      <span className="font-medium text-text">{words.row(p.row)}</span>
                      <span className="text-text">{p.words}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {checked.notes.length > 0 ? (
              <section aria-labelledby={`${id}-notes`}>
                <h3 id={`${id}-notes`} className="text-[18px] font-semibold text-text">
                  {words.notesTitle}
                </h3>
                <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-bg">
                  {checked.notes.map((n, i) => (
                    <li key={`${n.row}-${i}`} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 px-4 py-2 text-[15px]">
                      <span className="font-medium text-text">{words.row(n.row)}</span>
                      <span className="text-text">{n.words}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {checked.missing.names.length > 0 ? (
              <section aria-labelledby={`${id}-missing`}>
                <h3 id={`${id}-missing`} className="text-[18px] font-semibold text-text">
                  {words.missingTitle(checked.missing.names.length + checked.missing.more)}
                </h3>
                <p className="mt-1 text-[15px] text-muted">
                  {checked.missing.names.join(", ")}
                  {checked.missing.more > 0 ? `, ${words.missingMore(checked.missing.more)}` : ""}
                </p>
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
    </details>
  );
}
