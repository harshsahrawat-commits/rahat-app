"use client";

import { useState } from "react";
import { TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { addDays } from "@/lib/attendance/register";
import { LIBRARY_WORDS as W } from "@/lib/library/words";

/**
 * The return date and the day a book is given, on Library. The return date
 * starts at the library's own number of days after the day given, and moves
 * with it until someone changes the return date; the day saved is always the
 * one on the screen. A closed day in it is moved on by the database.
 */
export function GiveDays({ today, days, due, on }: { today: string; days: number | null; due: string; on: string }) {
  const [given, setGiven] = useState(on || today);
  const [typed, setTyped] = useState<string | null>(due || null);
  const back = typed ?? (days === null || !given ? "" : addDays(given, days));
  return (
    <>
      <TextField id="due" name="due" type="date" label={W.dueOn} hint={W.dueHint(days)} value={back} min={given || undefined} onChange={(e) => setTyped(e.target.value)} required width={WIDTH.date} />
      <TextField id="on" name="on" type="date" label={W.on} value={given} max={today} onChange={(e) => setGiven(e.target.value)} required width={WIDTH.date} />
    </>
  );
}
