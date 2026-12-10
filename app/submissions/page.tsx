import { requireChatGPTUser } from "@/app/chatgpt-auth";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { AtlasHeader, AtlasFooter, PageTitle } from "@/components/atlas-shell";
import { MyCreations } from "@/components/my-creations";
import { ReplayModeration } from "@/components/replay/replay-moderation";
import { CreationTabs } from "@/components/creation-tabs";
// Briques partagées du poste de modération (miniatures, puces de statut,
// insignes) : règles non portées par .adm-desk uniquement — sans effet sur
// le reste de la page. Mise en page propre à l'auteur : creations.css.
import "../admin/admin.css";
import "./creations.css";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("submissions");
}
// « Mes créations » (refonte 10/12/2026) : EXCLUSIVEMENT les créations du
// compte connecté, quel que soit son rôle. La modération globale et la
// curation (carte vedette, créateurs) vivent sur /admin.
export default async function Submissions() {
  await requireChatGPTUser("/submissions");
  return (
    <>
      <AtlasHeader />
      <main className="shell">
        <PageTitle
          eyebrow="YOUR CONTRIBUTIONS"
          title="我的创作"
          text="管理地图与 Mod、编辑资料和发布码、查看审核意见。"
        />
        <CreationTabs
          maps={<MyCreations kind="map" />}
          mods={<MyCreations kind="mod" />}
          replays={<ReplayModeration />}
        />
      </main>
      <AtlasFooter />
    </>
  );
}
