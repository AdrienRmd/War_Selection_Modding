import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { XP_VERSION } from "@/lib/replay/xp";
import { XpExplainView } from "./xp-view";
import "../_ranking/ranking.css";

// SEO 10/12 : title/description/canonical/OG depuis le registre
// lib/page-titles (clé playersXp → xp.page.metaTitle + xp.page.lead), même
// source que la resynchro client du LocaleProvider.
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("playersXp");
}

/** /players/xp — « Comment fonctionne l'XP » (10/12/2026) : formule exacte
 *  v{XP_VERSION}, bornes, échelle complète des 22 grades et seuils, garde
 *  pseudo partagé, note « XP observée ». Page statique (aucune lecture D1). */
export default function XpExplainPage() {
  return (
    <>
      <AtlasHeader />
      <main className="shell pl-page">
        <XpExplainView version={XP_VERSION} />
      </main>
      <AtlasFooter />
    </>
  );
}
