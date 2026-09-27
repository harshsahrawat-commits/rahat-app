// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import PrivacyContent from "@/components/marketing/PrivacyContent";

export const metadata: Metadata = {
  title: "Privacy — Rahat",
  description: "How Rahat collects and uses the information you provide through its website and waitlist.",
  alternates: { canonical: "https://app.userahat.com/privacy" },
  openGraph: { title: "Privacy — Rahat", description: "How Rahat collects and uses the information you provide through its website and waitlist.", url: "https://app.userahat.com/privacy", images: ["/marketing/social.jpg"] },
};

export default function Page() {
  return <PrivacyContent />;
}
