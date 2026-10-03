// Load the public canvas on the marketing routes. Its display face, Kalam, is
// loaded for every route by the root layout (app/fonts.ts), because the product
// uses it for headings and navigation too.
import MarketingSite from "@/components/marketing/MarketingSite";
import "@/components/marketing/marketing.css";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <MarketingSite>{children}</MarketingSite>;
}
