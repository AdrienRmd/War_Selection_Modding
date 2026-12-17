import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import { PageHero } from "@/components/pages-ds/page-hero";
import { HeroShimmerT } from "@/components/pages-ds/hero-shimmer-t";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { ModdingTreeBrowser } from "@/components/modding-tree";
import homeRaw from "@/lib/modding-home.json";
import { moddingMeta, type ModdingHome } from "@/lib/modding";
import "../pages-ds.css";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("modding");
}
export default async function Modding({
  searchParams,
}: {
  searchParams: Promise<{ path?: string }>;
}) {
  const params = await searchParams;
  // Les clés du jeu sont [A-Za-z0-9_-] jointes par des points : on épure et
  // borne l'entrée pour ne jamais propager d'URL hostile dans le fil d'Ariane.
  const initialPath =
    typeof params.path === "string"
      ? params.path
          .replace(/[^A-Za-z0-9_.-]/g, "")
          .replace(/\.+/g, ".")
          .replace(/^\.|\.$/g, "")
          .slice(0, 512)
      : "";
  return (
    <>
      <AtlasHeader />
      <main className="shell">
        {/* m16b-visuals (17/12/2026) — famille visuelle unique des grandes
            sections (référence /createurs) : PageHero animé (décor « relevé
            cartographique ») + titre à balayage ; textes inchangés (<T>). */}
        <PageHero
          animated
          eyebrow={<T text="WAR SELECTION / MODDING ARCHIVE" />}
          title={<HeroShimmerT text="参数档案" />}
          lead={<T text="浏览游戏参数树：按节点展开数值、字符串与函数签名，支持路径搜索与深链；数据来自公开导出，只读。" />}
        />
        <ModdingTreeBrowser
          home={homeRaw as ModdingHome}
          meta={moddingMeta}
          initialPath={initialPath}
        />
      </main>
      <AtlasFooter />
    </>
  );
}
