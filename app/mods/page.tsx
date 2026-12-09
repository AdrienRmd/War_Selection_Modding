import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { PageHero } from "@/components/pages-ds/page-hero";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { ModLibrary } from "@/components/mod-library";
import { InstallGuide } from "@/components/install-guide";
import { listMods } from "@/lib/mod-server";
import { identity } from "@/lib/atlas-server";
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
        <PageHero
          eyebrow={<Tk k="pages.mods.eyebrow" />}
          title={<Tk k="pages.mods.title" />}
          lead={<Tk k="pages.mods.lead" />}
        />
        <InstallGuide page="mods" />
        <ModLibrary entries={entries} signedIn={!!user} />
      </main>
      <AtlasFooter />
    </>
  );
}
