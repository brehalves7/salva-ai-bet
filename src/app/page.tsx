import { Navbar } from "@/components/landing/Navbar";
import { HeroSection } from "@/components/landing/HeroSection";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { FeaturesGrid } from "@/components/landing/FeaturesGrid";
import { PricingSection } from "@/components/landing/PricingSection";
import { CatalogHighlight } from "@/components/landing/CatalogHighlight";
import { Footer } from "@/components/landing/Footer";

// A vitrine da home lê o catálogo do banco: revalida a cada 5 min (ISR).
export const revalidate = 300;

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-50 flex flex-col">
      <Navbar />
      <main className="flex-1">
        <HeroSection />
        <HowItWorks />
        <FeaturesGrid />
        <PricingSection />
        <CatalogHighlight />
      </main>
      <Footer />
    </div>
  );
}
