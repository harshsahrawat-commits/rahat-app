// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import TermsContent from "@/components/marketing/TermsContent";

export const metadata: Metadata = {
  title: "Terms — Rahat",
  description: "Information about the Rahat website, illustrations, development status and joining the waitlist.",
  alternates: { canonical: "https://app.userahat.com/terms" },
  openGraph: { title: "Terms — Rahat", description: "Information about the Rahat website, illustrations, development status and joining the waitlist.", url: "https://app.userahat.com/terms", images: ["/marketing/social.jpg"] },
};

export default function Page() {
  return <TermsContent />;
}
