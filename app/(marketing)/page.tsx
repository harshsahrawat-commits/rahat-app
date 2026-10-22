// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import HomeContent from "@/components/marketing/HomeContent";

export const metadata: Metadata = WEBSITE_METADATA.home;

export default function Page() {
  return <HomeContent />;
}
