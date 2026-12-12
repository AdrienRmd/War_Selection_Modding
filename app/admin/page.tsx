import { requireChatGPTUser } from "@/app/chatgpt-auth";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { isAdmin, isModerator } from "@/lib/atlas-server";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { SubmissionDashboard } from "@/components/submission-dashboard";
import { MapCapturesModeration } from "@/components/map-captures-moderation";
import { CreatorFeatured } from "@/components/creator-featured";
import { CreatorsModeration } from "@/components/creators-moderation";
import { FeedbackModeration } from "@/components/feedback-moderation";
import { AnnouncementsAdmin } from "@/components/announcements-admin";
import { ModDashboard } from "@/components/mod-dashboard";
import { ReplayModeration } from "@/components/replay/replay-moderation";
import { CreationTabs } from "@/components/creation-tabs";
import { DeskEmpty, DeskHeader, DeskSection } from "@/components/admin/desk";
import { Tk } from "@/components/i18n-catalog";
import "./admin.css";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("admin");
}
/* Refonte présentation 09/12/2026 : en-tête illustré, une section par flux,
   onglet « créateurs » dédié. Composants, gardes serveur et routes API
   inchangés (requireChatGPTUser + isAdmin ci-dessous, revérifiés par l'API).
   0031 — rôles : administration/fondateur ⇒ poste complet (inchangé) ;
   modérateur ⇒ UNIQUEMENT la revue des cartes et des mods (dashboards en
   mode reviewOnly, aucune autre section rendue ; les routes API des autres
   flux restent admin ⇒ 403) ; membre ⇒ refus. */
export default async function Admin() {
  const user = await requireChatGPTUser("/admin");
  const admin = isAdmin(user);
  const moderator = !admin && isModerator(user);
  return (
    <>
      <AtlasHeader />
      <main className="shell adm-desk">
        <DeskHeader access={admin ? "admin" : moderator ? "moderator" : "none"} />
        {moderator ? (
          <CreationTabs
            maps={
              <DeskSection id="maps" kind="map">
                <SubmissionDashboard admin reviewOnly />
              </DeskSection>
            }
            mods={
              <DeskSection id="mods" kind="mod">
                <ModDashboard admin reviewOnly />
              </DeskSection>
            }
          />
        ) : admin ? (
          <CreationTabs
            maps={
              <>
                <DeskSection id="maps" kind="map">
                  <SubmissionDashboard admin />
                </DeskSection>
                <DeskSection id="captures" kind="map">
                  <MapCapturesModeration />
                </DeskSection>
                <DeskSection id="curation" kind="map">
                  <CreatorFeatured />
                </DeskSection>
              </>
            }
            mods={
              <DeskSection id="mods" kind="mod">
                <ModDashboard admin />
              </DeskSection>
            }
            replays={
              <DeskSection id="replays" kind="replay">
                <ReplayModeration admin />
              </DeskSection>
            }
            creators={
              <DeskSection id="creators" kind="creator">
                <CreatorsModeration />
              </DeskSection>
            }
            feedback={
              <DeskSection id="feedback" kind="feedback">
                <FeedbackModeration />
              </DeskSection>
            }
            announcements={
              <DeskSection id="announcements" kind="feedback">
                <AnnouncementsAdmin />
              </DeskSection>
            }
          />
        ) : (
          <DeskEmpty kind="creator" title={<Tk k="admin.desk.denied" />} />
        )}
      </main>
      <AtlasFooter />
    </>
  );
}
