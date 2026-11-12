"use client";

/**
 * Present (the slides plan, section 9 of docs/documents-plan.md, pull
 * request 4; Harsh's answer to Q3 of 11 November 2026): the deck shown on the
 * whole screen for the classroom projector or the smart board, as
 * PowerPoint's and Google Slides' shows are. The slide editor asks the
 * browser for full screen when Present is pressed, and this draws the show in
 * a modal dialog over the page, so nothing behind it can be clicked or
 * reached with Tab, each slide as large as the screen allows, on black.
 *
 * The arrow keys, Page Down and Page Up (a clicker), Space, Enter, Backspace,
 * N, P, Home and End move it (lib/slides/show.ts); a click moves on; on a
 * smart board a swipe moves on or back. Hidden slides are skipped, and after
 * the last a black screen says the presentation has ended. Moving the mouse
 * shows a small bar in the corner, as Google Slides' does, with Previous, the
 * slide number, Next and Stop; it hides with the pointer after a few still
 * seconds. Esc stops, as does leaving full screen any other way. Speaker
 * notes are not shown (no presenter view in version 1). The editor goes on
 * holding the deck: what changes while it is shown (a colleague's newer
 * version, Rahat's change) shows at once, and the show stays on its slide.
 */

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { SchoolBrand, ThemeLook } from "@/lib/slides/look";
import { shownSlides } from "@/lib/slides/edit";
import type { Deck } from "@/lib/slides/model";
import { moveShow, showKey, showSlide, showWidth, slideAfterShow, swipeMove, type ShowAt, type ShowMove } from "@/lib/slides/show";
import { slideTitle } from "@/lib/slides/text";
import { SLIDES_WORDS as w } from "@/lib/slides/words";
import SlideView from "./SlideView";

/** How long the corner bar and the pointer stay after the mouse stops, as in Google Slides. */
const CONTROLS_MS = 3000;

type Props = {
  deck: Deck;
  start: ShowAt;
  look: ThemeLook;
  font: string;
  brand: SchoolBrand | null;
  /** The presentation's title, so a screen reader names the show. */
  label: string;
  /** The show has ended; the slide it ended on, for the editor to show. */
  onLeave: (slideId: string | null) => void;
};

export default function SlideShow({ deck, start, look, font, brand, label, onLeave }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState<ShowAt>(start);
  const atNow = useRef(at);
  atNow.current = at;
  const deckNow = useRef(deck);
  deckNow.current = deck;
  const [width, setWidth] = useState(() => (typeof window === "undefined" ? 960 : showWidth(window.innerWidth, window.innerHeight)));
  const [controls, setControls] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controlsFocused = useRef(false);
  const left = useRef(false);
  const leaving = useRef(onLeave);
  leaving.current = onLeave;

  /** Ends the show once, however it ends: full screen is let go, and the editor is told where it ended. */
  const leave = useCallback(() => {
    if (left.current) return;
    left.current = true;
    if (typeof document !== "undefined" && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    if (dialog.current?.open) dialog.current.close();
    leaving.current(slideAfterShow(deckNow.current, atNow.current));
  }, []);

  const move = useCallback(
    (m: ShowMove) => {
      const next = moveShow(deckNow.current, atNow.current, m);
      if (!next) {
        leave();
        return;
      }
      atNow.current = next;
      setAt(next);
    },
    [leave],
  );

  /** The corner bar and the pointer come back with the mouse, and go after a few still seconds unless the bar has the keyboard. */
  const wake = useCallback(() => {
    setControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (!controlsFocused.current) setControls(false);
    }, CONTROLS_MS);
  }, []);

  // Open as a modal dialog over the page, with the keyboard inside it.
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    d?.focus();
    wake();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [wake]);

  // Full screen was asked for as Present was pressed: once it has come, leaving it any way (Esc, F11, the browser's own button) ends the show.
  useEffect(() => {
    let full = Boolean(document.fullscreenElement);
    const changed = () => {
      if (!document.fullscreenElement) {
        if (full) leave();
        return;
      }
      full = true;
      // The page going full screen joins the browser's top layer after the show did, and would be drawn over it: the show joins again, last.
      const d = dialog.current;
      if (d?.open) {
        d.close();
        d.showModal();
        d.focus();
      }
    };
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, [leave]);

  // The slide as large as the screen allows, again when the screen changes (full screen coming or going, a window resized).
  useEffect(() => {
    const fit = () => setWidth(showWidth(window.innerWidth, window.innerHeight));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const keyDown = (e: KeyboardEvent<HTMLDialogElement>) => {
    // Nothing reaches the editor or the page behind while the show is on.
    e.stopPropagation();
    // Enter and Space on one of the corner bar's buttons press that button.
    if ((e.key === "Enter" || e.key === " ") && (e.target as HTMLElement).tagName === "BUTTON") return;
    // Tab stays in the show (the dialog keeps it there) and wakes the corner bar.
    if (e.key === "Tab") {
      wake();
      return;
    }
    const m = showKey(e);
    if (!m) return;
    e.preventDefault();
    move(m);
  };

  // A tap or a click moves on; a finger swiped across a smart board moves on or back, and is not also a tap.
  const pressAt = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const pointerDown = (e: PointerEvent<HTMLDivElement>) => {
    pressAt.current = e.pointerType === "mouse" ? null : { x: e.clientX, y: e.clientY };
    swiped.current = false;
  };
  const pointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const from = pressAt.current;
    pressAt.current = null;
    if (!from) return;
    const m = swipeMove(e.clientX - from.x, e.clientY - from.y);
    if (!m) return;
    swiped.current = true;
    move(m);
  };
  const click = () => {
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    move("next");
  };

  const now = showSlide(deck, at);
  // The slide after this one, drawn out of sight so its pictures are already loaded when it comes.
  const coming = now && now.i + 1 < now.of ? (shownSlides(deck)[now.i + 1] ?? null) : null;

  return (
    <dialog
      ref={dialog}
      aria-label={w.showLabel(label.replace(/[\s.]+$/, ""))}
      tabIndex={-1}
      onCancel={(e) => {
        e.preventDefault();
        leave();
      }}
      onKeyDown={keyDown}
      onPointerMove={wake}
      className="m-0 h-dvh max-h-none w-dvw max-w-none overflow-hidden border-0 bg-black p-0 text-white focus:outline-none backdrop:bg-black"
      style={{ cursor: controls ? "default" : "none" }}
    >
      <div
        className="flex h-full w-full items-center justify-center"
        onPointerDown={pointerDown}
        onPointerUp={pointerUp}
        onClick={click}
        style={{ touchAction: "none" }}
      >
        {now ? (
          <SlideView slide={now.slide} look={look} width={width} font={font} brand={brand} label={w.slideLabel(now.i + 1, slideTitle(now.slide), false)} />
        ) : (
          <p className="px-6 text-center text-[clamp(16px,2vw,28px)] text-white/80">{w.showEnded}</p>
        )}
        {coming ? (
          <div aria-hidden="true" className="pointer-events-none fixed left-0 top-0 opacity-0" style={{ transform: "translateX(-200vw)" }}>
            <SlideView slide={coming} look={look} width={width} font={font} brand={brand} />
          </div>
        ) : null}
      </div>

      <p aria-live="polite" className="sr-only">
        {now ? w.showSlide(now.i + 1, now.of, slideTitle(now.slide)) : w.showEnded}
      </p>

      <div
        role="toolbar"
        aria-label={w.showControls}
        onFocus={() => {
          controlsFocused.current = true;
          wake();
        }}
        onBlur={() => {
          controlsFocused.current = false;
          wake();
        }}
        className={`fixed bottom-4 left-4 flex items-center gap-1 rounded-lg bg-black/80 p-1 text-[15px] text-white shadow-lg ring-1 ring-white/30 transition-opacity duration-200 ${
          controls ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <ShowButton label={w.showPrevious} onClick={() => move("previous")} disabled={now?.i === 0}>
          <ChevronLeft aria-hidden="true" className="size-5" />
        </ShowButton>
        <span className="min-w-[4.5rem] px-1 text-center tabular-nums" aria-hidden="true">
          {now ? w.showCount(now.i + 1, now.of) : w.showEnd}
        </span>
        <ShowButton label={w.showNext} onClick={() => move("next")}>
          <ChevronRight aria-hidden="true" className="size-5" />
        </ShowButton>
        <ShowButton label={w.showStop} onClick={leave} words={w.showStopShort}>
          <X aria-hidden="true" className="size-5" />
        </ShowButton>
      </div>
    </dialog>
  );
}

function ShowButton({ label, onClick, disabled, words, children }: { label: string; onClick: () => void; disabled?: boolean; words?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        // A press on the bar is not a click on the slide.
        e.stopPropagation();
        onClick();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1 rounded-md px-2 text-white hover:bg-white/15 focus:outline-none focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
      {words ? <span>{words}</span> : null}
    </button>
  );
}
