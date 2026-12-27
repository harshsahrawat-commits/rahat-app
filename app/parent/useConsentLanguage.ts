"use client";

import { useEffect, useState } from "react";
import { startLanguage, type ConsentLanguage } from "@/lib/parent/consent";

/**
 * The language the consent page is read in: the first the parent's browser
 * asks for that the page is in, until they pick one. Kept for the visit only
 * (the tab's session), so the next page of the same visit opens in it too.
 */
const KEY = "rahat:consent-language";

export function useConsentLanguage(languages: readonly ConsentLanguage[]): [ConsentLanguage, (language: string) => void] {
  // The browser's languages are known only in the browser, so the first paint is the first language offered.
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    let kept: string | null = null;
    try {
      kept = window.sessionStorage.getItem(KEY);
    } catch {
      // A browser that keeps nothing starts from its own languages each time.
    }
    setPicked(kept ?? startLanguage(languages, navigator.languages ?? []));
    // Once, when the page opens: a language picked since is the parent's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const current = languages.find((l) => l.language === picked) ?? languages[0]!;
  return [
    current,
    (language) => {
      setPicked(language);
      try {
        window.sessionStorage.setItem(KEY, language);
      } catch {
        // As above.
      }
    },
  ];
}
