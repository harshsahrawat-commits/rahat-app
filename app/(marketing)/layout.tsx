// Load the public canvas on the marketing routes. Its typefaces, Newsreader for
// headlines and Lexend for everything else, are loaded for every route by the
// root layout (app/fonts.ts), because the product uses them too.
import MarketingSite from "@/components/marketing/MarketingSite";
import "@/components/marketing/marketing.css";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <MarketingSite>{children}</MarketingSite>;
}
