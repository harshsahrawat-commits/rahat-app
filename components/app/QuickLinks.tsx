"use client";

/**
 * Quick links in the staff side menu (habits, capability 4, slot 2; the rules
 * are lib/habits/quick-links.ts's; the owner's Q2 a, 31 October 2026): under
 * the school's own places, with a small "Quick links" heading, so Home,
 * Students and the rest never move.
 *
 * Up to four pages of the person's own. "Pin", beside the heading,
 * pins the page on screen (or unpins it, when it is pinned); a pin shows with
 * a pin. Rahat's suggestion, in a place the pins leave empty, shows with a
 * bulb, the tag "Suggested", one line saying why ("You open it most
 * afternoons") and two words: "Keep" pins the page, "Remove" takes it away
 * and keeps it from being suggested again for four weeks (the mock-up the
 * owner chose). Collapsed, the menu shows the links' icons alone, with their
 * names beside them, as the places do; the buttons wait for the menu to open.
 *
 * Each change goes to app/api/habits/links and the layout is read again, so
 * the menu shows what the database holds. A change that fails says so under
 * the heading and puts back what it took away.
 */

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Lightbulb, Pin, PinOff } from "lucide-react";
import { pinKey, pinnableFor, QUICK_LINKS_COPY, type QuickLink, type QuickLinkReach } from "@/lib/habits/quick-links";
import { visitFor } from "@/lib/habits/screens";
import { useMenuCollapsed } from "./MenuFrame";
import MenuRow from "./MenuRow";
import { rowClass } from "./side-menu";

const SMALL_BUTTON =
  "inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-[15px] font-medium transition-colors duration-150 hover:bg-text/[0.06] active:bg-text/[0.12] disabled:cursor-default disabled:opacity-60 cursor-pointer";

export default function QuickLinks({ schoolId, links, reach }: { schoolId: string; links: QuickLink[]; reach: QuickLinkReach }) {
  const collapsed = useMenuCollapsed();
  const pathname = usePathname() ?? "";
  const params = useParams() ?? {};
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());

  const here = visitFor(pathname, params as Record<string, string | string[] | undefined>);
  const herePin = here ? links.find((l) => !l.suggested && pinKey(l) === pinKey(here)) : undefined;
  const pinnable = here !== null && pinnableFor(here.screen, here.subjectId, reach);
  const shown = links.filter((l) => !hidden.has(l.id));

  async function send(body: Record<string, unknown>, hide?: string) {
    setBusy(true);
    setMessage(null);
    if (hide) setHidden((prev) => new Set(prev).add(hide));
    const putBack = () => {
      if (hide)
        setHidden((prev) => {
          const next = new Set(prev);
          next.delete(hide);
          return next;
        });
    };
    try {
      const res = await fetch("/api/habits/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setMessage(res.status === 409 ? QUICK_LINKS_COPY.full : QUICK_LINKS_COPY.failed);
        putBack();
        return;
      }
      router.refresh();
    } catch {
      setMessage(QUICK_LINKS_COPY.failed);
      putBack();
    } finally {
      setBusy(false);
    }
  }

  function pinHere() {
    if (!here) return;
    void send({ action: "pin", schoolId, screen: here.screen, subjectKind: here.subjectKind, subjectId: here.subjectId });
  }

  if (collapsed) {
    if (shown.length === 0) return null;
    return (
      <ul className="mt-3 flex flex-col gap-1 border-t border-border pt-3" aria-label={QUICK_LINKS_COPY.heading}>
        {shown.map((l) => (
          <li key={l.id}>
            <Link href={l.href} data-menu-row="" className={rowClass(false, true)}>
              <MenuRow icon={l.suggested ? Lightbulb : Pin} move={l.suggested ? "nod" : "tip"} label={l.title} collapsed />
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  if (shown.length === 0 && !pinnable) return null;
  return (
    // Under the places and above the foot, at its full height: on a short
    // screen it scrolls with the places (MenuFrame), so Keep and Remove are
    // never cut off inside a box of their own.
    <section aria-labelledby="quick-links" className="mt-3 border-t border-border pt-1">
      <div className="flex min-h-[44px] items-center justify-between gap-2 pl-3">
        <h2 id="quick-links" className="whitespace-nowrap text-[15px] font-medium leading-[1.5] text-muted">
          {QUICK_LINKS_COPY.heading}
        </h2>
        {herePin ? (
          // "Unpin" alone, so it stays on the heading's line in the menu's
          // width; the full words are what a screen reader hears.
          <button
            type="button"
            disabled={busy}
            aria-label={QUICK_LINKS_COPY.unpinLabel}
            onClick={() => void send({ action: "unpin", id: herePin.id }, herePin.id)}
            className={`${SMALL_BUTTON} shrink-0 whitespace-nowrap text-muted hover:text-text`}
          >
            <PinOff size={16} strokeWidth={2} aria-hidden="true" />
            {QUICK_LINKS_COPY.unpin}
          </button>
        ) : pinnable ? (
          <button type="button" disabled={busy} onClick={pinHere} className={`${SMALL_BUTTON} shrink-0 whitespace-nowrap text-primary`}>
            <Pin size={16} strokeWidth={2} aria-hidden="true" />
            {QUICK_LINKS_COPY.pin}
          </button>
        ) : null}
      </div>
      {message ? (
        <p role="status" className="px-3 pb-2 text-[15px] leading-[1.45] text-text">
          {message}
        </p>
      ) : null}
      {shown.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {shown.map((l) => (
            <li key={l.id}>
              <Link href={l.href} data-menu-row="" className={rowClass(false, false)}>
                <MenuRow icon={l.suggested ? Lightbulb : Pin} move={l.suggested ? "nod" : "tip"} label={l.title} collapsed={false} />
              </Link>
              {l.suggested ? (
                // Under the link's words: the tag, why, and Keep or Remove.
                <div className="pl-[46px] pr-2">
                  <p className="text-[14px] leading-[1.45] text-muted">
                    <span className="mr-1.5 inline-block rounded bg-primary-tint px-1.5 text-[13px] font-medium leading-[1.6] text-text">
                      {QUICK_LINKS_COPY.suggested}
                    </span>
                    {l.because}
                  </p>
                  <div className="-ml-2 flex gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={QUICK_LINKS_COPY.keepLabel(l.title)}
                      onClick={() =>
                        void send({ action: "pin", schoolId, screen: l.screen, subjectKind: l.subjectKind, subjectId: l.subjectId })
                      }
                      className={`${SMALL_BUTTON} text-primary`}
                    >
                      {QUICK_LINKS_COPY.keep}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={QUICK_LINKS_COPY.removeLabel(l.title)}
                      // delete-confirm-allow: turns down a suggested link; nothing of the person's is deleted.
                      onClick={() => void send({ action: "remove", id: l.id }, l.id)}
                      className={`${SMALL_BUTTON} text-muted hover:text-text`}
                    >
                      {QUICK_LINKS_COPY.remove}
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
