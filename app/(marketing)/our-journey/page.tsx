// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import JourneyContent from "@/components/marketing/JourneyContent";

export const metadata: Metadata = WEBSITE_METADATA.journey;

export default function Page() {
  return <JourneyContent />;
}
