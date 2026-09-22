import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { readSchoolSettings } from "@/lib/settings/read";
import type { SchoolSettings } from "@/lib/settings/registry";
import { termsFor, type Terms } from "@/lib/terms";

/**
 * The school's settings and its words for Class and Section, read once per
 * request: the set-up area's layout (for its menu) and the page inside it
 * both need them, and cache() lets them share one query. A failed read
 * throws to the set-up area's error screen (readSchoolSettings uses readData).
 */
export const schoolWords = cache(
  async (schoolId: string): Promise<{ settings: SchoolSettings; terms: Terms }> => {
    const supabase = await createClient();
    const settings = await readSchoolSettings(supabase, schoolId);
    return { settings, terms: termsFor(settings) };
  },
);
