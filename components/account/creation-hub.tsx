import { Fragment } from "react";
import { ArrowRight, Layers, Sparkles, Upload } from "lucide-react";
import Link from "@/components/site-link";
import { AccountSectionHead } from "@/components/account/section-head";
import { T } from "@/components/i18n";
import { Tk } from "@/components/i18n-catalog";
import type { CreationCounts } from "@/lib/account-server";

// Section « mes créations » du hub /account (SB3). Rendu 100 % serveur : les
// compteurs viennent de lib/account-server.ts (mêmes requêtes que les API
// /api/atlas/submissions et /api/mods/submissions), aucun état client.

// Statuts dans l'ordre d'affichage ; libellés zh = clés i18n existantes du
// tableau de bord des soumissions (aucune nouvelle terminologie).
const STATUS_LABELS: ReadonlyArray<[string, string]> = [
  ["pending", "待审核"],
  ["approved", "已发布"],
  ["rejected", "需修改 / 下架"],
  ["withdrawn", "已撤回"],
];

type TypeCounts = { counts: Record<string, number>; privateCount: number };

function sum(counts: Record<string, number>): number {
  let total = 0;
  for (const value of Object.values(counts)) total += value;
  return total;
}

/** Cellule de compteur : zéro estompé (état vide lisible sans bruit). */
function Count({ value }: { value: number }) {
  return (
    <td className="hub-num" data-zero={value === 0 ? "true" : undefined}>
      {value}
    </td>
  );
}

// Refonte 10/12/2026 (présentation seule) : tableau de bord compact —
// une ligne par statut, cartes et mods côte à côte (vraie <table>, lisible
// au lecteur d'écran et sans débordement sur mobile). « Privé » est rendu
// comme sous-ligne de « Publié » (c'en est un sous-ensemble, 0024).
export function CreationHub({ counts }: { counts: CreationCounts }) {
  const maps: TypeCounts = { counts: counts.maps, privateCount: counts.private.maps };
  const mods: TypeCounts = { counts: counts.mods, privateCount: counts.private.mods };
  const mapTotal = sum(counts.maps);
  const modTotal = sum(counts.mods);
  const total = mapTotal + modTotal;
  return (
    <section
      className="panel account-section creation-hub"
      aria-labelledby="account-creations-title"
    >
      <AccountSectionHead
        id="account-creations-title"
        icon={<Layers size={18} />}
        title="我的创作"
        text="你的地图与 Mod 的当前审核状态一览。"
      />
      <div className="hub-table-wrap">
        <table className="hub-table" data-empty={total === 0 ? "true" : undefined}>
          <caption className="ds-sr-only">
            <T text="按审核状态统计的地图与 Mod" />
          </caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="ds-sr-only">
                  <T text="状态" />
                </span>
              </th>
              <th scope="col">
                <span className="hub-type-name">
                  <T text="地图" />
                </span>
                <span className="hub-total">{mapTotal}</span>
              </th>
              <th scope="col">
                <span className="hub-type-name">
                  <T text="Mod" />
                </span>
                <span className="hub-total">{modTotal}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {STATUS_LABELS.map(([status, label]) => (
              <Fragment key={status}>
                <tr data-status={status}>
                  <th scope="row">
                    <span className="hub-dot" aria-hidden="true" />
                    <T text={label} />
                  </th>
                  <Count value={maps.counts[status] || 0} />
                  <Count value={mods.counts[status] || 0} />
                </tr>
                {/* 0024 — sous-ensemble des publiées rendu privé par l'auteur. */}
                {status === "approved" && (
                  <tr data-status="private" className="hub-subrow">
                    <th scope="row">
                      <span className="hub-dot" aria-hidden="true" />
                      <Tk k="creations.hub.private" />
                    </th>
                    <Count value={maps.privateCount} />
                    <Count value={mods.privateCount} />
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {total === 0 && (
        <p className="hub-empty">
          <Sparkles size={16} aria-hidden="true" />
          <T text="还没有创作记录，点击“提交地图”开始第一次投稿。" />
        </p>
      )}
      <div className="hub-actions">
        <Link className="button primary" href="/submit">
          <Upload size={16} aria-hidden="true" />
          <T text="提交地图" />
        </Link>
        <Link className="button" href="/submit/mod">
          <Upload size={16} aria-hidden="true" />
          <T text="提交 Mod" />
        </Link>
        <Link className="button hub-actions-view" href="/submissions">
          <T text="查看我的创作" />
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
