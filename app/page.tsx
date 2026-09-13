import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import Hero from "@/components/sections/Hero";
import Problem from "@/components/sections/Problem";
import Validation from "@/components/sections/Validation";
import Solution from "@/components/sections/Solution";
import WhyOneRecord from "@/components/sections/WhyOneRecord";
import WhyNow from "@/components/sections/WhyNow";
import Vision from "@/components/sections/Vision";
import Waitlist from "@/components/sections/Waitlist";

export default function HomePage() {
  return (
    <div id="top" className="mkt">
      <Header />
      <main id="main">
        <Hero />
        <Problem />
        <Validation />
        <Solution />
        <WhyOneRecord />
        <WhyNow />
        <Vision />
        <Waitlist />
      </main>
      <Footer />
    </div>
  );
}
