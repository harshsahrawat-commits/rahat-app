"use client";

/**
 * Keeps the two halves of one piece's page from working at once: a Save or a
 * Delete first waits for the marks still on their way beside the children
 * (marks.ts), and while it is at work the children's boxes ignore presses.
 * Both leave the page once they are done, so without this they would leave
 * with a mark unsaved, and the browser would ask Mrs Rao whether she means to.
 */

import { createContext, useContext, useRef, type ReactNode, type RefObject } from "react";

/** Whether the form is saving or deleting. The form that sets new homework stands on its own page, with no children beside it. */
const FormAtWork = createContext<RefObject<boolean>>({ current: false });

export const useFormAtWork = () => useContext(FormAtWork);

export default function OneAtATime({ children }: { children?: ReactNode }) {
  return <FormAtWork value={useRef(false)}>{children}</FormAtWork>;
}
