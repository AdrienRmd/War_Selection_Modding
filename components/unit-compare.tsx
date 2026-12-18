"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { useBilingual, useI18n } from "@/components/i18n";
import {
  formatDuration,
  formatStatNumber,
  localizedNationLabel,
  localizedUnitName,
  shortTag,
  unitImageUrl,
  weaponTypeLabel,
  type UnitIndexEntry,
  type UnitsIndex,
} from "@/lib/units";
import {
  COMPARE_MAX,
  COMPARE_METRICS,
  COMPARE_MIN,
  COMPARE_STORAGE_KEY,
  bestDiff,
  bestIndexes,
  compareValues,
  parseStoredCompare,
  primaryWeapon,
  toggleCompare,
  type CompareDiff,
  type CompareMetric,
  type CompareMetricKey,
} from "@/lib/unit-compare";
import type { Locale } from "@/lib/i18n";

// m34-compare (18/12/2026) — comparateur d'unités de /units : bouton
// « Comparer » par carte, barre de sélection (compteur, retrait, vider) et
// panneau ancré sous la grille (#units-compare) — pas de modale : aucun
// piège de focus, lecture linéaire au lecteur d'écran. La sélection (2 à 3
// unités, toutes ères confondues) est persistée en localStorage uniquement.

/** Sélection persistée par appareil (localStorage, lue après hydratation). */
export function useCompareSelection(isKnown: (id: string) => boolean) {
  const [ids, setIds] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    // Lecture différée en macrotâche (règle react-hooks/set-state-in-effect,
    // même motif que submission-form) : localStorage n'existe qu'au client,
    // après hydratation. Lecture unique : l'index des unités est statique.
    const timer = setTimeout(() => {
      let raw: string | null = null;
      try {
        raw = window.localStorage.getItem(COMPARE_STORAGE_KEY);
      } catch {
        raw = null; // stockage indisponible (navigation privée stricte) : sélection éphémère
      }
      const stored = parseStoredCompare(raw, isKnown);
      // Un clic arrivé avant la lecture garde la main sur la valeur stockée.
      setIds((prev) => (prev.length > 0 ? prev : stored));
      setLoaded(true);
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      if (ids.length === 0) window.localStorage.removeItem(COMPARE_STORAGE_KEY);
      else window.localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(ids));
    } catch {
      // quota / stockage refusé : on garde la sélection en mémoire
    }
  }, [ids, loaded]);
  const toggle = useCallback((id: string) => setIds((prev) => toggleCompare(prev, id)), []);
  const remove = useCallback((id: string) => setIds((prev) => prev.filter((x) => x !== id)), []);
  const clear = useCallback(() => setIds([]), []);
  return { ids, toggle, remove, clear };
}

/** Bouton « Comparer » d'une carte (aria-pressed ; désactivé si la sélection est pleine). */
export function UnitCompareToggle({
  name,
  selected,
  full,
  onToggle,
}: {
  name: string;
  selected: boolean;
  full: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const l = useBilingual();
  const blocked = full && !selected;
  const label = blocked
    ? t(`对比已满（最多 ${COMPARE_MAX} 个单位）`)
    : selected
      ? t(`移出对比：${name}`)
      : t(`加入对比：${name}`);
  return (
    <button
      type="button"
      className={`units-compare-toggle${selected ? " is-on" : ""}`}
      aria-pressed={selected}
      aria-disabled={blocked || undefined}
      aria-label={label}
      title={label}
      onClick={() => {
        if (!blocked) onToggle();
      }}
    >
      {selected ? <Check size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
      <span>{selected ? l("已加入对比", "Comparing") : l("对比", "Compare")}</span>
    </button>
  );
}

/** Barre de sélection collante : compteur, puces retirables, accès au panneau, vider. */
export function UnitCompareBar({
  units,
  onRemove,
  onClear,
}: {
  units: UnitIndexEntry[];
  onRemove: (id: string) => void;
  onClear: () => void;
}) {
  const { locale, t } = useI18n();
  const l = useBilingual();
  if (units.length === 0) return null;
  const ready = units.length >= COMPARE_MIN;
  return (
    <div className="units-compare-bar" role="region" aria-label={l("单位对比", "Unit comparison")}>
      <p className="units-compare-count" aria-live="polite">
        {t(`已选 ${units.length} 个，最多 ${COMPARE_MAX} 个`)}
      </p>
      <ul className="units-compare-chips">
        {units.map((unit) => {
          const name = localizedUnitName(unit, locale);
          return (
            <li key={unit.id}>
              <span className="units-compare-chip">
                {unit.image ? (
                  <img src={unitImageUrl(unit.image)} alt="" width={22} height={22} loading="lazy" />
                ) : null}
                <span className="units-compare-chip-name">{name}</span>
                <button
                  type="button"
                  className="units-compare-chip-remove"
                  aria-label={t(`移出对比：${name}`)}
                  title={t(`移出对比：${name}`)}
                  onClick={() => onRemove(unit.id)}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="units-compare-actions">
        {ready ? (
          <a className="units-compare-go" href="#units-compare">
            {l("查看对比", "View comparison")}
          </a>
        ) : (
          <span className="units-compare-hint">
            {l("再选择至少一个单位即可对比。", "Select at least one more unit to compare.")}
          </span>
        )}
        <button type="button" className="units-compare-clear" onClick={onClear}>
          {l("清空对比", "Clear comparison")}
        </button>
      </div>
    </div>
  );
}

const metricLabel = (key: CompareMetricKey, l: (zh: string, en: string) => string): string => {
  switch (key) {
    case "health":
      return l("血量", "Health");
    case "speed":
      return l("移动速度", "Movement speed");
    case "view":
      return l("视野", "Vision");
    case "population":
      return l("人口", "Population");
    case "threat":
      return l("威胁", "Threat");
    case "damage":
      return l("伤害", "Damage");
    case "reload":
      return l("装填", "Reload");
    case "dps":
      return l("每秒伤害", "Damage per second");
    case "range":
      return l("射程", "Range");
  }
};

const formatValue = (metric: CompareMetric, value: number, locale: Locale): string => {
  if (metric.format === "duration") return formatDuration(value, locale);
  // DPS : une décimale suffit (quotient), les autres valeurs restent brutes.
  const shown = metric.key === "dps" ? Math.round(value * 10) / 10 : value;
  return formatStatNumber(shown, locale);
};

const formatDiff = (metric: CompareMetric, diff: CompareDiff, locale: Locale): string => {
  if (diff.kind === "ratio") return `×${formatStatNumber(diff.value, locale)}`;
  const sign = diff.value > 0 ? "+" : diff.value < 0 ? "−" : "";
  const abs = Math.abs(diff.value);
  const body =
    metric.format === "duration" ? formatDuration(abs, locale) : formatStatNumber(abs, locale);
  return `${sign}${body}`;
};

/**
 * Panneau de comparaison : une colonne par unité (image, nom, badge d'ère),
 * une ligne par caractéristique présente chez au moins une unité ; valeur
 * absente = « — ». Meilleure valeur surlignée selon le sens de la ligne,
 * avec l'écart sur la suivante ; direction inconnue = aucune surbrillance.
 */
export function UnitComparePanel({
  units,
  index,
  onRemove,
}: {
  units: UnitIndexEntry[];
  index: UnitsIndex;
  onRemove?: (id: string) => void;
}) {
  const { locale, t } = useI18n();
  const l = useBilingual();
  if (units.length < COMPARE_MIN) return null;
  const values = units.map((unit) => compareValues(unit));
  const weapons = units.map((unit) => primaryWeapon(unit.id));
  const weaponName = (unitIdx: number): string | undefined => {
    const weapon = weapons[unitIdx];
    if (!weapon) return undefined;
    const label = weapon.type ? weaponTypeLabel(weapon.type) : undefined;
    return label ? l(label.zh, label.en) : shortTag(weapon.type ?? "") || "—";
  };
  const rows = COMPARE_METRICS.filter((metric) =>
    values.some((v) => v[metric.key] !== undefined),
  );
  const combatStart = rows.findIndex((m) => ["damage", "reload", "dps", "range"].includes(m.key));
  const bestLabel = l("最优", "Best");
  return (
    <section
      id="units-compare"
      className="units-compare-panel"
      aria-labelledby="units-compare-title"
      tabIndex={-1}
      data-compare-count={units.length}
    >
      <h3 id="units-compare-title">{l("单位对比", "Unit comparison")}</h3>
      <p className="units-compare-legend">
        {l(
          "高亮为该行最优值（血量、伤害越高越好；人口、装填越低越好）；“—”表示无数据。",
          "Highlighted: best value of the row (higher health and damage are better; lower population and reload are better); “—” means no data.",
        )}
      </p>
      <div className="units-compare-scroll">
        <table className={`units-compare-table cols-${units.length}`}>
          <thead>
            <tr>
              <th scope="col" className="units-compare-corner">
                {l("特征", "Characteristic")}
              </th>
              {units.map((unit) => {
                const name = localizedUnitName(unit, locale);
                const era =
                  unit.nationId !== undefined
                    ? localizedNationLabel(index, unit.nationId, locale)
                    : undefined;
                return (
                  <th key={unit.id} scope="col" className="units-compare-unit">
                    {unit.image ? (
                      <img
                        src={unitImageUrl(unit.image)}
                        alt=""
                        width={72}
                        height={72}
                        loading="lazy"
                      />
                    ) : null}
                    <span className="units-compare-name">{name}</span>
                    {era ? <span className="units-compare-era">{era}</span> : null}
                    {onRemove ? (
                      <button
                        type="button"
                        className="units-compare-chip-remove"
                        aria-label={t(`移出对比：${name}`)}
                        title={t(`移出对比：${name}`)}
                        onClick={() => onRemove(unit.id)}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    ) : null}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((metric, rowIdx) => {
              const rowValues = values.map((v) => v[metric.key]);
              const best = new Set(bestIndexes(rowValues, metric.direction));
              const diff = bestDiff(rowValues, metric.direction);
              return [
                rowIdx === combatStart && weapons.some(Boolean) ? (
                  <tr key="weapon" className="units-compare-weapon-row">
                    <th scope="row">{l("主武器", "Main weapon")}</th>
                    {units.map((unit, i) => (
                      <td key={unit.id}>{weaponName(i) ?? "—"}</td>
                    ))}
                  </tr>
                ) : null,
                <tr key={metric.key} data-metric={metric.key}>
                  <th scope="row">{metricLabel(metric.key, l)}</th>
                  {rowValues.map((value, i) => {
                    const isBest = best.has(i);
                    return (
                      <td key={units[i].id} className={isBest ? "is-best" : undefined}>
                        {value === undefined ? "—" : formatValue(metric, value, locale)}
                        {isBest ? (
                          <>
                            <span className="units-compare-sr"> ({bestLabel})</span>
                            {diff ? (
                              <span className="units-compare-diff">
                                {formatDiff(metric, diff, locale)}
                              </span>
                            ) : null}
                          </>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>,
              ];
            })}
          </tbody>
        </table>
      </div>
      <p className="units-compare-note">
        {l("对比选择仅保存在本设备。", "Selection is saved on this device only.")}
      </p>
    </section>
  );
}
