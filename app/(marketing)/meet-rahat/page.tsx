// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import MeetContent from "@/components/marketing/MeetContent";

export const metadata: Metadata = WEBSITE_METADATA.meet;

export default function Page() {
  return <MeetContent />;
}
