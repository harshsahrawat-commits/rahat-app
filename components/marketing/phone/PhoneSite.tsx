"use client";

// The website's phone design (the owner, 22 October 2026): Rahat and Join Waitlist pinned at the top on
// every page (#344), the four pages in a bar at the bottom, words only, no drawings. Its styles and state
// do not alter the laptop design or the school screens.
import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ButtonOutline from "../ButtonOutline";
import WaitlistDialog from "../WaitlistDialog";
import { MAIN_PAGES } from "../website-pages";
import { websiteAddressOf } from "@/lib/website-design";
import Icon, { type IconName } from "./Icon";

const PAGE_ICONS: Record<(typeof MAIN_PAGES)[number][0], IconName> = { "/": "house", "/meet-rahat": "layout-grid", "/our-journey": "route", "/trust": "shield-check" };

export default function PhoneSite({ children, robotCheckSiteKey }: { children: ReactNode; robotCheckSiteKey: string | null }) {
  // A phone page is built under /marketing/phone but shown at the website's own address, so either may
  // arrive here; both name the same page.
  const pathname = usePathname();
  const page = websiteAddressOf(pathname) ?? pathname;
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  // The pinned header gains its paper background once the page has moved.
  useEffect(() => {
    const mark = () => { if (top.current) top.current.dataset.scrolled = String(scrollY > 4); };
    mark();
    addEventListener("scroll", mark, { passive: true });
    return () => removeEventListener("scroll", mark);
  }, []);

  return <div ref={root} className="phone-site" onClick={event => {
    if (event.target instanceof Element && event.target.closest("#statistics-source-button")) {
      // On a phone the box is taller than the screen, and the browser would focus its first link, near the
      // bottom, and scroll there. It opens at the top instead, with focus on its title (the laptop box fits).
      const box = root.current?.querySelector<HTMLDialogElement>("#statistics-source-dialog");
      const title = box?.querySelector<HTMLElement>("#statistics-source-title");
      box?.showModal();
      title?.setAttribute("tabindex", "-1");
      title?.focus({ preventScroll: true });
      if (box) box.scrollTop = 0;
      return;
    }
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-waitlist]") : null;
    if (!target) return;
    opener.current = target;
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLInputElement>("#wl-name")?.focus();
  }}>
    <header ref={top} className="phone-top">
      <Link className="phone-wordmark" href="/" aria-label="Rahat home">{"Rahat"}</Link>
      <button className="phone-join" type="button" data-waitlist aria-haspopup="dialog"><ButtonOutline />{"Join Waitlist"}</button>
    </header>
    {children}
    <footer className="phone-footer">
      <Link className="phone-wordmark" href="/" aria-label="Rahat home">{"Rahat"}</Link>
      <p>{"Rahat is a product of TaskOrbit Technologies Private Limited."}</p>
      <p>{"© 2026 Rahat. All rights reserved."}</p>
      <nav aria-label="Policies"><Link href="/privacy">{"Privacy"}</Link><Link href="/terms">{"Terms"}</Link></nav>
      <p className="phone-footer-note">{"Illustrations do not show the product interface."}</p>
    </footer>
    <nav className="phone-tabs" aria-label="Main navigation">
      {MAIN_PAGES.map(([href, label]) => <Link key={href} href={href} aria-current={page === href ? "page" : undefined}><Icon name={PAGE_ICONS[href]} />{label}</Link>)}
    </nav>
    <WaitlistDialog dialogRef={dialog} onClose={() => opener.current?.focus()} robotCheckSiteKey={robotCheckSiteKey} />
  </div>;
}
