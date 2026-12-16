import { T } from "@/components/i18n";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { requireChatGPTUser } from "@/app/chatgpt-auth";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { PageHero } from "@/components/pages-ds/page-hero";
import { MapEditor } from "@/components/map-editor";
import { CollectedMapEditor } from "@/components/collected-map-editor";
import { collectionSeed, type CollectedMap } from "@/lib/collection";
import { collectedMap } from "@/lib/collection-server";
import { bindings, isAdmin, publicMap, type MapRecord } from "@/lib/atlas-server";
import { getFeaturedMap } from "@/lib/featured-server";
import type { EditableMap } from "@/lib/map-content";
import { siteModNames } from "@/lib/mod-server";
import { notFound } from "next/navigation";
import { STALINGRAD_FEATURE_PUBLIC } from "@/lib/catalog-exposure";
import "../../../pages-ds.css";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("mapsSlugEdit");
}
export default async function EditMap({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <EditorContent slug={slug} />;
}
async function EditorContent({ slug }: { slug: string }) {
  // Fiche Stalingrad retirée du site (16/12/2026) : 404 avant même l'auth.
  // Les ids « map-… » de l'archive crawlée tombent dans la branche D1
  // (collectionSeed → undefined) → avis « aucune carte modifiable ».
  if (slug === "stalingrad" && !STALINGRAD_FEATURE_PUBLIC) notFound();
  const user = await requireChatGPTUser(`/maps/${encodeURIComponent(slug)}/edit`);
  const admin = isAdmin(user);
  type Editor =
    | { view: "collection"; item: CollectedMap }
    | { view: "map"; initial: EditableMap; modSuggestions: string[] }
    | { view: "notice"; text: string };
  let editor: Editor;
  try {
    if (collectionSeed(slug)) {
      const item = admin ? await collectedMap(slug) : null;
      editor = item
        ? { view: "collection", item }
        : { view: "notice", text: "只有管理员可以维护收藏地图。" };
    } else if (slug === "stalingrad") {
      editor = admin
        ? { view: "map", initial: await getFeaturedMap(), modSuggestions: await siteModNames() }
        : { view: "notice", text: "只有管理员可以编辑此精选档案。" };
    } else {
      const m = await bindings()
        .DB.prepare("SELECT * FROM maps WHERE id = ?")
        .bind(slug)
        .first<MapRecord>();
      editor =
        m && (admin || m.owner_id === user.userId)
          ? {
              view: "map",
              initial: { ...publicMap(m), revision: m.revision, status: m.status, has_file: true },
              modSuggestions: await siteModNames(),
            }
          : { view: "notice", text: "没有可编辑的地图，或你没有此地图的编辑权限。" };
    }
  } catch {
    editor = { view: "notice", text: "暂时无法加载编辑内容，请稍后重试。" };
  }
  const content =
    editor.view === "collection" ? (
      <CollectedMapEditor initial={editor.item} />
    ) : editor.view === "map" ? (
      <MapEditor initial={editor.initial} modSuggestions={editor.modSuggestions} />
    ) : (
      <p className="notice error">
        <T text={editor.text} />
      </p>
    );
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        <PageHero
          eyebrow={<Tk k="pages.archives.editEyebrow" />}
          title={<Tk k="pages.archives.editTitle" />}
          lead={<Tk k="pages.archives.editLead" />}
        />
        <T text={content} />
      </main>
      <AtlasFooter />
    </>
  );
}
