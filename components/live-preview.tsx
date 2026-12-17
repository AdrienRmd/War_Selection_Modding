"use client";
/** Chantier F — aperçu visuel LIVE du rendu final (création/soumission).
 *
 * Réutilise les COMPOSANTS PUBLICS de la fiche (MapModsList, ShareCode,
 * UsageBadge) et les MÊMES classes que les pages publiques (overview-grid,
 * download-panel, key-values, mod-title-row, mod-detail-grid… — feuilles
 * globales déjà chargées) : ce que l'auteur voit dans l'aperçu est ce que le
 * joueur verra sur la fiche, avec les valeurs du formulaire en direct.
 *
 * Cadre `LivePreview` : bouton « Aperçu » repliable (mobile-friendly),
 * ouvert par défaut ; contenu = `<MapPreviewCard/>` (carte) ou
 * `<ModPreviewCard/>` (mod). Sobre, DS : aucune nouvelle couleur. */
import { TeamFormatBadge } from "@/components/team-format-badge";
import { useId, useState, type ReactNode } from "react";
import { BadgeCheck, ChevronDown, Eye, Layers3 } from "lucide-react";
import { ContentText, T, useBilingual, useI18n } from "@/components/i18n";
import { MapModsList } from "@/components/map-mods-list";
import { ShareCode } from "@/components/share-code";
import { UsageBadge } from "@/components/mod-library";
import { modKindLabel, type ModBody } from "@/lib/mod-types";

/** Valeurs du formulaire de carte, lues en direct (champs natifs + états). */
export interface MapDraft {
  title: string;
  author: string;
  category: string;
  summary: string;
  description: string;
  gameVersion: string;
  players: string;
  mods: string;
  coverUrl: string;
  mapCode: string;
  /** 0034 — format des équipes déjà validé (« 6vs6 ») ; absent/null ⇒ rien. */
  teamFormat?: string | null;
  /** m24 — auteur saisi = pseudo du compte (même règle que le serveur) :
   *  badge « 创作者已验证 » dans l'aperçu. Absent ⇒ pas de badge. */
  authorVerified?: boolean;
}

/** m24 — fondu discret quand une valeur change : la clé = la valeur, le
 *  nœud est remonté et rejoue `.lp-swap` (CSS, coupé sous reduced-motion /
 *  data-motion="off"). Texte identique dans le DOM (pas d'enveloppe visible). */
function Swap({ value, children }: { value: string; children: ReactNode }) {
  return (
    <span key={value} className="lp-swap">
      {children}
    </span>
  );
}

export function LivePreview({
  children,
  defaultOpen = true,
}: {
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return (
    <section className="live-preview panel" data-open={open || undefined}>
      <button
        type="button"
        className="live-preview-toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
      >
        <Eye size={16} aria-hidden="true" />
        <span className="live-preview-dot" aria-hidden="true" />
        <T text={"实时预览"} />
        <span className="live-preview-note">
          <T text={"提交前的最终效果。"} />
        </span>
        <ChevronDown size={16} aria-hidden="true" className="live-preview-chevron" />
      </button>
      {open && (
        <div className="live-preview-body" id={bodyId}>
          {children}
        </div>
      )}
    </section>
  );
}

/** Aperçu d'une fiche de carte : structure de /maps/[slug] (hero + cover +
 * overview-grid : description + mods requis d'un côté, méta + code de
 * partage de l'autre). Champs vides → libellés d'attente, jamais de bloc
 * vide. */
export function MapPreviewCard({ draft }: { draft: MapDraft }) {
  const { t } = useI18n();
  const title = draft.title.trim() || t("（未命名地图）");
  return (
    <div className="live-map-card">
      <div className="live-preview-hero">
        <p className="live-preview-eyebrow">
          <Swap value={draft.category}>{t(draft.category)}</Swap>
        </p>
        <h3 className="live-preview-title">
          <Swap value={title}>{title}</Swap>
        </h3>
        {draft.summary.trim() && (
          <p className="live-preview-lead">
            <Swap value={draft.summary}>{draft.summary}</Swap>
          </p>
        )}
      </div>
      {draft.coverUrl && (
        <img key={draft.coverUrl} className="public-map-cover" src={draft.coverUrl} alt={title} />
      )}
      <div className="overview-grid">
        <article className="panel live-preview-panel">
          <h2>
            <T text={"地图玩法与使用说明"} />
          </h2>
          <p className="preserve-text live-preview-text">
            {draft.description.trim() || t("（尚未填写说明）")}
          </p>
          <h2 className="mt-8">
            <T text={"所需 Mod 与加载顺序"} />
          </h2>
          <MapModsList text={draft.mods} empty="作者未填写额外 Mod。" />
        </article>
        <aside className="panel download-panel live-preview-panel">
          <dl className="key-values">
            <div>
              <dt>
                <T text={"作者"} />
              </dt>
              <dd className="map-author-line">
                <Swap value={draft.author}>{draft.author.trim() || t("（未署名）")}</Swap>
                {draft.authorVerified && (
                  <em
                    className="verified-chip live-verified"
                    title={t("创作者已验证：署名与账号一致。")}
                  >
                    <BadgeCheck size={13} aria-hidden="true" /> <T text={"创作者已验证"} />
                  </em>
                )}
              </dd>
            </div>
            {draft.gameVersion.trim() && (
              <div>
                <dt>
                  <T text={"测试版本"} />
                </dt>
                <dd>{draft.gameVersion}</dd>
              </div>
            )}
            <div>
              <dt>
                <T text={"玩家数量"} />
              </dt>
              <dd>
                <T text={draft.players || "—"} /> <T text={"人"} />{" "}
                <TeamFormatBadge format={draft.teamFormat} />
              </dd>
            </div>
          </dl>
          {draft.mapCode.trim() ? (
            <ShareCode code={draft.mapCode.trim()} />
          ) : (
            <p className="caption">
              <T text={"尚未填写游戏内分享码。"} />
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Aperçu d'une fiche de mod : structure de /mods/[slug] (ModDetail) en
 * lecture seule — même title-row (emblème, type, badge d'usage, auteur),
 * mêmes sections, mêmes lignes de codes mod-… ; sans boutons d'action. */
export function ModPreviewCard({
  data,
  kindCustom = "",
  origin = "community",
  codeRequired = false,
}: {
  data: ModBody;
  /** 0028 — type libre (kind = "other"), affiché tel quel. */
  kindCustom?: string;
  origin?: string;
  /** 11/12/2026 — code obligatoire au formulaire : aperçu vide = rappel. */
  codeRequired?: boolean;
}) {
  const { locale, t } = useI18n(),
    l = useBilingual();
  const kind = modKindLabel(data.kind, kindCustom, (p) => (locale === "zh" ? p[0] : t(p[1])));
  // Libellés d'attente : TOUJOURS via le dictionnaire (t), jamais via
  // ContentText — pickContent renverrait le littéral chinois passé en `en`
  // hors locale zh (cause du « （未命名 Mod） » brut en français).
  const title = data.title.trim(),
    summary = data.summary.trim();
  const sections: Array<[string, string, string]> = [
    [l("这个 Mod 做什么？", "What does this mod do?"), data.description, data.description_en],
    [
      l("安装、依赖与加载顺序", "Installation, dependencies & load order"),
      data.instructions,
      data.instructions_en,
    ],
    [
      l("兼容性与测试边界", "Compatibility & testing limits"),
      data.compatibility,
      data.compatibility_en,
    ],
  ];
  const codeLines = data.mod_code
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    <div className="live-mod-card">
      <div className="mod-title-row">
        <div className="mod-emblem">
          <Layers3 size={34} />
        </div>
        <div>
          <p className="eyebrow">
            {kind} / {origin.toUpperCase()}
          </p>
          <h3 className="live-preview-title">
            <Swap value={title + "\u0000" + data.title_en}>
              {title ? <ContentText zh={title} en={data.title_en.trim()} /> : t("（未命名 Mod）")}
            </Swap>
          </h3>
          <UsageBadge value={data.usage_status} />
          <p className="mod-source">
            {l("作者 / 署名", "Author / attribution")}:{" "}
            {data.author.trim() || l("（未署名）", "(no author)")}
          </p>
        </div>
      </div>
      <div className="mod-detail-grid">
        <article className="panel live-preview-panel">
          <p className="live-preview-lead">
            {summary ? (
              <ContentText zh={summary} en={data.summary_en.trim()} />
            ) : (
              t("（尚未填写介绍）")
            )}
          </p>
          {sections
            .filter(([, z, e]) => z.trim() || e.trim())
            .map(([title, z, e]) => (
              <section key={title} className="mod-detail-copy">
                <h2>{title}</h2>
                <p>
                  <ContentText zh={z} en={e} />
                </p>
              </section>
            ))}
        </article>
        <aside className="detail-aside">
          <section className="panel live-preview-panel">
            <p className="eyebrow">
              <T text="LOADOUT / ACCESS" />
            </p>
            <h2>{l("Mod 码", "Mod codes")}</h2>
            {codeLines.length ? (
              <div className="mod-code-list">
                {codeLines.map((line, i) => {
                  const code = line.match(/mod-[A-Za-z0-9]+/)?.[0] || "";
                  return (
                    <div className="mod-code-line" key={i}>
                      <small>
                        {line.replace(code, "").replace(/[:：]\s*$/, "") ||
                          l("游戏内加载", "In-game loading")}
                      </small>
                      <code>{code}</code>
                    </div>
                  );
                })}
              </div>
            ) : codeRequired ? (
              <p className="caption">
                {l("尚未填写 Mod 码（必填）。", "No mod code entered yet (required).")}
              </p>
            ) : (
              <p>
                {l(
                  "暂未提供发布码。请查看源代码或安装说明；不要猜测代码。",
                  "No published code supplied. See the source or installation instructions.",
                )}
              </p>
            )}
            {data.game_version.trim() && (
              <p className="bilingual-note">
                {l("版本说明", "Version note")}: {data.game_version}
              </p>
            )}
            {data.license.trim() && (
              <p className="bilingual-note">
                {l("许可", "License")}: {data.license}
              </p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
