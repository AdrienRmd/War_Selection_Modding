import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { PageHero } from "@/components/pages-ds/page-hero";
import { HeroShimmerTk } from "@/components/pages-ds/hero-shimmer-t";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { ModLibrary } from "@/components/mod-library";
import { InstallGuide } from "@/components/install-guide";
import { listMods } from "@/lib/mod-server";
import { identity } from "@/lib/atlas-server";
import Link from "@/components/site-link";
import { Layers3 } from "lucide-react";
import "../pages-ds.css";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("mods");
}
export default async function Mods() {
  const { user, admin } = await identity();
  const entries = await listMods(user?.userId, admin);
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        {/* m16b-visuals (17/12/2026) : bibliothèque = grande section, même
            famille que /createurs et /maps (décor + titre à balayage). */}
        <PageHero
          animated
          eyebrow={<Tk k="pages.mods.eyebrow" />}
          title={<HeroShimmerTk k="pages.mods.title" />}
          lead={<Tk k="pages.mods.lead" />}
        />
        <InstallGuide page="mods" />
        {entries.length ? (
          <ModLibrary entries={entries} signedIn={!!user} />
        ) : (
          /* Nettoyage 16/12/2026 (lib/catalog-exposure.ts) : les mods
             éditoriaux du code ne sont plus exposés ; tant qu'aucun mod
             communautaire n'est publié, état vide traduit au lieu du
             catalogue filtrable vide. Classes existantes, aucun style neuf. */
          <div className="empty-surface" data-testid="mods-empty">
            <Layers3 size={30} aria-hidden="true" />
            <h2>
              <Tk k="pages.mods.emptyTitle" />
            </h2>
            <p>
              <Tk k="pages.mods.emptyBody" />
            </p>
            <Link className="button primary" href="/submit/mod">
              <Tk k="pages.mods.emptyCta" />
            </Link>
          </div>
        )}
      </main>
      <AtlasFooter />
    </>
  );
}
