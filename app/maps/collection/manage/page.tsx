import { requireChatGPTUser } from "@/app/chatgpt-auth";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { PageHero } from "@/components/pages-ds/page-hero";
import { Bilingual } from "@/components/i18n";
import { CollectedMaps } from "@/components/collected-maps";
import { collectedMaps } from "@/lib/collection-server";
import { isAdmin } from "@/lib/atlas-server";
import type { CollectedMap } from "@/lib/collection";
import "../../../pages-ds.css";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("mapsCollectionManage");
}
export default async function ManageCollection() {
  const user = await requireChatGPTUser("/maps/collection/manage");
  const admin = isAdmin(user);
  let items: CollectedMap[] | null = null;
  if (admin) {
    try {
      items = await collectedMaps(true);
    } catch {
      items = null;
    }
  }
  const content = !admin ? (
    <p className="notice error">
      <Bilingual
        zh="只有管理员可以维护收藏地图。"
        en="Only administrators can maintain saved-map records."
      />
    </p>
  ) : items === null ? (
    <p className="notice error">
      <Bilingual
        zh="收藏资料暂时无法读取，请稍后重试。"
        en="Saved-map records are unavailable. Please try again later."
      />
    </p>
  ) : (
    <CollectedMaps items={items} admin manage />
  );
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        <PageHero
          eyebrow={<Tk k="pages.archives.manageEyebrow" />}
          title={<Tk k="pages.archives.manageTitle" />}
          lead={<Tk k="pages.archives.manageLead" />}
        />
        {content}
      </main>
      <AtlasFooter />
    </>
  );
}
