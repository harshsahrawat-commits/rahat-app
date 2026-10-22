// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import TrustContent from "@/components/marketing/TrustContent";

export const metadata: Metadata = WEBSITE_METADATA.trust;

export default function Page() {
  return <TrustContent />;
}
