import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import { PageHero } from "@/components/pages-ds/page-hero";
import { HeroShimmerT } from "@/components/pages-ds/hero-shimmer-t";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { ResearchesBrowser } from "@/components/researches-browser";
import { researchesIndex } from "@/lib/researches";
import "../pages-ds.css";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("researches");
}
export default async function Researches({
  searchParams,
}: {
  searchParams: Promise<{ research?: string }>;
}) {
  const params = await searchParams;
  const requested = Number(params.research);
  const initialGameId = Number.isInteger(requested) ? requested : null;
  return (
    <>
      <AtlasHeader />
      <main className="shell">
        {/* m16b-visuals (17/12/2026) — famille visuelle unique des grandes
            sections (référence /createurs) : PageHero animé (décor « relevé
            cartographique ») + titre à balayage ; textes inchangés (<T>). */}
        <PageHero
          animated
          eyebrow={<T text="WAR SELECTION / RESEARCH ARCHIVE" />}
          title={<HeroShimmerT text="科技档案" />}
          lead={<T text="浏览全部研究，按类型筛选，查看官方名称、描述与关联单位；数据来自公开导出。" />}
        />
        <ResearchesBrowser index={researchesIndex} initialGameId={initialGameId} />
      </main>
      <AtlasFooter />
    </>
  );
}
