"use client";

// The public website owns its preferences; its styles and state do not alter school screens.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { resolveTheme, themePreference, THEME_STORAGE_KEY, type ThemePreference } from "@/lib/marketing/theme";
import ButtonOutline from "./ButtonOutline";
import WaitlistDialog from "./WaitlistDialog";
import AmbientMotion from "./AmbientMotion";
import DrawingLayer from "./DrawingLayer";

const pages = [["/", "Why Rahat"], ["/meet-rahat", "Meet Rahat"], ["/our-journey", "Our Journey"], ["/trust", "Trust & data"]] as const;

export default function MarketingSite({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [motion, setMotion] = useState(true);
  const [pointer, setPointer] = useState(true);
  const [preference, setPreference] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const [ready, setReady] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const theme = resolveTheme(preference, systemDark);

  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const syncDevice = () => setSystemDark(media.matches);
    const syncStored = () => { try { setPreference(themePreference(localStorage.getItem(THEME_STORAGE_KEY))); } catch { setPreference("system"); } };
    syncDevice(); syncStored();
    try { setMotion(sessionStorage.getItem("rahat-motion") !== "false"); setPointer(sessionStorage.getItem("rahat-pointer") !== "false"); } catch { /* Defaults still work without storage. */ }
    setReady(true);
    const storage = (event: StorageEvent) => { if (event.key === THEME_STORAGE_KEY || event.key === null) syncStored(); };
    media.addEventListener("change", syncDevice);
    window.addEventListener("storage", storage);
    return () => { media.removeEventListener("change", syncDevice); window.removeEventListener("storage", storage); };
  }, []);

  useEffect(() => {
    if (ready) document.documentElement.dataset.rahatTheme = theme;
  }, [ready, theme]);

  function chooseTheme(next: ThemePreference) {
    setPreference(next);
    try { if (next === "system") localStorage.removeItem(THEME_STORAGE_KEY); else localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* This visit still follows the explicit choice. */ }
  }
  function closeMenu() { setMenuOpen(false); setDrawing(false); }
  function savePreference(name: string, value: boolean) { try { sessionStorage.setItem(name, String(value)); } catch { /* Controls work without persistence. */ } }

  return <div ref={root} className={`marketing-site${motion ? "" : " still"}`} onKeyDown={event => {
    if (event.key === "Escape" && !dialog.current?.open) { closeMenu(); menuButton.current?.focus(); }
  }} onClick={event => {
    if (event.target instanceof Element && event.target.closest("#statistics-source-button")) {
      root.current?.classList.remove("arrow-active");
      root.current?.querySelector<HTMLDialogElement>("#statistics-source-dialog")?.showModal();
      return;
    }
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-waitlist]") : null;
    if (!target) return;
    opener.current = target;
    closeMenu();
    root.current?.classList.remove("arrow-active");
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLInputElement>("#wl-name")?.focus();
  }}>
    <header className="site-header"><Link className="wordmark" href="/" aria-label="Rahat home" onClick={closeMenu}>Rahat</Link><div className="site-tools">
      <button className="theme-toggle" type="button" onClick={() => chooseTheme(theme === "dark" ? "light" : "dark")} aria-label={ready ? `Switch to ${theme === "dark" ? "light" : "dark"} mode` : "Toggle light and dark mode"} title={ready ? `${theme === "dark" ? "Dark" : "Light"} mode${preference === "system" ? " · following your device" : ""}` : "Light and dark mode"}>
        <svg className="theme-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 15.5A8.5 8.5 0 0 1 8.5 4a8.5 8.5 0 1 0 11.5 11.5Z" /></svg><svg className="theme-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></svg>
      </button>
      <button className="text-link draw-tool" type="button" aria-pressed={drawing} onClick={() => setDrawing(!drawing)}>{drawing ? "Stop drawing" : "Draw"}</button>
      <button ref={menuButton} className="text-link menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="site-navigation" onClick={() => setMenuOpen(!menuOpen)}><span>{menuOpen ? "Close menu" : "Menu"}</span><span className="menu-mark" aria-hidden="true"><svg className="menu-icon" viewBox="0 0 28 28"><path d="M4 7Q14 6 24 7"/><path d="M4 14Q14 15 24 14"/><path d="M4 21Q14 20 24 21"/></svg></span></button>
      <button className="action hand-outline header-action" type="button" data-waitlist aria-haspopup="dialog"><ButtonOutline />Join Waitlist</button>
    </div></header>
    <div className="nav-drawer" id="site-navigation" data-open={menuOpen} aria-hidden={!menuOpen} inert={!menuOpen}><div className="nav-drawer-inner"><nav className="drawer-links" aria-label="Main navigation">{pages.map(([href, label], index) => <Link className="nav-link" href={href} key={href} onClick={closeMenu} aria-current={pathname === href ? "page" : undefined} style={{ "--link-order": index } as CSSProperties}>{label}</Link>)}</nav><svg className="menu-rule" viewBox="0 0 1000 14" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M2 7Q250 3 500 7T998 7"/></svg></div></div>
    <p className="draw-hint" role="status">{drawing ? "Click and drag on the page. Your chalk marks will fade away." : ""}</p>
    {children}
    <footer className="site-footer"><div className="footer-top"><Link className="wordmark" href="/" aria-label="Rahat home" onClick={closeMenu}>Rahat</Link><nav className="footer-navigation" aria-label="Footer navigation">{pages.map(([href, label]) => <Link href={href} key={href} onClick={closeMenu}>{label}</Link>)}</nav></div><div className="footer-bottom"><div className="footer-company"><p>Rahat is a product of TaskOrbit Technologies Private Limited.</p><p className="copyright">© 2026 Rahat. All rights reserved.</p></div><div className="footer-links"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><div className="preferences"><details><summary>Display options</summary><label htmlFor="website-theme">Theme</label><select id="website-theme" value={preference} onChange={event => chooseTheme(themePreference(event.target.value))}><option value="system">Use device theme</option><option value="light">Light</option><option value="dark">Dark</option></select><label><input type="checkbox" checked={motion} onChange={event => { setMotion(event.target.checked); savePreference("rahat-motion", event.target.checked); }} />Enable motion</label><label><input type="checkbox" checked={pointer} onChange={event => { setPointer(event.target.checked); savePreference("rahat-pointer", event.target.checked); }} />Larger pointer</label></details></div></div></div><p className="footer-note">Illustrations do not show the product interface.</p></footer>
    <WaitlistDialog dialogRef={dialog} onClose={() => { if (opener.current?.closest(".nav-drawer")) menuButton.current?.focus(); else opener.current?.focus(); }} />
    <AmbientMotion enabled={motion} />
    <DrawingLayer root={root} drawing={drawing} motion={motion} pointer={pointer} theme={theme} />
  </div>;
}
