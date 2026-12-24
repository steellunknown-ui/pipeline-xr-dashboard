import { redirect } from "next/navigation";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Hero } from "@/components/home/Hero";
import { InteractivePipelineDemo } from "@/components/home/InteractivePipelineDemo";
import { DeployModes, ComparisonSection } from "@/components/home/DeployModesAndComparison";
import { FeaturesGrid } from "@/components/home/FeaturesGrid";
import { FinalCTA } from "@/components/home/FinalCTA";
import { DarkThemeBackground } from "@/components/home/DarkThemeBackground";
import { FloatingHomeBot } from "@/components/ai/FloatingHomeBot";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; redirect?: string }>;
}) {
  const params = await searchParams;
  if (params?.code) {
    const qs = new URLSearchParams({ code: params.code });
    qs.set("redirect", params.redirect || "/dashboard");
    redirect(`/auth/callback?${qs.toString()}`);
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <DarkThemeBackground />
      <FloatingHomeBot />
      <Navbar />
      <Hero />
      <div className="relative w-full">
        <div className="h-px w-full bg-gradient-to-r from-transparent via-border to-transparent" />
        <InteractivePipelineDemo />
        <div className="h-px w-full bg-gradient-to-r from-transparent via-border to-transparent" />
        <DeployModes />
        <div className="h-px w-full bg-gradient-to-r from-transparent via-border to-transparent" />
        <FeaturesGrid />
        <div className="h-px w-full bg-gradient-to-r from-transparent via-border to-transparent" />
        <ComparisonSection />
        <div className="h-px w-full bg-gradient-to-r from-transparent via-border to-transparent" />
        <FinalCTA />
      </div>
      <Footer />
    </main>
  );
}
