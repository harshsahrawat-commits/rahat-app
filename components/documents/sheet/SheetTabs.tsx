"use client";

/**
 * The tabs under a Rahat sheet's grid, as in Excel and Google Sheets (the
 * sheet plan, pull request 2): one button per tab, the one shown marked;
 * Add a tab after the last; and, while the person edits, Rename (or a
 * double-click on the tab) and Delete, which asks first. A name is checked
 * as Excel checks it (lib/sheets/model.ts, tabNameProblem) before it is
 * kept, and renaming rewrites the formulas that name the tab
 * (lib/sheets/shift.ts).
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { MAX_TAB_NAME, MAX_TABS, type Tab } from "@/lib/sheets/model";
import { SHEET_WORDS as sw } from "@/lib/sheets/words";

const SMALL =
  "inline-flex min-h-[40px] items-center gap-1 rounded-md px-3 text-[15px] font-medium text-text hover:bg-text/[0.06] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 cursor-pointer disabled:cursor-default disabled:opacity-50";

export default function SheetTabs({
  tabs,
  activeId,
  canEdit,
  onSelect,
  onAdd,
  onRename,
  onDelete,
}: {
  tabs: Pick<Tab, "id" | "name">[];
  activeId: string;
  canEdit: boolean;
  onSelect: (tabId: string) => void;
  onAdd: () => void;
  /** Answers what is wrong with the name, or null once it is kept. */
  onRename: (tabId: string, name: string) => string | null;
  onDelete: (tabId: string) => void;
}) {
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuFor) return;
    const away = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setMenuFor(null);
    };
    document.addEventListener("pointerdown", away);
    menu.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [menuFor]);

  // Editing ended: no renaming or deleting is left half done.
  useEffect(() => {
    if (canEdit) return;
    setMenuFor(null);
    setRenaming(null);
    setAsking(null);
    setProblem(null);
  }, [canEdit]);

  function rename(e: FormEvent<HTMLFormElement>, tabId: string) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name") ?? "");
    const wrong = onRename(tabId, name);
    if (wrong) {
      setProblem(wrong);
      return;
    }
    setProblem(null);
    setRenaming(null);
  }

  const asked = asking ? tabs.find((t) => t.id === asking) : undefined;

  return (
    <div className="flex flex-col gap-2">
      <div role="tablist" aria-label={sw.tabsLabel} className="flex flex-wrap items-center gap-1">
        {tabs.map((t) =>
          renaming === t.id ? (
            <form key={t.id} className="flex items-center gap-1" onSubmit={(e) => rename(e, t.id)}>
              <label htmlFor={`tab-name-${t.id}`} className="sr-only">
                {sw.renameTabLabel}
              </label>
              <input
                id={`tab-name-${t.id}`}
                name="name"
                defaultValue={t.name}
                maxLength={MAX_TAB_NAME + 10}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setRenaming(null);
                    setProblem(null);
                  }
                }}
                className="min-h-[40px] w-48 rounded-md border border-edge bg-bg px-2 text-[15px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
              />
              <button type="submit" className={SMALL}>
                {sw.save}
              </button>
              <button
                type="button"
                className={SMALL}
                onClick={() => {
                  setRenaming(null);
                  setProblem(null);
                }}
              >
                {sw.cancel}
              </button>
            </form>
          ) : (
            <div key={t.id} className="relative flex items-center">
              <button
                type="button"
                role="tab"
                aria-selected={t.id === activeId}
                onClick={() => onSelect(t.id)}
                onDoubleClick={() => {
                  if (canEdit) setRenaming(t.id);
                }}
                className={`inline-flex min-h-[40px] max-w-[16rem] items-center truncate rounded-md px-4 text-[15px] font-medium focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 cursor-pointer ${
                  t.id === activeId ? "bg-text text-bg" : "border border-edge text-text hover:border-muted"
                }`}
              >
                {t.name}
              </button>
              {canEdit && t.id === activeId ? (
                <button
                  type="button"
                  aria-label={sw.tabMenu(t.name)}
                  aria-haspopup="menu"
                  aria-expanded={menuFor === t.id}
                  className={SMALL}
                  onClick={() => setMenuFor(menuFor === t.id ? null : t.id)}
                >
                  <MoreHorizontal aria-hidden="true" className="size-5" />
                </button>
              ) : null}
              {menuFor === t.id ? (
                <div
                  ref={menu}
                  role="menu"
                  aria-label={sw.tabMenu(t.name)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setMenuFor(null);
                    }
                  }}
                  className="absolute bottom-full left-0 z-30 mb-1 flex w-44 flex-col rounded-md border border-edge bg-sheet py-1 shadow-lg"
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="min-h-[40px] cursor-pointer px-4 text-left text-[15px] text-text hover:bg-text/[0.06] focus:outline-none focus-visible:bg-text/[0.06]"
                    onClick={() => {
                      setMenuFor(null);
                      setRenaming(t.id);
                    }}
                  >
                    {sw.renameTab}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="min-h-[40px] cursor-pointer px-4 text-left text-[15px] text-text hover:bg-text/[0.06] focus:outline-none focus-visible:bg-text/[0.06]"
                    onClick={() => {
                      setMenuFor(null);
                      if (tabs.length <= 1) setProblem(sw.problems.lastTab);
                      else setAsking(t.id);
                    }}
                  >
                    {sw.deleteTab}
                  </button>
                </div>
              ) : null}
            </div>
          ),
        )}
        {canEdit ? (
          <button
            type="button"
            className={SMALL}
            disabled={tabs.length >= MAX_TABS}
            title={tabs.length >= MAX_TABS ? sw.problems.tabsFull : undefined}
            onClick={onAdd}
          >
            <Plus aria-hidden="true" className="size-5" />
            {sw.addTab}
          </button>
        ) : null}
      </div>
      {asked ? (
        <div role="alertdialog" aria-label={sw.deleteTabSure(asked.name)} className="flex flex-wrap items-center gap-2 rounded-md bg-surface px-4 py-2 text-[15px] text-text">
          <p className="min-w-0 flex-1">{sw.deleteTabSure(asked.name)}</p>
          <button
            type="button"
            className="inline-flex min-h-[40px] items-center rounded-md bg-primary px-4 text-[15px] font-medium text-on-primary hover:bg-primary-hover focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 cursor-pointer"
            onClick={() => {
              onDelete(asked.id);
              setAsking(null);
            }}
          >
            {sw.deleteTabYes}
          </button>
          <button type="button" className={SMALL} onClick={() => setAsking(null)}>
            {sw.cancel}
          </button>
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="text-[15px] text-error">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
