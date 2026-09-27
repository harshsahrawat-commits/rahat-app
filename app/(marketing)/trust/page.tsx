// Public marketing route: the approved school-facing copy is separate from application screens.
import type { Metadata } from "next";
import TrustContent from "@/components/marketing/TrustContent";

export const metadata: Metadata = {
  title: "Trust & data — Rahat",
  description: "Our approach to private school information, model-training restrictions and the services behind Rahat.",
  alternates: { canonical: "https://app.userahat.com/trust" },
  openGraph: { title: "Trust & data — Rahat", description: "Our approach to private school information, model-training restrictions and the services behind Rahat.", url: "https://app.userahat.com/trust", images: ["/marketing/social.jpg"] },
};

export default function Page() {
  return <TrustContent />;
}
