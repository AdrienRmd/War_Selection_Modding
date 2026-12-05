import { requireChatGPTUser } from "@/app/chatgpt-auth";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { PageHero } from "@/components/pages-ds/page-hero";
import { T } from "@/components/i18n";
import { ModEditor } from "@/components/mod-editor";
import { identity } from "@/lib/atlas-server";
import { publicMod, rawMod } from "@/lib/mod-server";
import type { ModEntry } from "@/lib/mod-types";
import "../../../pages-ds.css";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("modsSlugEdit");
}

export default async function EditMod({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireChatGPTUser(`/mods/${encodeURIComponent(slug)}/edit`);
  const { admin } = await identity();
  let entry: ModEntry | undefined;
  let failed = false;
  try {
    const record = await rawMod(slug);
    // Authorize the raw record before serializing any private entry or feedback.
    if (record && (admin || record.owner_id === user.userId)) entry = publicMod(record, true);
  } catch {
    failed = true;
  }
  const content = failed ? (
    <p className="notice error">
      <T text="暂时无法加载编辑内容，请稍后重试。" />
    </p>
  ) : entry ? (
    <ModEditor initial={entry} admin={admin} />
  ) : (
    <p className="notice error">
      <T text="没有可编辑的 Mod，或你没有此作品的编辑权限。" />
    </p>
  );
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        <PageHero
          eyebrow={<Tk k="pages.mods.editEyebrow" />}
          title={<Tk k="pages.mods.editTitle" />}
          lead={<Tk k="pages.mods.editLead" />}
        />
        {content}
      </main>
      <AtlasFooter />
    </>
  );
}
