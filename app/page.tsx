import { LocalizedImage } from "@/components/localized-media";

import { T } from "@/components/i18n";
import Link from "@/components/site-link";
import {
  ArrowUpRight,
  Crosshair,
  Layers3,
  Map,
  Users,
  SlidersHorizontal,
  ChevronRight,
} from "lucide-react";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { CommunityMaps } from "@/components/community-maps";
import { CollectedMaps } from "@/components/collected-maps";
import { CreatorsBanner } from "@/components/creators-banner";
import { collectedMaps } from "@/lib/collection-server";
import { identity } from "@/lib/atlas-server";
import type { CollectedMap } from "@/lib/collection";
import { getFeaturedMap } from "@/lib/featured-server";
import { stalingradDefault } from "@/lib/map-content";
import { unitsIndex } from "@/lib/units";
import { researchesIndex } from "@/lib/researches";
import { moddingMeta } from "@/lib/modding";
import { exploreStats, pickSampleUnits } from "@/lib/explore";
import { requestLocale } from "@/lib/page-metadata";
import { GameExplore } from "@/components/game-explore";
import { readSteamLive } from "@/lib/steam-server";
import { SteamLiveHeroCounter, SteamLiveProvider } from "@/components/steam-live";
export const dynamic = "force-dynamic";
export default async function Home() {
  let collection: CollectedMap[] = [],
    collectionUnavailable = false;
  const viewer = await identity();
  try {
    collection = await collectedMaps();
  } catch {
    collectionUnavailable = true;
  }
  let m = stalingradDefault,
    unavailable = false;
  try {
    m = await getFeaturedMap();
  } catch {
    unavailable = true;
  }
  // Vitrine « Explorer le jeu » (V3-P1) : compteurs RÉELS des sections,
  // dérivés des index embarqués côté serveur (jamais codés en dur) et
  // mini-vignettes d'unités déterministes, localisées dans la locale de la
  // requête. Seules ces données minuscules partent vers le client — jamais
  // un index complet.
  const locale = await requestLocale();
  const stats = exploreStats({
    units: unitsIndex.units,
    researches: researchesIndex.researches,
    parameterNodes: moddingMeta.pathCount,
  });
  const samples = pickSampleUnits(unitsIndex.units, locale);
  // Joueurs Steam en direct (D1, échantillons du collecteur) : valeur SSR
  // initiale des pastilles hero + Explorer (un seul polling partagé via
  // SteamLiveProvider) ; null si indisponible → masquées.
  const steamLive = await readSteamLive();
  return (
    <>
      <AtlasHeader />
      <SteamLiveProvider initial={steamLive}>
      <main>
        {/* Hero pleine largeur : décor du jeu (variant WebP + repli PNG),
            compteurs RÉELS des archives — jamais codés en dur. */}
        <section className="hero-home">
          <picture>
            <source
              media="(max-width: 700px)"
              srcSet="/stalingrad-art-mobile.webp"
              type="image/webp"
            />
            <source srcSet="/stalingrad-art.webp" type="image/webp" />
            <img
              src="/stalingrad-art.png"
              alt=""
              width={1774}
              height={887}
              fetchPriority="high"
              role="presentation"
            />
          </picture>
          <div className="hero-home-content">
            <p className="eyebrow">
              <T text="WAR SELECTION / FIELD ARCHIVE" />
            </p>
            {/* Premier plan : joueurs Steam en direct (grille hero : colonne
                droite sur desktop, sous l'eyebrow en mobile). */}
            <SteamLiveHeroCounter />
            <h1>
              <T text={"选择你的"} />
              <em>
                <T text={"下一场战役。"} />
              </em>
            </h1>
            <p className="hero-home-sub">
              <T text={"地图归地图，规则归规则。创作者在这里开始。"} />
            </p>
            <div className="hero-home-actions">
              <Link href="/workbench" className="button primary">
                <SlidersHorizontal size={18} /> <T text={"打开 Mod 工作台"} />
              </Link>
              <Link href="/units" className="button">
                <Crosshair size={18} /> <T text={"浏览单位档案"} />
              </Link>
            </div>
            <dl className="hero-home-stats">
              <div>
                <dt>
                  <T text="单位档案" />
                </dt>
                <dd>{stats.unitsCount}</dd>
              </div>
              <div>
                <dt>
                  <T text="科技档案" />
                </dt>
                <dd>{stats.researchesCount}</dd>
              </div>
              <div>
                <dt>
                  <T text="参数档案" />
                </dt>
                <dd>{stats.parameterNodes}</dd>
              </div>
              <div>
                <dt>
                  <T text="地图档案" />
                </dt>
                <dd>{collection.length}</dd>
              </div>
            </dl>
          </div>
        </section>
        <div className="shell">
          <CreatorsBanner />
          {unavailable && (
            <p className="notice error">
              <T text={"最新精选资料暂时不可读，以下显示初始档案。"} />
            </p>
          )}
          <section className="command-feature">
            <Link href="/maps/stalingrad" className="command-art" aria-label={`查看${m.title}`}>
              <LocalizedImage
                src={m.has_cover ? "/api/featured?asset=cover" : "/stalingrad-art.webp"}
                alt={m.has_cover ? `${m.title}的作者封面` : "斯大林格勒历史氛围插画"}
                width={1774}
                height={887}
                loading="lazy"
              />
              <span className="tag">
                <T text={"精选战场 / MAP 001"} />
              </span>
              <div className="command-art-title">
                <p>
                  <T text="THE VOLGA FRONT · 1942" />
                </p>
                <h2>
                  <T text={m.title} />
                </h2>
                <span>
                  <T text="STALINGRAD" /> <ArrowUpRight size={32} />
                </span>
              </div>
              <small>
                <T text={m.has_cover ? "作者上传封面" : "AI 历史氛围插画 · 非游戏截图"} />
              </small>
            </Link>
            <div className="command-brief">
              <p className="eyebrow">
                <T text="MISSION BRIEF" />
              </p>
              <h2>
                <T text={"伏尔加河畔，"} />
                <br />
                <T text={"每一寸土地都算数。"} />
              </h2>
              <p>
                <T text={m.summary} />
              </p>
              <dl>
                <div>
                  <dt>
                    <Users size={17} /> <T text={"玩家"} />
                  </dt>
                  <dd>
                    <T text={m.players} /> <T text={"人"} />
                  </dd>
                </div>
                <div>
                  <dt>
                    <Map size={17} /> <T text={"战场"} />
                  </dt>
                  <dd>
                    <T text={m.category} />
                  </dd>
                </div>
                <div>
                  <dt>
                    <T text={"作者"} />
                  </dt>
                  <dd>
                    <T text={m.author} />
                  </dd>
                </div>
                <div>
                  <dt>
                    <T text={"地图包"} />
                  </dt>
                  <dd>
                    <T text={m.has_file ? "已提供" : "待作者上传"} />
                  </dd>
                </div>
              </dl>
              <Link href="/maps/stalingrad" className="button primary">
                <T text={"查看地图档案"} /> <ArrowUpRight size={18} />
              </Link>
            </div>
          </section>
          <GameExplore
            stats={stats}
            samples={samples}
            researchIcons={researchesIndex.researches.slice(0, 4).map((r) => r.image)}
            steamLive={steamLive}
          />
          <div className="portal-grid">
            <Link href="/mods" className="portal-card">
              <Layers3 size={30} />
              <div>
                <p className="eyebrow">
                  <T text="LIBRARY / 01" />
                </p>
                <h2>
                  <T text={"Mod 资料库"} />
                </h2>
                <p>
                  <T text={"独立查阅功能、状态与兼容边界。"} />
                </p>
              </div>
              <ChevronRight size={22} />
            </Link>
            <Link href="/workbench" className="portal-card">
              <SlidersHorizontal size={30} />
              <div>
                <p className="eyebrow">
                  <T text="WORKSHOP / 02" />
                </p>
                <h2>
                  <T text={"你的规则，你来写。"} />
                </h2>
                <p>
                  <T text={"选择基础单位，调整数值，导出 Lua。"} />
                </p>
              </div>
              <ChevronRight size={22} />
            </Link>
          </div>
          {collectionUnavailable ? (
            <p className="notice error">
              <T text="收藏地图暂时无法读取，请稍后重试。" />
            </p>
          ) : (
            <CollectedMaps items={collection} admin={viewer.admin} />
          )}
          <CommunityMaps />
        </div>
      </main>
      </SteamLiveProvider>
      <AtlasFooter />
          {/* SEO 08/11 — données structurées schema.org : WebSite + WebApplication. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: "WS ATLAS — War Selection Stats",
            alternateName: "WS ATLAS",
            url: "https://stats.warselection.fr",
            inLanguage: "fr",
          }),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebApplication",
            name: "WS ATLAS — War Selection Stats",
            url: "https://stats.warselection.fr",
            applicationCategory: "GameApplication",
            operatingSystem: "Web",
            description:
              "Stats, unités, cartes, mods et analyse de replay pour War Selection.",
            inLanguage: "fr",
          }),
        }}
      />
</>
  );
}
