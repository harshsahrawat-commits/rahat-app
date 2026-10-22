// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import TermsContent from "@/components/marketing/TermsContent";

export const metadata: Metadata = WEBSITE_METADATA.terms;

export default function Page() {
  return <TermsContent />;
}
