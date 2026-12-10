import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import type { Metadata } from "next";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { makeT } from "@/lib/i18n/catalog";
import { XP_VERSION } from "@/lib/replay/xp";
import { XpExplainView } from "./xp-view";
import "../_ranking/ranking.css";

export async function generateMetadata(): Promise<Metadata> {
  const base = await pageMetadata("players", "/players/xp");
  const t = makeT(await requestLocale());
  const title = `${t("xp.page.title")} | WS ATLAS`;
  return {
    ...base,
    title,
    description: t("xp.page.lead"),
    openGraph: { ...base.openGraph, title, description: t("xp.page.lead") },
  };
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
