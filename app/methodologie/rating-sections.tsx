"use client";
/** Sections « note de match S+ → E » de /methodologie (mission
 *  lane-methodologie, 11/12/2026). Les seuils et poids affichés sont LUS
 *  dans le code (lib/replay/rating.ts : GRADE_THRESHOLDS,
 *  PERCENTILE_GRADE_THRESHOLDS, AXIS_METRICS, RATING_GRADES) — jamais
 *  recopiés à la main ; seul le texte explicatif vit dans le catalogue
 *  (section methodology.*). Composant client : les nombres suivent la
 *  locale active sans rechargement. */
import { T, useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { formattersFor } from "@/lib/intl-cache";
import {
  GRADE_THRESHOLDS,
  PERCENTILE_GRADE_THRESHOLDS,
  RATING_AXES,
  type RatingGrade,
} from "@/lib/replay/rating";

/** Clé de catalogue d'une lettre (« S+ » n'est pas un nom de clé valide). */
const gradeKey = (g: RatingGrade): string => (g === "S+" ? "sPlus" : g.toLowerCase());

/** Répartition observée lors de la calibration M14 (commentaire de
 *  GRADE_THRESHOLDS, lib/replay/rating.ts : 290 joueurs / 20 parties big,
 *  2026-12). Valeurs en % — documentaires, pas un calcul. */
const OBSERVED_SHARE: Readonly<Record<RatingGrade, readonly [number, number]>> = {
  "S+": [2, 7],
  S: [12, 12],
  A: [14, 14],
  B: [20, 23],
  C: [19, 23],
  D: [18, 18],
  E: [8, 11],
};

function useNum() {
  const { locale } = useI18n();
  return formattersFor(locale).one;
}

/* ── Charpente de lecture (refonte lisibilité m-methodo, 12/12/2026) ──
 *  Trois parties numérotées ; chaque section = eyebrow (partie) + titre +
 *  intro courte, l'essentiel visible, la mécanique fine repliée dans un
 *  <details> « Détail technique ». Aucun texte retiré : tout reste
 *  accessible, seulement replié. */

export type MethodPartId = "rating" | "replay" | "ladder";
const PARTS: ReadonlyArray<[MethodPartId, CatalogKey]> = [
  ["rating", "methodology.parts.rating"],
  ["replay", "methodology.parts.replay"],
  ["ladder", "methodology.parts.ladder"],
];
const partNumber = (part: MethodPartId) =>
  String(PARTS.findIndex(([p]) => p === part) + 1).padStart(2, "0");

/** En-tête de partie (numéro + titre) ; les sections suivent en enfants. */
export function MethodPart({ part, children }: { part: MethodPartId; children: React.ReactNode }) {
  const t = useT();
  const key = PARTS.find(([p]) => p === part)![1];
  return (
    <div className="methodology-part" aria-labelledby={`part-${part}-title`}>
      <div className="methodology-part-head">
        <span className="methodology-part-num" aria-hidden="true">
          {partNumber(part)}
        </span>
        <h2 id={`part-${part}-title`} className="methodology-part-title">
          {t(key)}
        </h2>
      </div>
      {children}
    </div>
  );
}

/** Bloc repliable « Détail technique » (natif, accessible au clavier). */
export function MethodDetails({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <details className="methodology-details">
      <summary>{t("methodology.ui.details")}</summary>
      <div className="methodology-details-body">{children}</div>
    </details>
  );
}

/** Section : eyebrow (nom de la partie) / titre / intro / corps / détail replié. */
export function MethodSection({
  id,
  part,
  title,
  lead,
  details,
  children,
}: {
  id: string;
  part: MethodPartId;
  title: React.ReactNode;
  lead?: React.ReactNode;
  details?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const t = useT();
  const key = PARTS.find(([p]) => p === part)![1];
  return (
    <section id={id} className="methodology-section" aria-labelledby={`${id}-title`}>
      <p className="ds-eyebrow methodology-eyebrow">
        {partNumber(part)} · {t(key)}
      </p>
      <h3 id={`${id}-title`}>{title}</h3>
      {lead ? <p className="methodology-intro">{lead}</p> : null}
      {children}
      {details ? <MethodDetails>{details}</MethodDetails> : null}
    </section>
  );
}

function Section({
  id,
  part = "rating",
  heading,
  lead,
  details,
  children,
}: {
  id: string;
  part?: MethodPartId;
  heading: CatalogKey;
  lead?: CatalogKey;
  details?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const t = useT();
  return (
    <MethodSection
      id={id}
      part={part}
      title={t(heading)}
      lead={lead ? t(lead) : undefined}
      details={details}
    >
      {children}
    </MethodSection>
  );
}

/** Sommaire groupé par partie (ancres = METHOD_ANCHORS de
 *  components/method-link.tsx, + sections replay historiques). */
export function MethodToc() {
  const t = useT();
  const groups: Array<[MethodPartId, Array<[string, CatalogKey | string]>]> = [
    [
      "rating",
      [
        ["rating", "methodology.toc.rating"],
        ["grades", "methodology.toc.grades"],
        ["dna", "methodology.toc.dna"],
        ["percentiles", "methodology.toc.percentiles"],
        ["metric-grades", "methodology.toc.metricGrades"],
        ["exploits", "methodology.toc.exploits"],
        ["limits", "methodology.toc.limits"],
      ],
    ],
    [
      "replay",
      [
        // Titres des sections historiques (dictionnaire <T>, clé = source zh).
        ["mvp", "MVP 分数与 MVP 称号"],
        ["medals", "奖章（10 种 · 金/银/木）"],
        ["army", "methodology.toc.army"],
        ["kd", "K/D、生产 / 歼灭 / 损失"],
        ["population", "人口曲线（估算）"],
        ["power", "力量对比与胜率（近似模型）"],
      ],
    ],
    [
      "ladder",
      [
        ["ladder", "methodology.toc.ladder"],
        ["xp", "methodology.toc.xp"],
        ["counters", "methodology.toc.counters"],
      ],
    ],
  ];
  return (
    <nav className="methodology-toc" aria-labelledby="methodology-toc-title">
      <p id="methodology-toc-title" className="methodology-toc-title">
        {t("methodology.toc.title")}
      </p>
      <div className="methodology-toc-groups">
        {groups.map(([part, items]) => (
          <div key={part} className="methodology-toc-group">
            <p className="methodology-toc-part">
              <span className="methodology-toc-num">{partNumber(part)}</span>
              {t(PARTS.find(([p]) => p === part)![1])}
            </p>
            <ol>
              {items.map(([id, key]) => (
                <li key={id}>
                  <a href={`#${id}`}>
                    {key.startsWith("methodology.") ? t(key as CatalogKey) : <T text={key} />}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </nav>
  );
}

/** « En bref » : trois cartes côte à côte (note / points / XP). */
export function SummarySection() {
  const t = useT();
  const cards: Array<[string, CatalogKey, CatalogKey]> = [
    ["rating", "methodology.toc.rating", "methodology.summary.rating"],
    ["ladder", "methodology.toc.ladder", "methodology.summary.points"],
    ["xp", "methodology.toc.xp", "methodology.summary.xp"],
  ];
  return (
    <section id="summary" className="methodology-summary" aria-labelledby="summary-title">
      <h2 id="summary-title" className="methodology-summary-title">
        {t("methodology.summary.title")}
      </h2>
      <p className="methodology-intro">{t("methodology.summary.lead")}</p>
      <ul className="methodology-cards">
        {cards.map(([anchor, title, body]) => (
          <li key={anchor} className="methodology-card">
            <a className="methodology-card-title" href={`#${anchor}`}>
              {t(title)}
            </a>
            <p>{t(body)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RatingSection() {
  const t = useT();
  const steps: Array<[CatalogKey, CatalogKey]> = [
    ["methodology.rating.step1Title", "methodology.rating.step1Body"],
    ["methodology.rating.step2Title", "methodology.rating.step2Body"],
    ["methodology.rating.step3Title", "methodology.rating.step3Body"],
    ["methodology.rating.step4Title", "methodology.rating.step4Body"],
    ["methodology.rating.step5Title", "methodology.rating.step5Body"],
  ];
  return (
    <Section
      id="rating"
      heading="methodology.rating.title"
      lead="methodology.rating.lead"
      details={
        <ul className="methodology-list">
          <li>{t("methodology.rating.potm")}</li>
          <li>{t("methodology.rating.noRating")}</li>
          <li>{t("methodology.rating.stored")}</li>
        </ul>
      }
    >
      <ol className="methodology-steps">
        {steps.map(([dt, dd]) => (
          <li key={dt}>
            <p className="methodology-step-title">{t(dt)}</p>
            <p className="methodology-step-body">{t(dd)}</p>
          </li>
        ))}
      </ol>
      <div className="methodology-example">
        <p className="methodology-example-title">{t("methodology.rating.exampleTitle")}</p>
        <ul className="methodology-list">
          <li>{t("methodology.rating.example1")}</li>
          <li>{t("methodology.rating.example2")}</li>
          <li>{t("methodology.rating.example3")}</li>
        </ul>
      </div>
    </Section>
  );
}

export function GradesSection() {
  const t = useT();
  const one = useNum();
  const pct = (a: number, b: number) => (a === b ? `${a} %` : `${a}–${b} %`);
  return (
    <Section
      id="grades"
      heading="methodology.grades.title"
      lead="methodology.grades.lead"
      details={
        <>
          <p>{t("methodology.grades.calibration")}</p>
          <table className="methodology-table methodology-grades">
            <thead>
              <tr>
                <th scope="col">{t("methodology.grades.colGrade")}</th>
                <th scope="col">{t("methodology.grades.colShare")}</th>
              </tr>
            </thead>
            <tbody>
              {GRADE_THRESHOLDS.map(([grade]) => {
                const [lo, hi] = OBSERVED_SHARE[grade];
                return (
                  <tr key={grade}>
                    <td>
                      <span className="ds-grade" data-grade={grade}>
                        {grade}
                      </span>
                    </td>
                    <td className="cell-mono">{pct(lo, hi)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      }
    >
      <table className="methodology-table methodology-grades">
        <thead>
          <tr>
            <th scope="col">{t("methodology.grades.colGrade")}</th>
            <th scope="col">{t("methodology.grades.colRange")}</th>
            <th scope="col">{t("methodology.grades.colMeaning")}</th>
          </tr>
        </thead>
        <tbody>
          {GRADE_THRESHOLDS.map(([grade, min], i) => {
            const upper = i === 0 ? null : GRADE_THRESHOLDS[i - 1][1] - 0.1;
            const range = upper === null ? `≥ ${one(min)}` : `${one(min)} – ${one(upper)}`;
            return (
              <tr key={grade}>
                <td>
                  <span className="ds-grade" data-grade={grade}>
                    {grade}
                  </span>
                </td>
                <td className="cell-mono">{range}</td>
                <td>{t(`methodology.grades.${gradeKey(grade)}` as CatalogKey)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Section>
  );
}

/** ADN : une carte par axe (nom + recette pondérée) au lieu d'un tableau. */
export function DnaSection() {
  const t = useT();
  return (
    <Section id="dna" heading="methodology.dna.title" lead="methodology.dna.lead">
      <dl className="methodology-axes">
        {RATING_AXES.map((axis) => (
          <div key={axis} className="methodology-axis">
            <dt>{t(`replay.axes.${axis}` as CatalogKey)}</dt>
            <dd>{t(`methodology.dna.${axis}` as CatalogKey)}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function PercentilesSection() {
  const t = useT();
  return (
    <Section
      id="percentiles"
      heading="methodology.percentiles.title"
      details={
        <ul className="methodology-list">
          <li>{t("methodology.percentiles.minN")}</li>
          <li>{t("methodology.percentiles.saturated")}</li>
        </ul>
      }
    >
      <ul className="methodology-list">
        <li>{t("methodology.percentiles.global")}</li>
        <li>{t("methodology.percentiles.within")}</li>
        <li>{t("methodology.percentiles.blend")}</li>
      </ul>
    </Section>
  );
}

export function MetricGradesSection() {
  const t = useT();
  return (
    <Section
      id="metric-grades"
      heading="methodology.metricGrades.title"
      lead="methodology.metricGrades.lead"
      details={<p>{t("methodology.metricGrades.within")}</p>}
    >
      <table className="methodology-table methodology-grades">
        <thead>
          <tr>
            <th scope="col">{t("methodology.metricGrades.colGrade")}</th>
            <th scope="col">{t("methodology.metricGrades.colPercentile")}</th>
            <th scope="col">{t("methodology.metricGrades.colMeaning")}</th>
          </tr>
        </thead>
        <tbody>
          {PERCENTILE_GRADE_THRESHOLDS.map(([grade, min], i) => (
            <tr key={grade}>
              <td>
                <span className="ds-grade" data-grade={grade}>
                  {grade}
                </span>
              </td>
              <td className="cell-mono">
                {i === PERCENTILE_GRADE_THRESHOLDS.length - 1
                  ? `< ${PERCENTILE_GRADE_THRESHOLDS[i - 1][1]}`
                  : `≥ ${min}`}
              </td>
              <td>{t(`methodology.metricGrades.${gradeKey(grade)}` as CatalogKey)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="methodology-note">{t("methodology.metricGrades.zero")}</p>
    </Section>
  );
}

export function ExploitsSection() {
  const t = useT();
  return (
    <Section
      id="exploits"
      heading="methodology.exploits.title"
      lead="methodology.exploits.lead"
      details={
        <ul className="methodology-list">
          <li>{t("methodology.exploits.rule1")}</li>
          <li>{t("methodology.exploits.rule2")}</li>
          <li>{t("methodology.exploits.rule3")}</li>
        </ul>
      }
    />
  );
}

/** Complément catalogue de la section « armée » (texte historique au-dessus). */
export function ArmyNote() {
  const t = useT();
  return <p>{t("methodology.army.body")}</p>;
}

/** Complément catalogue de la section « classement ». */
export function LadderNotes() {
  const t = useT();
  return (
    <ul className="methodology-list">
      <li>{t("methodology.ladder.rating")}</li>
      <li>{t("methodology.ladder.top")}</li>
    </ul>
  );
}

export function XpSection() {
  const t = useT();
  return (
    <Section
      id="xp"
      part="ladder"
      heading="methodology.xp.title"
      details={<p>{t("methodology.xp.formula")}</p>}
    >
      <ul className="methodology-list">
        <li>{t("methodology.xp.factors")}</li>
        <li>{t("methodology.xp.ranks")}</li>
      </ul>
      <p>
        <a className="name-link" href="/players/xp">
          {t("methodology.xp.more")}
        </a>
      </p>
    </Section>
  );
}

/** Compteurs de l'accueil : grille de trois définitions courtes (les
 *  départs avant la fin, 4e carte, relèvent du hint de la carte). */
export function CountersSection() {
  const t = useT();
  const items: CatalogKey[] = [
    "methodology.counters.replays",
    "methodology.counters.players",
    "methodology.counters.games",
  ];
  return (
    <Section id="counters" part="ladder" heading="methodology.counters.title">
      <ul className="methodology-list methodology-list--grid">
        {items.map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ul>
    </Section>
  );
}

export function LimitsSection() {
  const t = useT();
  return (
    <Section id="limits" heading="methodology.limits.title">
      <ul className="methodology-list">
        <li>{t("methodology.limits.kills")}</li>
        <li>{t("methodology.limits.counts")}</li>
      </ul>
    </Section>
  );
}
