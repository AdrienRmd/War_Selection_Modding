import { identity } from "@/lib/atlas-server";
import type { Metadata } from "next";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { makeT } from "@/lib/i18n/catalog";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { ReplayPortal } from "@/components/replay/replay-portal";
import { ReplayV2 } from "@/components/replay-v2/replay-v2";
import "../wsva.css"; // Vue classique (components/replay) — conservée jusqu'à l'intégration
import "./replay-v2.css"; // Fiche de combat (refonte M3) — classes rv-*, jetons --ds-*

export const dynamic = "force-dynamic";

type Params = { code?: string; p?: string; view?: string };

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Params>;
}): Promise<Metadata> {
  const base = await pageMetadata("replay");
  const params = await searchParams;
  const code = clean(params.code, 24);
  if (!code) return base;
  // Pages de partie / fiche : partageables (titre parlant) mais rendues côté
  // client depuis l'API officielle → non indexées, canonical /replay conservé.
  const t = makeT(await requestLocale());
  const player = clean(params.p, 60);
  const title = player
    ? `${t("replay.ui.sheet.region", { name: player })} · ${code}`
    : t("replay.ui.match.title", { code });
  return {
    ...base,
    title,
    robots: { index: false, follow: true },
    openGraph: { ...base.openGraph, title },
  };
}

/** Page /replay — refonte M3 : landing (recherche + replays récoltés en
 *  direct), vue de match notée, fiche de combat joueur (?code=X&p=pseudo).
 *  `?view=classic` conserve l'ancienne analyse (soumission, modération,
 *  transferts) jusqu'à ce que l'intégrateur retire components/replay. */
export default async function Replay({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const code = clean(params.code, 24);
  const player = clean(params.p, 60);
  if (params.view === "classic") {
    const { user } = await identity();
    return (
      <>
        <AtlasHeader />
        <main className="shell replay-page">
          <ReplayPortal initialCode={code.slice(0, 20)} signedIn={!!user} />
        </main>
        <AtlasFooter />
      </>
    );
  }
  return (
    <>
      <AtlasHeader />
      <main className="rv-page">
        <ReplayV2 initialCode={code || null} initialPlayer={player || null} />
      </main>
      <AtlasFooter />
    </>
  );
}
