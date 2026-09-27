// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import JourneyContent from "@/components/marketing/JourneyContent";

export const metadata: Metadata = {
  title: "Our Journey — Rahat",
  description: "The teacher’s evenings and conversations with schools that led Harsh Sahrawat to start Rahat.",
  alternates: { canonical: "https://app.userahat.com/our-journey" },
  openGraph: { title: "Our Journey — Rahat", description: "The teacher’s evenings and conversations with schools that led Harsh Sahrawat to start Rahat.", url: "https://app.userahat.com/our-journey", images: ["/marketing/social.jpg"] },
};

export default function Page() {
  return <JourneyContent />;
}
