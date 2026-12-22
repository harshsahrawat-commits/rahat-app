/**
 * The picture of the page a person was on when they pressed Feedback (Harsh,
 * 22 December 2026, option A; docs/adapting-plan.md, section 5.8, row F1b),
 * from the moment it is taken to the moment it is sent.
 *
 * It is drawn by the person's own browser from the page itself, as it stands
 * on the screen: nothing asks to share the screen, nothing outside the page is
 * in it, and no service but Rahat's sees it. The side menu's Feedback row
 * takes it before the Feedback page opens (components/app/FeedbackLink.tsx),
 * and it waits here, in this tab's memory alone, until the box on that page
 * shows it (components/app/FeedbackForm.tsx). It is sent only with Send, after
 * the words, and it is gone when the person sends it, opens any other page, or
 * loads the page afresh.
 *
 * A picture is an extra: whatever goes wrong here, the Feedback page opens as
 * it always did, without one.
 */

import { FEEDBACK_PICTURE_MAX_BYTES, FEEDBACK_PICTURE_TYPE } from "@/lib/feedback/picture";
import { keepIconsAsSeen } from "./picture-icons";
import { keepWordsAsSeen } from "./picture-words";

export type FeedbackSide = "staff" | "parent";

/** The longest a press of Feedback waits for the picture; past it, the page opens without one. */
export const PICTURE_WAIT_MS = 4_000;

/** The longest Send waits for the picture once the words are saved, both tries together; past it, the box says the picture could not be sent. */
export const PICTURE_SEND_MS = 20_000;

/** The school is null on a page that is not one school's, such as a family's home: any box on that side offers it. */
type Held = { picture: Blob; side: FeedbackSide; school: string | null };

let held: Held | null = null;
let newest = 0;

// The drawing code is a large file, so it loads only when it is about to be used.
const drawer = () => import("@zumer/snapdom");

/** Loads the drawing code ahead of the press, when the pointer or the keyboard reaches the Feedback row. */
export function readyScreenPicture(): void {
  void drawer().catch(() => {});
}

/** Takes the picture and holds it for the Feedback page. Never throws and never keeps the person waiting. */
export async function takeScreenPicture(side: FeedbackSide, school: string | null, draw: () => Promise<Blob | null> = drawScreen): Promise<void> {
  held = null;
  const mine = ++newest;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), PICTURE_WAIT_MS);
  });
  try {
    const picture = await Promise.race([draw(), tooLong]);
    if (picture && mine === newest) held = { picture, side, school };
  } catch (error) {
    console.error("[feedback] taking the picture failed:", error);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The picture for the box of one school on one side, or null. A picture of a
 * page of one school, such as a child's, is never offered to another school's
 * box; the picture itself goes only to the Rahat team either way.
 */
export function heldScreenPicture(side: FeedbackSide, school: string): Blob | null {
  return held && held.side === side && (held.school === null || held.school === school) ? held.picture : null;
}

/**
 * The school a parent's page belongs to, when it is one school's: a child's
 * page, a notice, a message. The page names it (data-page-school), because
 * the address of a notice does not say, and a parent may have children at two
 * schools. Null on a page that names none, such as the family's home.
 */
export function pageSchool(page: ParentNode = document): string | null {
  return page.querySelector("[data-page-school]")?.getAttribute("data-page-school") || null;
}

/** Whether the person has gone somewhere else since they pressed Feedback, and the end of watching for it. */
export type Went = { gone: () => boolean; stop: () => void };

/**
 * Watches, while the picture is being taken, for the person going somewhere
 * else: a press on any other link or button, or another address. The Feedback
 * page then stays closed.
 */
export function wentElsewhere(row: Element, page: EventTarget = document, address: () => string = () => window.location.href): Went {
  const from = address();
  let pressed = false;
  const onClick = (e: Event) => {
    const control = (e.target as Element | null)?.closest?.("a[href], button");
    if (control && control !== row) pressed = true;
  };
  page.addEventListener("click", onClick, { capture: true });
  return {
    gone: () => pressed || address() !== from,
    stop: () => page.removeEventListener("click", onClick, { capture: true }),
  };
}

let onItsWay: Went | null = null;

/**
 * One press of Feedback, from the picture to the answer whether the Feedback
 * page opens now. A second press on the same page changes nothing, because the
 * first is about to open it. A press after going somewhere else counts, even
 * while the first picture is still being taken: that one is let go.
 */
export async function pressFeedback(watch: () => Went, side: FeedbackSide, school: string | null, draw?: () => Promise<Blob | null>): Promise<boolean> {
  if (onItsWay && !onItsWay.gone()) return false;
  const mine = watch();
  onItsWay = mine;
  await takeScreenPicture(side, school, draw);
  mine.stop();
  if (onItsWay !== mine) return false;
  onItsWay = null;
  // Whoever has gone somewhere else meanwhile is not pulled back.
  if (!mine.gone()) return true;
  dropScreenPicture();
  return false;
}

/** Lets the picture go, once it is sent or the person is on any page but Feedback. */
export function dropScreenPicture(): void {
  held = null;
}

const boxes = new Set<() => void>();

/** Tells an open box when a picture has been sent, so a parent's box for a second school stops offering it. Answers with the end of telling. */
export function whenPictureSent(tell: () => void): () => void {
  boxes.add(tell);
  return () => void boxes.delete(tell);
}

/** Sends the picture after its words, by the key of the Send they came from. Tried twice, since a second copy is never kept. */
export async function sendScreenPicture(key: string, picture: Blob): Promise<boolean> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(new Error("the picture took too long to send")), PICTURE_SEND_MS);
  try {
    const sent = await postPicture(key, picture, stop.signal);
    if (sent) {
      dropScreenPicture();
      for (const tell of boxes) tell();
    }
    return sent;
  } finally {
    clearTimeout(timer);
  }
}

async function postPicture(key: string, picture: Blob, signal: AbortSignal): Promise<boolean> {
  for (let tries = 0; tries < 2 && !signal.aborted; tries += 1) {
    try {
      const res = await fetch(`/api/feedback/picture?key=${encodeURIComponent(key)}`, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": FEEDBACK_PICTURE_TYPE },
        body: picture,
        signal,
      });
      if (res.ok) return true;
      // Turned away, not failed: asking again gets the same answer.
      if (res.status < 500) return false;
    } catch (error) {
      console.error("[feedback] sending the picture failed:", error);
    }
  }
  return false;
}

/** The part of the page on the screen now, as a JPEG at the screen's own size in page pixels. */
async function drawScreen(): Promise<Blob | null> {
  const { snapdom } = await drawer();
  const page = await snapdom(document.documentElement, {
    clip: "viewport",
    embedFonts: true,
    plugins: [
      {
        // A list that scrolls inside the page (the side menu) would be drawn with a scrollbar the person never saw.
        name: "no-scrollbars",
        afterClone({ clone }) {
          for (const el of clone?.querySelectorAll<HTMLElement>("*") ?? []) if (el.style) el.style.scrollbarWidth = "none";
        },
      },
      {
        // On a zoomed page in Safari, words that fitted would be cut short or broken over two lines, and icons would lose their shape.
        name: "as-seen",
        afterClone({ clone, nodeMap }) {
          if (!clone) return;
          keepWordsAsSeen(clone, nodeMap);
          keepIconsAsSeen(clone);
        },
      },
    ],
  });
  for (const quality of [0.8, 0.5]) {
    const picture = await page.toBlob({ format: "jpg", quality, backgroundColor: "#fff", dpr: 1, scale: 1 });
    if (picture.type === FEEDBACK_PICTURE_TYPE && picture.size > 0 && picture.size <= FEEDBACK_PICTURE_MAX_BYTES) return picture;
  }
  return null;
}
