"use client";

/**
 * Keeps the person's last choice on a control whose choice lives in the
 * address (habits' remembered choices, lib/habits/choices.ts): once the page
 * is on screen, if what it shows differs from what is remembered, it sends the
 * new choice (or null, to reset). A page Next.js only prefetched is never
 * mounted, so it saves nothing. Draws nothing.
 */

import { useEffect } from "react";
import { sameChoiceText, sendChoice } from "@/lib/habits/remember";
import type { Json } from "@/lib/supabase/database.types";

export default function RememberChoice({
  schoolId,
  control,
  value,
  remembered,
}: {
  schoolId: string;
  control: string;
  value: Json | null;
  remembered: Json | null;
}) {
  const now = sameChoiceText(value);
  const before = sameChoiceText(remembered);
  useEffect(() => {
    if (now !== before) sendChoice(schoolId, control, JSON.parse(now) as Json | null);
  }, [schoolId, control, now, before]);
  return null;
}
