"use client";

// The public website's shared header, footer and waitlist dialog; its styles and state do not alter school screens.
import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ButtonOutline from "./ButtonOutline";
import WaitlistDialog from "./WaitlistDialog";
import AmbientMotion from "./AmbientMotion";
import CustomPointer from "./CustomPointer";
import { MAIN_PAGES } from "./website-pages";


export default function MarketingSite({ children, robotCheckSiteKey }: { children: ReactNode; robotCheckSiteKey: string | null }) {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLElement>(null);

  // The pinned header gains its background once the page has moved.
  useEffect(() => {
    const mark = () => { if (header.current) header.current.dataset.scrolled = String(scrollY > 4); };
    mark();
    addEventListener("scroll", mark, { passive: true });
    return () => removeEventListener("scroll", mark);
  }, []);

  return <div ref={root} className="marketing-site" onClick={event => {
    if (event.target instanceof Element && event.target.closest("#statistics-source-button")) {
      root.current?.classList.remove("arrow-active");
      root.current?.querySelector<HTMLDialogElement>("#statistics-source-dialog")?.showModal();
      return;
    }
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-waitlist]") : null;
    if (!target) return;
    opener.current = target;
    root.current?.classList.remove("arrow-active");
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLInputElement>("#wl-name")?.focus();
  }}>
    {/* The four pages are always in view, in the middle of a header pinned to the top of the screen; there is no menu button (the owner, 22 October 2026). */}
    <header ref={header} className="site-header"><Link className="wordmark" href="/" aria-label="Rahat home">Rahat</Link>
      <nav className="site-nav" aria-label="Main navigation">{MAIN_PAGES.map(([href, label]) => <Link className="nav-link" href={href} key={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>)}</nav>
      <button className="action hand-outline header-action" type="button" data-waitlist aria-haspopup="dialog"><ButtonOutline />Join Waitlist</button>
    </header>
    {children}
    <footer className="site-footer"><div className="footer-top"><Link className="wordmark" href="/" aria-label="Rahat home">Rahat</Link></div><div className="footer-bottom"><div className="footer-company"><p>Rahat is a product of TaskOrbit Technologies Private Limited.</p><p className="copyright">© 2026 Rahat. All rights reserved.</p></div><div className="footer-links"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></div></div><p className="footer-note">Illustrations do not show the product interface.</p></footer>
    <WaitlistDialog dialogRef={dialog} onClose={() => opener.current?.focus()} robotCheckSiteKey={robotCheckSiteKey} />
    <AmbientMotion />
    <CustomPointer root={root} />
  </div>;
}
