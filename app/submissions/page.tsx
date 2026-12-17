import { requireChatGPTUser } from "@/app/chatgpt-auth";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { PageHero } from "@/components/pages-ds/page-hero";
import { CreatorBioEditor } from "@/components/creator-bio-editor";
import { MyCreations } from "@/components/my-creations";
import { ReplayModeration } from "@/components/replay/replay-moderation";
import { CreationTabs } from "@/components/creation-tabs";
// Briques partagées du poste de modération (miniatures, puces de statut,
// insignes) : règles non portées par .adm-desk uniquement — sans effet sur
// le reste de la page. Mise en page propre à l'auteur : creations.css.
import "../pages-ds.css";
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
      <main className="shell mc-page">
        {/* m12-ui (17/12/2026) : en-tête unifié via le catalogue typé
            (creations.page.*, zh/fr/en) au lieu du chinois codé en dur ;
            bloc « Ma présentation » visible seulement si l'auteur a un
            profil créateur publié (GET /api/creators/me = 200). */}
        <PageHero
          eyebrow={<Tk k="creations.page.eyebrow" />}
          title={<Tk k="creations.page.title" />}
          lead={<Tk k="creations.page.lead" />}
        />
        <CreatorBioEditor />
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
