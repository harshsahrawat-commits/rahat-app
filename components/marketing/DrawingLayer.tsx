"use client";

// Optional chalk and pointer effects stay outside React's render loop and clean up on navigation.
import { useEffect, useRef, type RefObject } from "react";
import { usePathname } from "next/navigation";

type Point = { x: number; y: number };
type Segment = { a: Point; b: Point; time: number; seed: number };

export default function DrawingLayer({ root, drawing, motion, pointer, theme }: {
  root: RefObject<HTMLDivElement | null>;
  drawing: boolean;
  motion: boolean;
  pointer: boolean;
  theme: "light" | "dark";
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const arrow = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  useEffect(() => {
    const site = root.current;
    const trail = canvas.current;
    const cursor = arrow.current;
    const context = trail?.getContext("2d");
    if (!site || !trail || !cursor || !context) return;
    const ctx = context;
    const abort = new AbortController();
    const options = { signal: abort.signal };
    const fine = matchMedia("(any-pointer:fine)");
    const reduced = matchMedia("(prefers-reduced-motion:reduce)");
    let segments: Segment[] = [];
    let frame = 0;
    let serial = 0;
    let last: Point | null = null;
    let pointerId: number | null = null;
    let colour = "";
    const grain = (seed: number) => { const v = Math.sin(seed * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
    function clear() {
      cancelAnimationFrame(frame); frame = 0; segments = []; last = null;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
    }
    function resize() {
      const scale = Math.min(devicePixelRatio || 1, 2);
      trail!.width = Math.round(innerWidth * scale);
      trail!.height = Math.round(innerHeight * scale);
      trail!.style.width = `${innerWidth}px`; trail!.style.height = `${innerHeight}px`;
      ctx.setTransform(scale, 0, 0, scale, 0, 0); clear();
    }
    function paint(now: number) {
      frame = 0;
      const still = !motion || reduced.matches;
      if (!still) segments = segments.filter(segment => now - segment.time < 2400);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      ctx.strokeStyle = colour; ctx.fillStyle = colour; ctx.lineCap = "round";
      for (const segment of segments) {
        const opacity = still ? 1 : Math.pow(Math.max(0, 1 - (now - segment.time) / 2400), 1.3);
        const ax = segment.a.x - scrollX, ay = segment.a.y - scrollY;
        const bx = segment.b.x - scrollX, by = segment.b.y - scrollY;
        for (const [width, alpha] of [[10, 0.18], [7, 0.72]]) {
          ctx.lineWidth = width; ctx.globalAlpha = opacity * alpha;
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        }
        for (let i = 0; i < 14; i++) {
          const along = grain(segment.seed + i);
          ctx.globalAlpha = opacity * (0.18 + grain(segment.seed + i + 60) * 0.4);
          const size = 1 + grain(segment.seed + i + 80) * 0.7;
          ctx.fillRect(ax + (bx - ax) * along + (grain(segment.seed + i + 20) - 0.5) * 12, ay + (by - ay) * along + (grain(segment.seed + i + 40) - 0.5) * 12, size, size);
        }
      }
      ctx.globalAlpha = 1;
      if (segments.length && !still) frame = requestAnimationFrame(paint);
    }
    function point(event: PointerEvent) {
      const next = { x: event.pageX, y: event.pageY };
      if (last) {
        const count = Math.min(60, Math.max(1, Math.ceil(Math.hypot(next.x - last.x, next.y - last.y) / 5)));
        let a = last;
        for (let i = 1; i <= count; i++) {
          const b = { x: last.x + (next.x - last.x) * i / count, y: last.y + (next.y - last.y) * i / count };
          segments.push({ a, b, time: performance.now(), seed: ++serial }); a = b;
        }
        if (segments.length > 1800) segments.splice(0, segments.length - 1800);
      }
      last = next;
      if (!frame) frame = requestAnimationFrame(paint);
    }
    function hide() { site!.classList.remove("arrow-active"); cursor!.classList.remove("pressed", "over-control"); }
    function end() {
      if (pointerId !== null && document.documentElement.hasPointerCapture(pointerId)) document.documentElement.releasePointerCapture(pointerId);
      pointerId = null; last = null; site!.classList.remove("drawing-active");
      cursor!.classList.remove("pressed");
      if (!motion || reduced.matches) clear();
    }
    document.addEventListener("pointermove", event => {
      if (pointer && fine.matches && event.pointerType === "mouse" && event.target instanceof Element && site.contains(event.target) && !site.querySelector("dialog[open]")) {
        cursor.style.transform = `translate3d(${event.clientX - 4}px,${event.clientY - 3}px,0)`;
        cursor.classList.toggle("over-control", !!event.target.closest("button,a,label,input,select,summary"));
        site.classList.add("arrow-active");
      } else hide();
      if (pointerId === event.pointerId) point(event);
    }, { ...options, passive: true });
    document.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse") cursor.classList.add("pressed");
      if (!drawing || event.button !== 0 || event.pointerType !== "mouse" || !(event.target instanceof Element) || !site.contains(event.target) || site.querySelector("dialog[open]") || event.target.closest("button,a,input,textarea,select,summary,label,dialog")) return;
      // Read at the stroke, after the parent has applied any theme change.
      colour = getComputedStyle(site).getPropertyValue(document.documentElement.dataset.rahatTheme === "dark" ? "--ink" : "--wine").trim();
      event.preventDefault(); pointerId = event.pointerId;
      document.documentElement.setPointerCapture(pointerId);
      site.classList.add("drawing-active"); point(event);
    }, options);
    document.addEventListener("pointerup", end, options);
    document.addEventListener("pointercancel", end, options);
    document.addEventListener("pointerout", event => { if (!event.relatedTarget) hide(); }, options);
    document.addEventListener("keydown", event => { if (event.key === "Tab") hide(); if (event.key === "Escape") { end(); clear(); } }, options);
    window.addEventListener("blur", () => { hide(); end(); }, options);
    window.addEventListener("resize", resize, options);
    resize();
    return () => { abort.abort(); hide(); end(); clear(); };
  }, [root, drawing, motion, pointer, theme, pathname]);

  return <><canvas ref={canvas} id="chalk-trail" aria-hidden="true"/><div ref={arrow} className="cursor-arrow" aria-hidden="true"><svg viewBox="0 0 32 40"><path d="M4 3L5 31L12 24L18 37L23 34L17 22L27 21Z"/></svg></div></>;
}
