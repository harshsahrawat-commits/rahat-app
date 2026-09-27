"use client";

// One lifecycle owns the scenery and section entrances, including route-change cleanup.
import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function AmbientMotion({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".marketing-site");
    if (!root) return;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const scenes = [...root.querySelectorAll<SVGSVGElement>("[data-ambient-scene], #school-scene")];
    const visible = new Set<Element>();
    const started = new Set<SVGSVGElement>();
    const update = () => {
      const allowed = enabled && !media.matches;
      scenes.forEach(scene => {
        const running = allowed && visible.has(scene) && !document.hidden;
        scene.dataset.animated = String(running);
        if (running) {
          scene.unpauseAnimations();
          if (!started.has(scene)) {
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
        if (enabled && !media.matches) entry.target.classList.add("section-arrived");
        sections.unobserve(entry.target);
      });
    }, { threshold: 0.08 });
    root.querySelectorAll("main > section, .policy-content > section").forEach(section => sections.observe(section));
    return () => {
      observer.disconnect();
      sections.disconnect();
      document.removeEventListener("visibilitychange", update);
      media.removeEventListener("change", update);
      scenes.forEach(scene => { scene.dataset.animated = "false"; scene.pauseAnimations(); });
    };
  }, [enabled, pathname]);
  return null;
}
