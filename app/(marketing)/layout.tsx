// Load the public canvas and its display font only on the marketing routes.
import { Kalam } from "next/font/google";
import MarketingSite from "@/components/marketing/MarketingSite";
import "@/components/marketing/marketing.css";

const kalam = Kalam({ subsets: ["latin"], weight: ["400", "700"], display: "swap", variable: "--font-kalam" });

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <div className={kalam.variable}><MarketingSite>{children}</MarketingSite></div>;
}
