// The first-visit loader the owner chose on 25 October 2026 (#362): on the paper, "Rahat" is written in ink, its
// outline traced as if by a pen and then filled, and the page appears once that is done and its drawing has arrived,
// so a first-time visitor never sees the drawing pop in after the words. It shows on the first page opened in full
// (typed, linked to) in a browsing session, and not again on a reload or another page opened in full, whose pictures
// are by then in the browser. Moving between the website's pages keeps this layout, so it never shows there, and a
// page reached from elsewhere inside Rahat renders this markup without running the script, which leaves it hidden.
// Without JavaScript it is never shown at all. Phones get no loader: their design has no drawings to wait for.
//
// The word is drawn as shapes taken from the header's own typeface (wordmark-outline.ts), because the typeface's file
// arrives too late for the first frame.
import { inkLoaderScript } from "./ink-loader-script";
import { PAPER, preloadPaper } from "./paper";
import { WORDMARK_EM, WORDMARK_LETTERS, WORDMARK_LONGEST_OUTLINE, WORDMARK_VIEW_BOX } from "./wordmark-outline";

// The loader never stays longer than this, counted from when it appears: long enough for a slow 4G connection
// (1.6 Mbps) to bring every page's drawing, measured on 25 October 2026, and no longer.
const CAP_MS = 3000;
// "Rahat" is traced in 1.1 seconds and filled from 0.85 to 1.25 (marketing.css, "The first-visit loader").
const MOTION_MS = 1250;
// The word is drawn as large as the owner saw it in the prototype: 98 pixels to the em, about 260 pixels wide.
const EM_PIXELS = 98;

const SCRIPT = inkLoaderScript({ cap: CAP_MS, motion: MOTION_MS, paper: PAPER, remember: "rahat-ink-loader" });
const [, , viewWidth, viewHeight] = WORDMARK_VIEW_BOX.split(" ").map(Number);

export default function InkLoader() {
  preloadPaper();
  const style = {
    "--ink-cap": `${CAP_MS}ms`,
    "--ink-outline": WORDMARK_LONGEST_OUTLINE,
  } as React.CSSProperties;
  return (
    <>
      {/* The script marks this element as it shows and lifts it; React must leave those marks alone. */}
      <div id="ink-loader" className="ink-loader" aria-hidden="true" style={style} suppressHydrationWarning>
        <svg viewBox={WORDMARK_VIEW_BOX} width={(viewWidth / WORDMARK_EM) * EM_PIXELS} height={(viewHeight / WORDMARK_EM) * EM_PIXELS}>
          {WORDMARK_LETTERS.map((letter, index) => <path key={index} d={letter} />)}
        </svg>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
