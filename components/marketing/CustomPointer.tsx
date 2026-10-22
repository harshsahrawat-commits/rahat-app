"use client";

// The website's own mouse arrow, drawn in Rahat's ink. It follows a mouse only (touch screens keep
// their own behaviour), steps aside for open dialogs and the keyboard, and stays outside React's render loop.
import { useEffect, useRef, type RefObject } from "react";

export default function CustomPointer({ root }: { root: RefObject<HTMLDivElement | null> }) {
  const arrow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const site = root.current;
    const cursor = arrow.current;
    if (!site || !cursor) return;
    const abort = new AbortController();
    const options = { signal: abort.signal };
    const fine = matchMedia("(any-pointer:fine)");
    function hide() { site!.classList.remove("arrow-active"); cursor!.classList.remove("pressed", "over-control"); }
    function release() { cursor!.classList.remove("pressed"); }
    document.addEventListener("pointermove", event => {
      if (fine.matches && event.pointerType === "mouse" && event.target instanceof Element && site.contains(event.target) && !site.querySelector("dialog[open]")) {
        // The arrow's tip sits about 3 px right of and 2 px below the corner of its 22 × 28 px box (marketing.css).
        cursor.style.transform = `translate3d(${event.clientX - 3}px,${event.clientY - 2}px,0)`;
        cursor.classList.toggle("over-control", !!event.target.closest("button,a,label,input,select,summary"));
        site.classList.add("arrow-active");
      } else hide();
    }, { ...options, passive: true });
    document.addEventListener("pointerdown", event => { if (event.pointerType === "mouse") cursor.classList.add("pressed"); }, options);
    document.addEventListener("pointerup", release, options);
    document.addEventListener("pointercancel", release, options);
    document.addEventListener("pointerout", event => { if (!event.relatedTarget) hide(); }, options);
    document.addEventListener("keydown", event => { if (event.key === "Tab") hide(); }, options);
    window.addEventListener("blur", hide, options);
    return () => { abort.abort(); hide(); };
  }, [root]);

  return <div ref={arrow} className="cursor-arrow" aria-hidden="true"><svg viewBox="0 0 32 40"><path d="M4 3L5 31L12 24L18 37L23 34L17 22L27 21Z"/></svg></div>;
}
