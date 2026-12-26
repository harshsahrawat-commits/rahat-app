"use client";

/**
 * Keeps the two halves of one piece's page from working at once: a Save or a
 * Delete first waits for the marks still on their way beside the children,
 * and while it is at work the children's boxes ignore presses. Both leave the
 * page once they are done, so without this they would leave with a mark
 * unsaved, and the browser would ask Mrs Rao whether she means to.
 */

import { createContext, useContext, useState, type ReactNode } from "react";

type Halves = {
  /** Whether the form is saving or deleting. */
  formAtWork: () => boolean;
  setFormAtWork: (atWork: boolean) => void;
  /** Whether Rahat came to hold every mark now on its way, answered once none is; at once, and true, when none is. */
  marksKept: () => Promise<boolean>;
  /** The marks now on their way, or null once they are answered. */
  setMarks: (onTheirWay: Promise<boolean> | null) => void;
};

function halves(): Halves {
  let atWork = false;
  let marks: Promise<boolean> | null = null;
  return {
    formAtWork: () => atWork,
    setFormAtWork: (now) => void (atWork = now),
    marksKept: async () => marks ?? true,
    setMarks: (onTheirWay) => void (marks = onTheirWay),
  };
}

/** The form that sets new homework stands on its own page, with no children beside it. */
const Page = createContext<Halves>(halves());

export const useHalves = () => useContext(Page);

export default function OneAtATime({ children }: { children?: ReactNode }) {
  const [both] = useState(halves);
  return <Page value={both}>{children}</Page>;
}
