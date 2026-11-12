"use client";

/**
 * The document page's Download menu (the documents' core, pull request 5):
 * the newest saved version as a PDF, a Word file or plain text, or for a
 * sheet as an Excel file or a CSV file of the tab in view (the sheet plan,
 * pull request 5), for a presentation as a PowerPoint file (the slides plan,
 * pull request 5), made by app/api/documents/[documentId]/download. Whoever
 * is editing has their last words saved first, so the file holds what is on
 * their screen. A refusal is shown on the page as the route words it.
 */

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import Button from "@/components/ui/Button";
import { DOCUMENT_DOWNLOADS, DOWNLOAD_KINDS, nameFromHeader, type DownloadKind } from "@/lib/documents/print/downloads";
import { DOWNLOAD_WORDS as words } from "@/lib/documents/words";

export default function DownloadMenu({
  schoolId,
  documentId,
  kinds = DOCUMENT_DOWNLOADS,
  tabInView,
  saveFirst,
  onProblem,
}: {
  schoolId: string;
  documentId: string;
  /** What the file downloads as: a document's three kinds, unless a sheet's or a presentation's are given. */
  kinds?: readonly DownloadKind[];
  /** A sheet's tab in view, whose cells a CSV holds. */
  tabInView?: () => string | undefined;
  /** Saves what the person has typed, when they are editing. */
  saveFirst: () => Promise<unknown>;
  onProblem: (message: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<DownloadKind | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  // A press anywhere else closes the menu.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    items.current[0]?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  function close() {
    setOpen(false);
    box.current?.querySelector<HTMLButtonElement>("button[aria-haspopup]")?.focus();
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const at = items.current.findIndex((b) => b === document.activeElement);
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (at + (e.key === "ArrowDown" ? 1 : kinds.length - 1)) % kinds.length;
      items.current[next]?.focus();
    }
  }

  async function download(kind: DownloadKind) {
    setOpen(false);
    setBusy(kind);
    onProblem(null);
    try {
      await saveFirst();
      const tab = kind === "csv" ? tabInView?.() : undefined;
      const res = await fetch(`/api/documents/${documentId}/download?school=${encodeURIComponent(schoolId)}&as=${kind}${tab ? `&tab=${encodeURIComponent(tab)}` : ""}`, {
        credentials: "same-origin",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
        onProblem(typeof body?.error === "string" ? body.error : words.failed);
        return;
      }
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = nameFromHeader(res.headers.get("Content-Disposition")) ?? `Document.${DOWNLOAD_KINDS[kind].extension}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // The browser has taken the file by now; the address is let go a little later for slow ones.
      window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
    } catch {
      onProblem(words.failed);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div ref={box} className="relative" onKeyDown={open ? onKey : undefined}>
      <Button
        type="button"
        variant="secondary"
        busy={busy !== null}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {busy ? words.preparing : words.menu}
        {busy ? null : <ChevronDown aria-hidden="true" className="ml-2 size-4" />}
      </Button>
      {open ? (
        <div role="menu" aria-label={words.menu} className="absolute right-0 top-full z-20 mt-1 flex w-64 flex-col rounded-md border border-edge bg-sheet py-1 shadow-lg">
          <p className="px-4 pb-1 pt-2 text-[13px] text-muted">{words.newest}</p>
          {kinds.map((kind, i) => (
            <button
              key={kind}
              ref={(el) => {
                items.current[i] = el;
              }}
              type="button"
              role="menuitem"
              className="flex min-h-[44px] cursor-pointer flex-col items-start px-4 py-2 text-left hover:bg-text/[0.06] focus:outline-none focus-visible:bg-text/[0.06]"
              onClick={() => void download(kind)}
            >
              <span className="text-[15px] font-medium text-text">{words.kinds[kind].label}</span>
              <span className="text-[13px] text-muted">{words.kinds[kind].note}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
