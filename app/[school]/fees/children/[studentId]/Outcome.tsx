"use client";

/**
 * What happened to a payment, a cancellation or Print again, said at the top
 * of a child's fees page and brought into view: after a server action the
 * page keeps its place, beside the button pressed, so the line would
 * otherwise sit out of sight above it (a receipt that could not be shown to
 * the family included).
 */

import { useEffect, useRef } from "react";

export default function Outcome({ text, problem }: { text: string; problem: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "center" });
  }, [text]);
  return (
    <p ref={ref} role={problem ? "alert" : "status"} className={`mt-4 text-[16px] ${problem ? "text-error" : "text-text"}`}>
      {text}
    </p>
  );
}
