"use client";

/**
 * Drag and drop for the list of Classes (issue #129): each row has a handle
 * that a mouse, a pen or a finger drags to a new place. Pointer events only.
 * The rows' Move up and Move down buttons do the same job for a keyboard or a
 * screen reader, which is why the handle is hidden from both.
 *
 * While a row is dragged it follows the pointer, and the rows between its old
 * and new place slide aside by its height. Near the top or bottom of the
 * window the page scrolls by itself, so a long list can be put in order on a
 * phone. Escape, or the browser taking the pointer away (a phone call, a
 * gesture), puts the row back where it was.
 *
 * Nothing is saved here: a drop only reports where the row went.
 */

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { dropIndex } from "./helpers";

/** How far from the window's top or bottom edge the page starts to scroll, in px. */
const EDGE = 80;
/** The fastest the page scrolls by itself, in px per frame. */
const MAX_SPEED = 16;

type Drag = { from: number; to: number; dy: number; height: number };

type Live = {
  from: number;
  to: number;
  pointerId: number;
  handle: HTMLElement;
  /** Where the pointer and the row's middle were, in page coordinates, when the drag began. */
  startY: number;
  startMiddle: number;
  /** Every row's middle in page coordinates, in the list's order, when the drag began. */
  middles: number[];
  height: number;
  clientY: number;
};

export function useDragToOrder({
  ids,
  disabled,
  onDrop,
}: {
  /** The rows, in the order shown. */
  ids: readonly string[];
  /** While true (a save is running) nothing can be picked up. */
  disabled: boolean;
  onDrop: (from: number, to: number) => void;
}) {
  const rows = useRef(new Map<string, HTMLElement>());
  const live = useRef<Live | null>(null);
  const frame = useRef<number | null>(null);
  const dropRef = useRef(onDrop);
  const [drag, setDrag] = useState<Drag | null>(null);

  useEffect(() => {
    dropRef.current = onDrop;
  }, [onDrop]);

  function follow() {
    const d = live.current;
    if (!d) return;
    const dy = d.clientY + window.scrollY - d.startY;
    d.to = dropIndex(d.middles, d.from, d.startMiddle + dy);
    const to = d.to;
    // Nothing moved: keep the same state, so the list does not redraw.
    setDrag((prev) => (prev && prev.dy === dy && prev.to === to ? prev : { from: d.from, to, dy, height: d.height }));
  }

  function stopScrolling() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }

  // Scrolls while the pointer rests near an edge, faster the nearer it is.
  function scrollStep() {
    const d = live.current;
    const bottom = window.innerHeight - EDGE;
    const speed = !d
      ? 0
      : d.clientY < EDGE
        ? -MAX_SPEED * Math.min(1, (EDGE - d.clientY) / EDGE)
        : d.clientY > bottom
          ? MAX_SPEED * Math.min(1, (d.clientY - bottom) / EDGE)
          : 0;
    if (speed === 0) {
      frame.current = null;
      return;
    }
    const before = window.scrollY;
    window.scrollBy(0, speed);
    // At the top or bottom of the page there is nowhere left to scroll: stop
    // until the pointer moves again.
    if (window.scrollY === before) {
      frame.current = null;
      return;
    }
    follow();
    frame.current = requestAnimationFrame(scrollStep);
  }

  function end(commit: boolean) {
    const d = live.current;
    if (!d) return;
    live.current = null;
    stopScrolling();
    setDrag(null);
    if (d.handle.hasPointerCapture(d.pointerId)) d.handle.releasePointerCapture(d.pointerId);
    if (commit && d.to !== d.from) dropRef.current(d.from, d.to);
  }

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") end(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // end() reads only refs, so the listener needs no other dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging]);

  useEffect(() => () => stopScrolling(), []);

  function handleProps(index: number) {
    return {
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        if (disabled || live.current) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        const measured = ids.map((id) => rows.current.get(id)?.getBoundingClientRect());
        const own = measured[index];
        if (!own || measured.some((r) => !r)) return;
        // No text selection, no page scroll: the pointer is the row's now.
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const scrollY = window.scrollY;
        live.current = {
          from: index,
          to: index,
          pointerId: e.pointerId,
          handle: e.currentTarget,
          startY: e.clientY + scrollY,
          startMiddle: own.top + scrollY + own.height / 2,
          middles: measured.map((r) => r!.top + scrollY + r!.height / 2),
          height: own.height,
          clientY: e.clientY,
        };
        setDrag({ from: index, to: index, dy: 0, height: own.height });
      },
      onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
        const d = live.current;
        if (!d || e.pointerId !== d.pointerId) return;
        d.clientY = e.clientY;
        follow();
        if (frame.current === null) frame.current = requestAnimationFrame(scrollStep);
      },
      onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
        if (live.current?.pointerId === e.pointerId) end(true);
      },
      onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => {
        if (live.current?.pointerId === e.pointerId) end(false);
      },
      // Pointer capture lost without a pointerup (the tab was hidden, say):
      // after a drop, end() has already run and this does nothing.
      onLostPointerCapture: () => end(false),
    };
  }

  /** The row element for `id`, measured when a drag begins. */
  function rowRef(id: string) {
    return (el: HTMLElement | null) => {
      if (el) rows.current.set(id, el);
      else rows.current.delete(id);
    };
  }

  /** Where the row at `index` is drawn while a drag is running: following the pointer, or moved aside. */
  function rowStyle(index: number): CSSProperties | undefined {
    if (!drag) return undefined;
    if (index === drag.from) return { transform: `translateY(${drag.dy}px)` };
    const { from, to, height } = drag;
    if (from < to && index > from && index <= to) return { transform: `translateY(${-height}px)` };
    if (to < from && index >= to && index < from) return { transform: `translateY(${height}px)` };
    return undefined;
  }

  return { drag, handleProps, rowRef, rowStyle };
}
