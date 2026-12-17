import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import { PageHero } from "@/components/pages-ds/page-hero";
import { HeroShimmerT } from "@/components/pages-ds/hero-shimmer-t";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { UnitsBrowser } from "@/components/units-browser";
import { normalizeUnitDeepLink, unitsIndex } from "@/lib/units";
import "../pages-ds.css";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("units");
}
export default async function Units({
  searchParams,
}: {
  searchParams: Promise<{ unit?: string }>;
}) {
  // Lien profond /units?unit=<id> : la fiche enrichie (données embarquées,
  // libellés officiels localisés via le cookie de langue) est rendue côté
  // serveur — le HTML initial contient déjà coûts, travaux et nation/âge.
  // Formats acceptés : id court (« 1/depot », celui des liens du site) et id
  // long du dataset (« WarSelection/1/depot »), normalisé vers le court.
  const params = await searchParams;
  const initialUnitId = normalizeUnitDeepLink(params.unit);
  return (
    <>
      <AtlasHeader />
      <main className="shell">
        {/* m16b-visuals (17/12/2026) — famille visuelle unique des grandes
            sections (référence /createurs) : PageHero animé (décor « relevé
            cartographique ») + titre à balayage ; textes inchangés (<T>). */}
        <PageHero
          animated
          eyebrow={<T text="WAR SELECTION / UNIT ARCHIVE" />}
          title={<HeroShimmerT text="单位档案" />}
          lead={<T text="按时代浏览游戏单位，查看原始数值、武器与图片；数据来自公开导出。" />}
        />
        <UnitsBrowser index={unitsIndex} initialUnitId={initialUnitId} />
      </main>
      <AtlasFooter />
    </>
  );
}
