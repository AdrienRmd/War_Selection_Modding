/** /admin/ingest — supervision de la récolte automatique (refonte M6).
 *  Accès : session + ADMIN_EMAILS (même garde que /admin). noindex ;
 *  /admin est déjà exclu par robots.txt. */
import type { Metadata } from "next";
import { requireChatGPTUser } from "@/app/chatgpt-auth";
import { AtlasFooter, AtlasHeader } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { isAdmin } from "@/lib/atlas-server";
import { makeT } from "@/lib/i18n/catalog";
import { requestLocale } from "@/lib/page-metadata";
import { IngestDashboard } from "./ingest-dashboard";
import type { IngestOverview } from "./ingest-lib";
import { loadIngestOverview } from "./ingest-server";
import "./ingest.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = makeT(await requestLocale());
  return {
    title: `${t("admin.ingest.title")} · WS ATLAS`,
    robots: { index: false, follow: false },
  };
}

export default async function AdminIngestPage() {
  const user = await requireChatGPTUser("/admin/ingest");
  const admin = isAdmin(user);
  let data: IngestOverview | null = null;
  if (admin) {
    try {
      data = await loadIngestOverview();
    } catch (e) {
      console.error("[admin-ingest] overview indisponible :", e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <>
      <AtlasHeader />
      <main className="shell ig-page">
        <header className="ig-head">
          <p className="ds-eyebrow">
            <Tk k="admin.ingest.eyebrow" />
          </p>
          <h1 className="ig-title">
            <Tk k="admin.ingest.title" />
          </h1>
          <p className="ig-intro">
            <Tk k="admin.ingest.intro" />
          </p>
        </header>
        {!admin ? (
          <div className="ds-card ig-panel">
            <p className="ig-text">
              <Tk k="admin.ingest.denied" />
            </p>
          </div>
        ) : data ? (
          <IngestDashboard data={data} />
        ) : (
          <div className="ds-card ig-panel" role="alert">
            <p className="ig-text">
              <Tk k="common.unavailable" />
            </p>
          </div>
        )}
      </main>
      <AtlasFooter />
    </>
  );
}
