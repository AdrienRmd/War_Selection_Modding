import type { Metadata } from "next";
import { AtlasFooter, AtlasHeader } from "@/components/atlas-shell";
import { makeT } from "@/lib/i18n/catalog";
import { requestLocale } from "@/lib/page-metadata";
import { ChartsDemo } from "./charts-demo";
import "./charts-dev.css";

/** /dev/charts — vitrine du kit graphique SVG natif (refonte M2).
 *  Hors index : noindex, nofollow ; absente du sitemap. */
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = makeT(await requestLocale());
  return {
    title: t("charts.dev.title"),
    robots: { index: false, follow: false, nocache: true },
    alternates: { canonical: null },
  };
}

export default async function DevChartsPage() {
  return (
    <>
      <AtlasHeader />
      <main className="chd-main">
        <ChartsDemo />
      </main>
      <AtlasFooter />
    </>
  );
}
