"use client";

/**
 * The menu under the person's name, top right of the parent header (the
 * owner, 3 October 2026, #202 and #225): "My details", "Switch to staff side"
 * for someone who is both, and sign out, as a choice (issue #61). "My memory"
 * joins it when it is built. Without a name it is the plain "Sign out" choice
 * it began as.
 *
 * In the staff side menu (components/app/SideMenu.tsx) it is the menu's last
 * row, "Sign out", and its panel opens beside the menu; My details and the
 * switch are rows of the menu itself there.
 *
 * Pressing it opens a small panel with two answers. "Sign out on this device"
 * is the everyday one: a teacher on the shared staff-room computer must not
 * also be thrown off her own phone. "Sign out of all my other devices" is for a
 * lost phone: it ends every other session and keeps this one.
 *
 * A disclosure, not a menu: the panel follows its button in the page, so Tab
 * walks into it, and it needs no arrow-key handling. Escape closes it and puts
 * the focus back on the button; a press outside it closes it too. While the
 * other devices are being signed out, that button is marked aria-disabled and
 * ignores presses instead of being disabled, so the keyboard keeps its place.
 */

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { LogOut } from "lucide-react";
import { signOut, signOutOtherDevices } from "@/app/actions/auth";
import MenuRow from "./MenuRow";
import { rowClass } from "./side-menu";
import { SIGN_OUT_COPY as COPY } from "./sign-out-copy";

const BUTTON =
  "inline-flex w-full items-center justify-center font-medium rounded-md transition-colors duration-150 cursor-pointer min-h-[44px] px-4 py-2 text-[15px] text-center leading-snug aria-disabled:opacity-70 aria-disabled:cursor-not-allowed";

export type MenuLink = { href: string; label: string };

export default function SignOutButton({
  name,
  links = [],
  inMenu,
}: {
  /** The person's name: the menu's button. Without it the button says "Sign out". */
  name?: string;
  /** Above the sign-out choices: My details, and the switch for someone who is both. */
  links?: readonly MenuLink[];
  /** The Sign out row of the staff side menu, collapsed to its icon or not. */
  inMenu?: { collapsed: boolean };
} = {}) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<"done" | "failed" | null>(null);
  const [pending, startTransition] = useTransition();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const hintId = `${panelId}-hint`;

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    }
    function onPointer(e: PointerEvent) {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  function signOutOthers() {
    if (pending) return;
    setResult(null);
    startTransition(async () => {
      // A dropped connection throws rather than answering; it must read as
      // "couldn't", never as "done", and never take the page down with it.
      try {
        const outcome = await signOutOtherDevices();
        setResult(outcome?.ok ? "done" : "failed");
      } catch {
        setResult("failed");
      }
    });
  }

  const triggerClass = inMenu
    ? rowClass(false, inMenu.collapsed)
    : name
      ? "inline-flex items-center gap-1.5 min-h-[44px] max-w-[16rem] whitespace-nowrap text-text hover:text-primary font-medium text-[18px] cursor-pointer"
      : "inline-flex items-center min-h-[44px] whitespace-nowrap text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted transition-colors text-[15px] cursor-pointer";
  // In the side menu the panel opens beside the menu, level with the row's
  // foot, so it covers the page rather than the menu, 16px clear of the
  // menu's edge (the row stops 14px short of it, then its 1px line); in a
  // header it drops below the name.
  const panelPlace = inMenu ? "left-full bottom-0 ml-[31px]" : "right-0 top-full mt-2";

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          // A fresh look each time: an old "Done." would read as new.
          if (!open) setResult(null);
          setOpen(!open);
        }}
        aria-label={name && !inMenu ? COPY.menuAria(name) : undefined}
        data-menu-row={inMenu ? "" : undefined}
        className={triggerClass}
      >
        {inMenu ? (
          <MenuRow icon={LogOut} move="slide" label={COPY.open} collapsed={inMenu.collapsed} />
        ) : name ? (
          <>
            <span className="truncate">{name}</span>
            <span aria-hidden="true" className="text-[15px] text-muted">
              ▾
            </span>
          </>
        ) : (
          COPY.open
        )}
      </button>

      <div
        id={panelId}
        hidden={!open}
        className={`absolute ${panelPlace} z-50 w-[min(22rem,calc(100vw-2rem))] rounded-md border border-edge bg-bg p-4 shadow-[0_12px_32px_rgba(42,21,24,0.14)]`}
      >
        {links.length > 0 ? (
          <ul className="mb-4 flex flex-col gap-1 border-b border-border pb-3">
            {links.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  prefetch={false}
                  onClick={() => setOpen(false)}
                  className="flex min-h-[44px] items-center rounded-md px-2 text-[15px] text-text hover:bg-surface"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <form action={signOut}>
          <button type="submit" className={`${BUTTON} bg-primary text-on-primary hover:bg-primary-hover`}>
            {COPY.here}
          </button>
        </form>

        <div className="mt-4 border-t border-border pt-4">
          <button
            type="button"
            aria-disabled={pending || undefined}
            aria-describedby={hintId}
            onClick={signOutOthers}
            className={`${BUTTON} bg-bg text-text border border-edge hover:border-muted`}
          >
            {pending ? COPY.othersBusy : COPY.others}
          </button>
          <p id={hintId} className="mt-2 text-muted text-[15px] leading-[1.5]">
            {COPY.othersHint}
          </p>
          {/* Always in the page, so a screen reader hears the answer arrive. */}
          <div role="status">
            {result === "done" ? (
              <p className="mt-3 text-text text-[15px] leading-[1.5] font-medium">{COPY.othersDone}</p>
            ) : null}
            {result === "failed" ? (
              <p className="mt-3 text-primary-hover text-[15px] leading-[1.5] font-medium">{COPY.othersFailed}</p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
