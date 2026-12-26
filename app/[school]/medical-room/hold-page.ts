import { useCallback, useEffect, useRef } from "react";

/**
 * The browser asks before the page is left while something is typed and not
 * saved. Every search and every save on the Medical room page loads it again
 * (#252), so the medicine typed for Kabir would go without a word when the
 * nurse turns to Aarav. The form calls what this gives back once its own words
 * are saved.
 */
export function useHoldPage(typed: boolean): () => void {
  const saved = useRef(false);
  useEffect(() => {
    if (!typed) return;
    const hold = (e: BeforeUnloadEvent) => {
      if (!saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [typed]);
  return useCallback(() => {
    saved.current = true;
  }, []);
}
