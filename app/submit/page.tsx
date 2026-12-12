import { requireChatGPTUser, getChatGPTUser } from "@/app/chatgpt-auth";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import { PageHero } from "@/components/pages-ds/page-hero";
import { HeroShimmerT } from "@/components/pages-ds/hero-shimmer-t";
import { SubmissionForm } from "@/components/submission-form";
import { CreationSwitch } from "@/components/creation-tabs";
import { siteModNames } from "@/lib/mod-server";
import "../pages-ds.css";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("submit");
}
export default async function Submit() {
  await requireChatGPTUser("/submit");
  // SB7-a : pré-remplissage de l'auteur avec le pseudo du compte (une saisie
  // de moins) — le champ reste éditable pour les pseudonymes d'équipe.
  const viewer = await getChatGPTUser();
  return (
    <>
      <AtlasHeader />
      <main className="shell">
        {/* 12/12/2026 — hero animé, même pattern que /createurs : décor
            « relevé cartographique » (PageHero animated) + titre à balayage
            ambré ; texte peint dès la 1ʳᵉ frame (LCP), état final direct sous
            prefers-reduced-motion, jetons DS seuls. */}
        <PageHero
          animated
          eyebrow={<T text="CONTRIBUTE TO THE ATLAS" />}
          title={<HeroShimmerT text="把你的战场，交给下一位指挥官。" />}
          lead={<T text="提交地图与 Mod 说明，审核通过后收录到社区档案。" />}
        />
        <CreationSwitch active="maps" />
        <SubmissionForm
          initialAuthor={viewer?.displayName || ""}
          modSuggestions={await siteModNames()}
        />
      </main>
      <AtlasFooter />
    </>
  );
}
