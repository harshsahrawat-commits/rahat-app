"use client";

/**
 * Sharing a document by name (docs/documents-plan.md, decision 5; the PR 4
 * mock-up's sharing box): the owner types a colleague's name, picks them
 * from the school's current staff, chooses Can view or Can edit, and shares;
 * below, everyone who can open it, each with their access to change or
 * remove. The database checks again that the colleague is current staff of
 * this school (share_document); each answer refreshes the page.
 */

import { useEffect, useId, useRef, useState } from "react";
import { shareWorkspaceDocument, unshareWorkspaceDocument } from "@/app/actions/documents";
import Button from "@/components/ui/Button";
import type { Colleague, DocumentShare } from "@/lib/documents/reads";
import type { ShareAccess } from "@/lib/documents/rules";
import { DOCUMENTS_WORDS, WORKSPACE_WORDS as w } from "@/lib/documents/words";

/** How many names the list offers at once; typing more narrows it. */
const SHOWN_AT_ONCE = 8;

const FIELD =
  "min-h-[44px] rounded-md border border-edge bg-bg px-3 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

export default function ShareDialog({
  school,
  documentId,
  title,
  shares,
  candidates,
  open,
  onClose,
}: {
  school: string;
  documentId: string;
  title: string;
  shares: DocumentShare[];
  candidates: Colleague[];
  open: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ids = useId();
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<Colleague | null>(null);
  const [active, setActive] = useState(0);
  const [access, setAccess] = useState<ShareAccess>("view");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const sharedWith = new Set(shares.map((s) => s.userId));
  const words = typed.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches =
    chosen || words.length === 0
      ? []
      : candidates.filter((c) => !sharedWith.has(c.userId) && words.every((word) => c.name.toLowerCase().includes(word))).slice(0, SHOWN_AT_ONCE);
  const listId = `${ids}-colleagues`;

  function choose(c: Colleague) {
    setChosen(c);
    setTyped(c.name);
    setError(null);
  }

  async function run(key: string, work: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setBusy(key);
    setError(null);
    const done = await work();
    setBusy(null);
    if (!done.ok) setError(done.error);
    return done.ok;
  }

  async function share() {
    if (!chosen) {
      setError(DOCUMENTS_WORDS.person);
      return;
    }
    const ok = await run("add", () => shareWorkspaceDocument(school, { documentId, userId: chosen.userId, access }));
    if (ok) {
      setChosen(null);
      setTyped("");
      setAccess("view");
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${ids}-title`}
      onClose={onClose}
      className="m-auto w-[min(600px,calc(100vw-2rem))] rounded-md bg-bg p-6 text-text shadow-[0_12px_32px_rgba(42,21,24,0.14)] backdrop:bg-text/40"
    >
      <h2 id={`${ids}-title`} className="text-[22px] font-medium leading-[1.3] [overflow-wrap:anywhere]">
        {w.shareTitle(title)}
      </h2>

      <div className="mt-6 flex flex-col gap-2">
        <label htmlFor={`${ids}-name`} className="text-[15px] font-medium">
          {w.addColleague}
        </label>
        <div className="flex flex-wrap items-start gap-2">
          <div className="relative min-w-0 flex-[1_1_16rem]">
            <input
              id={`${ids}-name`}
              role="combobox"
              aria-expanded={matches.length > 0}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={matches.length > 0 ? `${listId}-${Math.min(active, matches.length - 1)}` : undefined}
              autoComplete="off"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setChosen(null);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (matches.length === 0) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(a + 1, matches.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  choose(matches[Math.min(active, matches.length - 1)]!);
                }
              }}
              className={`w-full ${FIELD}`}
            />
            {matches.length > 0 ? (
              <ul
                id={listId}
                role="listbox"
                aria-label={w.addColleague}
                className="absolute inset-x-0 top-[52px] z-10 flex flex-col rounded-md border border-border bg-bg p-1 shadow-[0_12px_32px_rgba(42,21,24,0.14)]"
              >
                {matches.map((c, i) => (
                  <li
                    key={c.userId}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    // Chosen on mouse-down, before the field loses the focus.
                    onMouseDown={(e) => {
                      e.preventDefault();
                      choose(c);
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={`flex min-h-[44px] cursor-pointer items-center rounded-md px-3 text-[18px] ${i === active ? "bg-primary-tint" : ""}`}
                  >
                    {c.name}
                  </li>
                ))}
              </ul>
            ) : typed.trim() && !chosen ? (
              <p className="mt-1 text-[15px] text-muted">{w.noColleague}</p>
            ) : null}
          </div>
          <div role="radiogroup" aria-label={w.accessLabel} className="flex overflow-hidden rounded-md border border-edge">
            {(["view", "edit"] as const).map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={access === a}
                onClick={() => setAccess(a)}
                className={`min-h-[42px] px-3.5 text-[15px] font-medium focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2 ${
                  access === a ? "bg-text text-bg" : "bg-bg text-text"
                }`}
              >
                {w.access[a]}
              </button>
            ))}
          </div>
          <Button type="button" busy={busy === "add"} onClick={share}>
            {w.share}
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-md bg-error px-3 py-2 text-[15px] text-on-error">
          {error}
        </p>
      ) : null}

      <div className="mt-8 flex flex-col gap-2">
        <h3 className="text-[15px] font-medium">{w.whoCanOpen}</h3>
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
          <li className="flex min-h-[56px] items-center justify-between gap-2 px-4 py-2">
            <span className="text-[18px] font-medium">{w.you}</span>
            <span className="text-[15px] text-muted">{w.ownerWord}</span>
          </li>
          {shares.map((s) => (
            <li key={s.userId} className="flex min-h-[56px] flex-wrap items-center justify-between gap-2 px-4 py-2">
              <span className="text-[18px] font-medium">{s.name}</span>
              <div className="flex items-center gap-2">
                <select
                  aria-label={`${w.accessLabel}: ${s.name}`}
                  value={s.access}
                  disabled={busy === s.userId}
                  onChange={(e) =>
                    void run(s.userId, () => shareWorkspaceDocument(school, { documentId, userId: s.userId, access: e.target.value as ShareAccess }))
                  }
                  className={`${FIELD} text-[15px]`}
                >
                  <option value="view">{w.access.view}</option>
                  <option value="edit">{w.access.edit}</option>
                </select>
                <button
                  type="button"
                  aria-label={`${w.remove} ${s.name}`}
                  disabled={busy === s.userId}
                  // delete-confirm-allow: takes away one person's access, given again from this box; the document stays.
                  onClick={() => void run(s.userId, () => unshareWorkspaceDocument(school, { documentId, userId: s.userId }))}
                  className="min-h-[44px] rounded-md px-3 text-[15px] font-medium text-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 disabled:opacity-70"
                >
                  {w.remove}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-[15px] leading-[1.5] text-muted">{w.shareNote}</p>
      </div>

      <div className="mt-6 flex justify-end">
        <Button type="button" variant="secondary" onClick={() => dialog.current?.close()}>
          {w.done}
        </Button>
      </div>
    </dialog>
  );
}
