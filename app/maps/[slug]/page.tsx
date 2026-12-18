import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";

import { T } from "@/components/i18n";
import { MapModsList } from "@/components/map-mods-list";
import Link from "@/components/site-link";
import { notFound } from "next/navigation";
import { collectionSeed } from "@/lib/collection";
import { collectedMap } from "@/lib/collection-server";
import { CollectedMapDetail } from "@/components/collected-map-detail";
import { ShareCode } from "@/components/share-code";
import { TestStatusPanel } from "@/components/map-test-status";
import { mapTestLabels, type MapTestState } from "@/lib/map-code";
import { ArrowLeft, Download, ShieldCheck, BadgeCheck } from "lucide-react";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { PageHero } from "@/components/pages-ds/page-hero";
import { bindings, publicMap, identity, type MapRecord } from "@/lib/atlas-server";
import { voteSummary } from "@/lib/votes";
import { canViewCreation, isPublicCreation } from "@/lib/visibility";
import { VoteButton } from "@/components/vote-button";
import { TeamFormatBadge } from "@/components/team-format-badge";
import { MapImageFigure } from "@/components/map-image-figure";
import { storedMapPackageKind } from "@/lib/map-files";
import "../../pages-ds.css";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return pageMetadata("mapsSlug", `/maps/${encodeURIComponent(slug)}`);
}
export default async function MapPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (collectionSeed(slug)) {
    const viewer = await identity();
    let item;
    try {
      item = await collectedMap(slug);
    } catch {
      return (
        <>
          <AtlasHeader />
          <main className="shell pg-page">
            <p className="notice error">
              <T text="收藏地图暂时无法读取，请稍后重试。" />
            </p>
          </main>
          <AtlasFooter />
        </>
      );
    }
    if (!item || (item.visibility === "hidden" && !viewer.admin)) notFound();
    // Mission likes (12/12/2026) : compteur + état du lecteur (2 requêtes,
    // tolérant aux pannes) pour le bloc « code de partage + vote ».
    const collectedVotes = await voteSummary("map", viewer.user?.userId ?? null, [slug]);
    return (
      <>
        <AtlasHeader />
        <main className="shell pg-page">
          <CollectedMapDetail
            map={item}
            admin={viewer.admin}
            signedIn={!!viewer.user}
            votes={collectedVotes.counts.get(slug) ?? 0}
            voted={collectedVotes.voted.has(slug)}
          />
        </main>
        <AtlasFooter />
      </>
    );
  }
  let record: MapRecord | null;
  try {
    record = await bindings()
      .DB.prepare("SELECT * FROM maps WHERE id = ? AND status = 'approved'")
      .bind(slug)
      .first<MapRecord>();
  } catch {
    return (
      <>
        <AtlasHeader />
        <main className="shell pg-page">
          <div className="notice error">
            <T text={"地图资料暂时无法加载，请稍后刷新。"} />
          </div>
        </main>
        <AtlasFooter />
      </>
    );
  }
  if (!record) notFound();
  const viewer = await identity();
  const viewerId = viewer.user?.userId ?? null;
  // 0024 — carte privée : 404 pour l'anonyme et les tiers (comme retirée),
  // visible par son propriétaire et l'admin, avec un bandeau explicite.
  if (!canViewCreation(record, { userId: viewerId, admin: viewer.admin })) notFound();
  const isPrivate = !isPublicCreation(record);
  const m = publicMap(record);
  // 0022 — compteur + état du lecteur (2 requêtes, tolérant aux pannes).
  const votes = await voteSummary("map", viewerId, [m.id]);
  // Bloc « code de partage + vote » (10/12/2026) : le vote quitte l'en-tête
  // et se place DANS l'encadré du code de partage, avec un libellé explicite.
  // Carte privée : pas de vote (l'API le refuse, cf. voteTarget).
  const voteRow = isPrivate ? null : (
    <div className="share-vote" data-testid="share-vote">
      <div className="share-vote-text">
        <strong>
          <Tk k="votes.shareVoteTitle" />
        </strong>
        <small>
          <Tk k={viewerId ? "votes.shareVoteHint" : "votes.shareVoteSignIn"} />
        </small>
      </div>
      <VoteButton
        type="map"
        id={m.id}
        count={votes.counts.get(m.id) ?? 0}
        voted={votes.voted.has(m.id)}
        signedIn={!!viewerId}
        own={!!viewerId && record.owner_id === viewerId}
        name={m.title}
        returnTo={`/maps/${m.id}`}
        showLabel
      />
    </div>
  );
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        <Link href="/" className="back-link">
          <ArrowLeft size={16} /> <T text={"返回地图档案"} />
        </Link>
        <PageHero
          eyebrow={<Tk k="pages.archives.mapEyebrow" vars={{ category: m.category }} localizeVars />}
          title={m.title}
          lead={m.summary}
        />
        {isPrivate && (
          <p className="notice" role="status" data-visibility="private">
            <Tk k="creations.privateBanner.map" />
          </p>
        )}
        {(viewer.admin || viewer.user?.userId === record.owner_id) && (
          <div className="editor-banner">
            <span>
              <T text={"这是你可以维护的地图档案。"} />
            </span>
            <Link href={`/maps/${m.id}/edit`} className="button primary">
              <T text={"编辑地图"} />
            </Link>
          </div>
        )}
        <div className="overview-grid">
          <article className="panel">
            <h2>
              <T text={"地图玩法与使用说明"} />
            </h2>
            <p className="preserve-text">
              <T text={m.description} />
            </p>
            {/* m15b — image de la carte en grand (ex-bannière sous le titre),
                entre la description et les mods requis. */}
            {m.has_cover && <MapImageFigure mapId={m.id} title={m.title} />}
            <h2 className="mt-8">
              <T text={"所需 Mod 与加载顺序"} />
            </h2>
            <MapModsList text={m.mods} empty="作者未填写额外 Mod。" />
          </article>
          <aside className="panel download-panel">
            <ShieldCheck size={27} />
            <h2>
              <T text={"社区审核已通过"} />
            </h2>
            {/* SB6 — badge de statut de test déclaré par l'auteur : visuel et
                libellés distincts du label admin de la collection éditoriale
                (collection-state) : classes map-test-badge dédiées. */}
            <div
              className={`map-test-badge state-${m.test_status || "untested"}`}
              data-testid="map-test-badge"
            >
              <strong>
                <T
                  text={
                    mapTestLabels[(m.test_status || "untested") as MapTestState]?.[0] ||
                    "待实测"
                  }
                />
              </strong>
              <small>
                <T
                  text={
                    m.test_set_by === "admin"
                      ? "测试状态 · 管理员已更新"
                      : "测试状态 · 由作者申报"
                  }
                />
                {m.test_updated_at && (
                  <>
                    {" · "}
                    <T text={m.test_updated_at.slice(0, 10)} />
                  </>
                )}
              </small>
            </div>
            {m.test_notes && (
              <p className="test-notes preserve-text">
                <T text={m.test_notes} />
              </p>
            )}
            <dl className="key-values">
              <div>
                <dt>
                  <T text={"作者"} />
                </dt>
                <dd className="map-author-line">
                  <T text={m.author} />
                  {/* SB7 — badge créateur vérifié : match exact auteur ↔ pseudo
                      du compte, instantané à l'écriture, jamais rétroactif. */}
                  {m.author_verified && (
                    <em className="verified-chip">
                      <BadgeCheck size={13} /> <T text={"创作者已验证"} />
                    </em>
                  )}
                </dd>
              </div>
              {m.game_version.trim() && (
                <div>
                  <dt>
                    <T text={"测试版本"} />
                  </dt>
                  <dd>
                    <T text={m.game_version} />
                  </dd>
                </div>
              )}
              <div>
                <dt>
                  <T text={"玩家数量"} />
                </dt>
                <dd>
                  <T text={m.players} /> <T text={"人"} />
                  {m.team_format && (
                    <>
                      {" "}
                      <TeamFormatBadge format={m.team_format} />
                    </>
                  )}
                </dd>
              </div>
              {/* 0036 (m25) — population libre (« 185% »), assainie par publicMap. */}
              {m.population && (
                <div data-map-population="">
                  <dt>
                    <Tk k="submit.population.detail" />
                  </dt>
                  <dd>{m.population}</dd>
                </div>
              )}
              {m.has_file && (
                <div>
                  <dt>
                    <T text={"文件大小"} />
                  </dt>
                  <dd>
                    <T text={(m.file_size / 1024 / 1024).toFixed(2)} /> MB
                  </dd>
                </div>
              )}
              <div>
                <dt>
                  <T text={"审核日期"} />
                </dt>
                <dd>
                  <T text={m.reviewed_at?.slice(0, 10)} />
                </dd>
              </div>
            </dl>
            {/* SB5 — parcours code-only : le code est l'accès principal,
                copie en un clic ; le ZIP n'existe pas forcément. */}
            {m.map_code ? (
              <ShareCode code={m.map_code}>{voteRow}</ShareCode>
            ) : (
              voteRow && <div className="share-code-box share-vote-only">{voteRow}</div>
            )}
            {m.has_file ? (
              <a className="button primary" href={`/api/atlas/files/${m.id}`}>
                <Download size={18} />{" "}
                <T
                  text={
                    storedMapPackageKind(record.file_key, record.file_name) === "png"
                      ? "下载地图 PNG 文件"
                      : "下载地图 ZIP 包"
                  }
                />
              </a>
            ) : (
              <p className="caption">
                <T text={"该地图未提供 ZIP 包，请使用游戏内分享码。"} />
              </p>
            )}
            {m.has_file && (
              <p className="checksum">
                <T text="SHA-256:" /> <T text={m.sha256} />
              </p>
            )}
            <p className="caption">
              <T text={"审核不等于官方认证或自动病毒扫描。请自行扫描文件并备份游戏内容。"} />
            </p>
          </aside>
        </div>
        {(viewer.admin || viewer.user?.userId === record.owner_id) && (
          <TestStatusPanel
            mapId={m.id}
            initial={{
              test_status: m.test_status,
              test_notes: m.test_notes,
              revision: record.revision,
              game_version: m.game_version,
            }}
          />
        )}
      </main>
      <AtlasFooter />
    </>
  );
}
