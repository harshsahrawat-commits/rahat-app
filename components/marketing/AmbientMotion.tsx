"use client";

// One lifecycle owns the scenery and section entrances, including route-change cleanup.
// Motion follows the visitor's own "reduce motion" setting; the site has no switch of its own.
import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function AmbientMotion() {
  const pathname = usePathname();
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".marketing-site");
    if (!root) return;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const scenes = [...root.querySelectorAll<SVGSVGElement>("[data-ambient-scene], #school-scene")];
    const visible = new Set<Element>();
    const started = new Set<SVGSVGElement>();
    const update = () => {
      const allowed = !media.matches;
      scenes.forEach(scene => {
        const running = allowed && visible.has(scene) && !document.hidden;
        scene.dataset.animated = String(running);
        if (running) {
          scene.unpauseAnimations();
          if (!started.has(scene)) {
            // Meet Rahat's rustle is a second copy of the drawing, given the copy the browser chose for the drawing
            // underneath (SceneDrawing.tsx), so the picture is downloaded once. While the drawing is still arriving
            // the browser may not say yet which copy it chose, so the rustle waits for it: falling back to the
            // drawing's plain address fetched the 1920-pixel copy as well on sharp screens (#383).
            const drawing = scene.parentElement?.querySelector<HTMLImageElement>(".scene-drawing");
            const copies = scene.querySelectorAll("image[data-drawing-copy]");
            if (drawing && copies.length) {
              const fill = () => copies.forEach(copy => copy.setAttribute("href", drawing.currentSrc));
              if (drawing.complete && drawing.currentSrc) fill();
              else drawing.addEventListener("load", fill, { once: true });
            }
            scene.querySelectorAll<SVGAnimateElement>("animate").forEach(animation => animation.beginElement());
            started.add(scene);
          }
        } else scene.pauseAnimations();
        if (!allowed) scene.setCurrentTime(0);
      });
    };
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) visible.add(entry.target); else visible.delete(entry.target);
      });
      update();
    }, { threshold: 0.05 });
    scenes.forEach(scene => observer.observe(scene));
    document.addEventListener("visibilitychange", update);
    media.addEventListener("change", update);
    update();

    const sections = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        if (!media.matches) entry.target.classList.add("section-arrived");
        sections.unobserve(entry.target);
      });
    }, { threshold: 0.08 });
    root.querySelectorAll("main > section, .policy-content > section").forEach(section => {
      // A section already on screen when the page appears is left alone: animating it once this code
      // had loaded made text the visitor was reading fade and drop (#341). The first section's entrance
      // runs in CSS instead, with the first paint (marketing.css).
      if (section.getBoundingClientRect().top < innerHeight) return;
      sections.observe(section);
    });
    return () => {
      observer.disconnect();
      sections.disconnect();
      document.removeEventListener("visibilitychange", update);
      media.removeEventListener("change", update);
      scenes.forEach(scene => { scene.dataset.animated = "false"; scene.pauseAnimations(); });
    };
  }, [pathname]);
  return null;
}
