/**
 * Memory's refusals in words, for the staff actions (app/actions/memory.ts)
 * and the parent routes (app/api/parent/memory). The screens that show them
 * come later (the memory plan, pull requests 5 and 6); the words are settled
 * here so both sides say the same thing.
 */

import { COULDNT_REACH } from "@/lib/supabase/access";
import { MEMORY_MAX, type MemoryRefusal } from "./operations";

export const MEMORY_WORDS = {
  signIn: "Your sign-in has ended. Sign in again, then save it.",
  empty: "Write something first.",
  tooLong: `An entry is up to ${MEMORY_MAX.toLocaleString("en-IN")} characters. Shorten it a little.`,
  badDate: "That date doesn't look right. Pick it again.",
  notRahats: "This promise is one you wrote. Mark it Done, or delete it from My memory.",
  refusals: {
    not_member: "You don't keep notes at this school on this side.",
    kind: "Only a note or a preference can be saved here.",
    body: `An entry is 1 to ${MEMORY_MAX.toLocaleString("en-IN")} characters.`,
    dates: "Check the dates: a note can't stop holding before the day it is about, and only a promise has a date it is due.",
    about: "A note can be about one thing at a time: a child, a Section, an application or a colleague.",
    out_of_reach: "You can't write about this child or application.",
    not_yours: "This isn't a note you wrote.",
    replaced: "This note has been corrected since. Reload the page to see the latest.",
    fixed: "This part of a note can't be changed.",
    not_admin: "Only the school's admin can remove a note on record.",
    try_again: COULDNT_REACH,
  } satisfies Record<MemoryRefusal, string>,
} as const;
