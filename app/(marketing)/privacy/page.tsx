// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import PrivacyContent from "@/components/marketing/PrivacyContent";

export const metadata: Metadata = WEBSITE_METADATA.privacy;

export default function Page() {
  return <PrivacyContent />;
}
