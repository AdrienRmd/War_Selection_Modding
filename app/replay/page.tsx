import { identity } from "@/lib/atlas-server";
import type { Metadata } from "next";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { makeT } from "@/lib/i18n/catalog";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { ReplayPortal } from "@/components/replay/replay-portal";
import { ReplayV2 } from "@/components/replay-v2/replay-v2";
import { normalizeReplayCode, REPLAY_API_BASE } from "@/lib/replay";
import "../wsva.css"; // Vue classique (components/replay) — conservée jusqu'à l'intégration
import "./replay-v2.css"; // Fiche de combat (refonte M3) — classes rv-*, jetons --ds-*
import "./replay-m12.css"; // En-tête de partie + podium MVP (M12)
import "./replay-v2-impact.css"; // m13 : contributions, événements décisifs, journal des recherches
import "./replay-xp.css"; // XP gagnées dans la partie (10/12/2026)

export const dynamic = "force-dynamic";

type Params = { code?: string; p?: string; view?: string };

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Revue M8 P2 — préchargement du replay pendant le parse HTML : le fetch
 *  vers l'API officielle part avant le téléchargement du JS (au lieu
 *  d'attendre hydratation + effet). Repris une fois par data.ts
 *  (window.__wsrp, même code). Le code est normalisé ([A-Za-z0-9]{11})
 *  et sérialisé en JSON : aucune donnée libre dans le script. */
function ReplayPrefetch({ code }: { code: string }) {
  const url = JSON.stringify(`${REPLAY_API_BASE}${code}`);
  const js =
    `window.__wsrp={c:${JSON.stringify(code)},p:fetch(${url})` +
    `.then(function(r){return r.ok?r.json():{__http:r.status}})` +
    `.catch(function(){return{__net:1}})};`;
  return (
    <>
      <link rel="preconnect" href="https://games-api.warselect.io" crossOrigin="anonymous" />
      {/* Préchargement déclaratif de l'appel API : part dès le <head>, alors
          que le script inline attend les feuilles de style qui le précèdent
          (fetch() réutilise la réponse préchargée : une seule requête). */}
      <link rel="preload" href={`${REPLAY_API_BASE}${code}`} as="fetch" crossOrigin="anonymous" />
      {/* P3 : contexte de jeu et ids legacy téléchargés en parallèle de
          l'API (repris par fetch() depuis le cache de préchargement). */}
      <link rel="preload" href="/wus-data/content/context.json" as="fetch" crossOrigin="anonymous" />
      <link rel="preload" href="/legacy-ids.json" as="fetch" crossOrigin="anonymous" />
      <script dangerouslySetInnerHTML={{ __html: js }} />
    </>
  );
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Params>;
}): Promise<Metadata> {
  const params = await searchParams;
  const code = clean(params.code, 24);
  if (!code) return pageMetadata("replay");
  // SEO 16/12 : /replay/<code> (rewrite next.config → ?code=) est l'URL
  // canonique d'une partie, JAMAIS la forme query (bloquée par robots.txt).
  // Vue match nue au code canonique = indexable (déclarée par
  // /sitemap-replays-<n>.xml) ; fiche joueur (?p=), vue classique, saisie
  // non normalisée (rep-…, badge de mode) ou code invalide : noindex,follow.
  const normalized = normalizeReplayCode(code);
  const base = await pageMetadata("replay", normalized ? `/replay/${normalized}` : undefined);
  const t = makeT(await requestLocale());
  const player = clean(params.p, 60);
  const shown = normalized ?? code;
  const title = player
    ? `${t("replay.ui.sheet.region", { name: player })} · ${shown}`
    : t("replay.ui.match.title", { code: shown });
  const indexable = normalized === code && !player && params.view === undefined;
  return {
    ...base,
    title,
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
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
  const prefetch = code ? normalizeReplayCode(code) : null;
  return (
    <>
      {prefetch ? <ReplayPrefetch code={prefetch} /> : null}
      <AtlasHeader />
      <main className="rv-page">
        <ReplayV2 initialCode={code || null} initialPlayer={player || null} />
      </main>
      <AtlasFooter />
    </>
  );
}
