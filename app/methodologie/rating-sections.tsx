"use client";
/** Sections « note de match S+ → E » de /methodologie (mission
 *  lane-methodologie, 11/12/2026). Les seuils et poids affichés sont LUS
 *  dans le code (lib/replay/rating.ts : GRADE_THRESHOLDS,
 *  PERCENTILE_GRADE_THRESHOLDS, AXIS_METRICS, RATING_GRADES) — jamais
 *  recopiés à la main ; seul le texte explicatif vit dans le catalogue
 *  (section methodology.*). Composant client : les nombres suivent la
 *  locale active sans rechargement. */
import { useI18n } from "@/components/i18n";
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

function Section({ id, heading, children }: { id: string; heading: CatalogKey; children: React.ReactNode }) {
  const t = useT();
  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{t(heading)}</h2>
      {children}
    </section>
  );
}

/** Sommaire (ancres = METHOD_ANCHORS de components/method-link.tsx). */
export function MethodToc() {
  const t = useT();
  const items: Array<[string, CatalogKey]> = [
    ["summary", "methodology.toc.summary"],
    ["rating", "methodology.toc.rating"],
    ["grades", "methodology.toc.grades"],
    ["dna", "methodology.toc.dna"],
    ["percentiles", "methodology.toc.percentiles"],
    ["metric-grades", "methodology.toc.metricGrades"],
    ["exploits", "methodology.toc.exploits"],
    ["army", "methodology.toc.army"],
    ["ladder", "methodology.toc.ladder"],
    ["xp", "methodology.toc.xp"],
    ["counters", "methodology.toc.counters"],
    ["limits", "methodology.toc.limits"],
  ];
  return (
    <nav className="methodology-toc" aria-labelledby="methodology-toc-title">
      <p id="methodology-toc-title" className="methodology-toc-title">
        {t("methodology.toc.title")}
      </p>
      <ol>
        {items.map(([id, key]) => (
          <li key={id}>
            <a href={`#${id}`}>{t(key)}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function SummarySection() {
  const t = useT();
  return (
    <Section id="summary" heading="methodology.summary.title">
      <p>{t("methodology.summary.lead")}</p>
      <ul>
        <li>{t("methodology.summary.rating")}</li>
        <li>{t("methodology.summary.points")}</li>
        <li>{t("methodology.summary.xp")}</li>
      </ul>
    </Section>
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
    <Section id="rating" heading="methodology.rating.title">
      <p>{t("methodology.rating.lead")}</p>
      <dl className="methodology-dl">
        {steps.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{t(dt)}</dt>
            <dd>{t(dd)}</dd>
          </div>
        ))}
      </dl>
      <div className="methodology-example">
        <p className="methodology-example-title">{t("methodology.rating.exampleTitle")}</p>
        <ul>
          <li>{t("methodology.rating.example1")}</li>
          <li>{t("methodology.rating.example2")}</li>
          <li>{t("methodology.rating.example3")}</li>
        </ul>
      </div>
      <ul>
        <li>{t("methodology.rating.potm")}</li>
        <li>{t("methodology.rating.noRating")}</li>
        <li>{t("methodology.rating.stored")}</li>
      </ul>
    </Section>
  );
}

export function GradesSection() {
  const t = useT();
  const one = useNum();
  const pct = (a: number, b: number) => (a === b ? `${a} %` : `${a}–${b} %`);
  return (
    <Section id="grades" heading="methodology.grades.title">
      <p>{t("methodology.grades.lead")}</p>
      <table className="methodology-table methodology-grades">
        <thead>
          <tr>
            <th scope="col">{t("methodology.grades.colGrade")}</th>
            <th scope="col">{t("methodology.grades.colRange")}</th>
            <th scope="col">{t("methodology.grades.colShare")}</th>
            <th scope="col">{t("methodology.grades.colMeaning")}</th>
          </tr>
        </thead>
        <tbody>
          {GRADE_THRESHOLDS.map(([grade, min], i) => {
            const upper = i === 0 ? null : GRADE_THRESHOLDS[i - 1][1] - 0.1;
            const range = upper === null ? `≥ ${one(min)}` : `${one(min)} – ${one(upper)}`;
            const [lo, hi] = OBSERVED_SHARE[grade];
            return (
              <tr key={grade}>
                <td>
                  <span className="ds-grade" data-grade={grade}>
                    {grade}
                  </span>
                </td>
                <td className="cell-mono">{range}</td>
                <td className="cell-mono">{pct(lo, hi)}</td>
                <td>{t(`methodology.grades.${gradeKey(grade)}` as CatalogKey)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="label-text">{t("methodology.grades.calibration")}</p>
    </Section>
  );
}

export function DnaSection() {
  const t = useT();
  return (
    <Section id="dna" heading="methodology.dna.title">
      <p>{t("methodology.dna.lead")}</p>
      <table className="methodology-table">
        <thead>
          <tr>
            <th scope="col">{t("methodology.dna.colAxis")}</th>
            <th scope="col">{t("methodology.dna.colRecipe")}</th>
          </tr>
        </thead>
        <tbody>
          {RATING_AXES.map((axis) => (
            <tr key={axis}>
              <td>{t(`replay.axes.${axis}` as CatalogKey)}</td>
              <td>{t(`methodology.dna.${axis}` as CatalogKey)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

export function PercentilesSection() {
  const t = useT();
  return (
    <Section id="percentiles" heading="methodology.percentiles.title">
      <ul>
        <li>{t("methodology.percentiles.global")}</li>
        <li>{t("methodology.percentiles.minN")}</li>
        <li>{t("methodology.percentiles.within")}</li>
        <li>{t("methodology.percentiles.blend")}</li>
        <li>{t("methodology.percentiles.saturated")}</li>
      </ul>
    </Section>
  );
}

export function MetricGradesSection() {
  const t = useT();
  return (
    <Section id="metric-grades" heading="methodology.metricGrades.title">
      <p>{t("methodology.metricGrades.lead")}</p>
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
      <ul>
        <li>{t("methodology.metricGrades.zero")}</li>
        <li>{t("methodology.metricGrades.within")}</li>
      </ul>
    </Section>
  );
}

export function ExploitsSection() {
  const t = useT();
  return (
    <Section id="exploits" heading="methodology.exploits.title">
      <p>{t("methodology.exploits.lead")}</p>
      <ul>
        <li>{t("methodology.exploits.rule1")}</li>
        <li>{t("methodology.exploits.rule2")}</li>
        <li>{t("methodology.exploits.rule3")}</li>
      </ul>
    </Section>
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
    <ul>
      <li>{t("methodology.ladder.rating")}</li>
      <li>{t("methodology.ladder.top")}</li>
    </ul>
  );
}

export function XpSection() {
  const t = useT();
  return (
    <Section id="xp" heading="methodology.xp.title">
      <ul>
        <li>{t("methodology.xp.formula")}</li>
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

export function CountersSection() {
  const t = useT();
  return (
    <Section id="counters" heading="methodology.counters.title">
      <ul>
        <li>{t("methodology.counters.replays")}</li>
        <li>{t("methodology.counters.players")}</li>
        <li>{t("methodology.counters.games")}</li>
        <li>{t("methodology.counters.hours")}</li>
      </ul>
    </Section>
  );
}

export function LimitsSection() {
  const t = useT();
  return (
    <Section id="limits" heading="methodology.limits.title">
      <ul>
        <li>{t("methodology.limits.kills")}</li>
        <li>{t("methodology.limits.counts")}</li>
      </ul>
    </Section>
  );
}
