"use client";
/** Comparateur : radar ADN (moi vs joueurs choisis, ou moyenne), puis
 *  SECTIONS détaillées (m11 : Ressources, Unités produites, Unités tuées,
 *  Bâtiments, Recherche) avec tuiles notées S+ → E et mini-graphes —
 *  cf. comparator-sections.tsx.
 *
 *  m15 : « Se mesurer à » multi-sélection (≤ MAX_COMPARED) + presets
 *  Escouade / Équipe / Groupe ; sélection dans l'URL (?vs=A&vs=B),
 *  survit au reload et se partage (cf. compare-selection.ts). */
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useT } from "@/components/i18n-catalog";
import { MethodLink } from "@/components/method-link";
import { RATING_AXES } from "@/lib/replay/rating";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { Radar } from "./charts";
import type { MatchSheet, PlayerSheet } from "./model";
import type { RatedPlayer } from "./rate";
import { ComparatorSections, GradeLegend, type Compared } from "./comparator-sections";
import { averageAxes } from "./sheet-header";
import { ComparePicker } from "./compare-picker";
import {
  MAX_COMPARED,
  ME_COLOR,
  addToSlots,
  availablePresets,
  colorOfSlot,
  emptySlots,
  readVs,
  removeFromSlots,
  slotNames,
  slotsFrom,
  withVs,
  type Preset,
  type Slots,
} from "./compare-selection";

function initialSlots(valid: ReadonlySet<string>): Slots {
  if (typeof window === "undefined") return emptySlots();
  return slotsFrom(readVs(window.location.search), valid);
}

export function Comparator({
  sheet,
  player,
  rated,
  ratedAll,
}: {
  sheet: MatchSheet;
  player: PlayerSheet;
  rated: RatedPlayer;
  ratedAll: Map<string, RatedPlayer>;
}) {
  const t = useT();
  const id = useId();
  const others = useMemo(
    () => sheet.players.filter((p) => p.name !== player.name),
    [sheet, player.name],
  );
  const valid = useMemo(() => new Set(others.map((p) => p.name)), [others]);
  // Pas de moyenne en fantôme quand on choisit des joueurs ; défaut = aucun.
  const [slots, setSlots] = useState<Slots>(() => initialSlots(valid));
  const [announce, setAnnounce] = useState("");

  // URL ← sélection (replaceState : pas d'entrée d'historique par clic).
  useEffect(() => {
    const cur = window.location.pathname + window.location.search;
    const next = withVs(cur, slotNames(slots));
    if (next !== cur) window.history.replaceState(window.history.state, "", next + window.location.hash);
  }, [slots]);

  const scoreOf = useCallback(
    (name: string) => ratedAll.get(name)?.rating.score ?? null,
    [ratedAll],
  );
  const presets = useMemo(
    () => availablePresets(sheet, player, scoreOf),
    [sheet, player, scoreOf],
  );

  const onAdd = useCallback(
    (name: string) => {
      const r = addToSlots(slots, name);
      setSlots(r.slots);
      setAnnounce(
        r.ok
          ? t("replay.ui.compare.picker.added", { name })
          : t("replay.ui.compare.picker.limitReached", { max: MAX_COMPARED }),
      );
    },
    [slots, t],
  );
  const onRemove = useCallback(
    (name: string) => {
      setSlots((s) => removeFromSlots(s, name));
      setAnnounce(t("replay.ui.compare.picker.removed", { name }));
    },
    [t],
  );
  const onPreset = useCallback(
    (p: Preset) => {
      setSlots(slotsFrom(p.picked, valid));
      const label = t(`replay.ui.compare.picker.preset.${p.id}` as CatalogKey);
      setAnnounce(
        p.members.length > p.picked.length
          ? t("replay.ui.compare.picker.presetCapped", {
              preset: label,
              n: p.members.length,
              max: MAX_COMPARED,
            })
          : t("replay.ui.compare.picker.presetApplied", { preset: label, n: p.picked.length }),
      );
    },
    [valid, t],
  );
  const onClear = useCallback(() => {
    setSlots(emptySlots());
    setAnnounce(t("replay.ui.compare.picker.cleared"));
  }, [t]);

  // Joueurs comparés (ordre des emplacements = couleur fixe). Mémo : seule
  // une vraie modification de sélection invalide les sections.
  const compared = useMemo<Compared[]>(
    () =>
      slots.flatMap((name, slot) => {
        const p = name ? sheet.players.find((x) => x.name === name) : undefined;
        return p
          ? [{ player: p, rated: ratedAll.get(p.name) ?? null, slot, color: colorOfSlot(slot) }]
          : [];
      }),
    [slots, sheet, ratedAll],
  );
  const avg = useMemo(() => averageAxes([...ratedAll.values()]), [ratedAll]);
  const axes = RATING_AXES.map((a) => ({ id: a, label: t(`replay.axes.${a}` as CatalogKey) }));
  const meSeries = {
    id: "me",
    name: player.name,
    color: ME_COLOR,
    values: RATING_AXES.map((a) => rated.rating.axes[a]),
  };
  const avgSeries = {
    id: "avg",
    name: t("replay.compare.matchAverage"),
    color: "muted" as const,
    values: RATING_AXES.map((a) => avg[a]),
    ghost: true,
  };
  const seriesOf = (c: Compared) => ({
    id: `vs-${c.slot}`,
    name: c.player.name,
    color: c.color,
    values: RATING_AXES.map((a) => c.rated?.rating.axes[a] ?? null),
  });

  return (
    <section className="rv-compare ds-card" aria-labelledby={`${id}-title`}>
      <header className="rv-section-head rv-compare-head">
        <div>
          <h2 id={`${id}-title`} className="rv-h2">
            {t("replay.ui.compare.title")}
          </h2>
          <p className="rv-muted">{t("replay.ui.compare.lead")}</p>
          <MethodLink anchor="percentiles" />
        </div>
      </header>
      <ComparePicker
        idPrefix={id}
        player={player}
        others={others}
        slots={slots}
        presets={presets}
        announce={announce}
        onAdd={onAdd}
        onRemove={onRemove}
        onPreset={onPreset}
        onClear={onClear}
      />
      <div className="rv-compare-grid" data-multi={compared.length > 1 ? "" : undefined}>
        <div className="rv-compare-radar">
          <h3 className="rv-h3">{t("replay.ui.compare.radarTitle")}</h3>
          {compared.length <= 1 ? (
            // Radar ≤ 3 séries (contrat charts/types) : moi + 1 comparé + moyenne.
            <Radar
              label={t("replay.ui.compare.radarTitle")}
              height={320}
              axes={axes}
              format={(n) => String(Math.round(n))}
              series={compared[0] ? [meSeries, seriesOf(compared[0]), avgSeries] : [meSeries, avgSeries]}
            />
          ) : (
            // Au-delà : petits multiples (DS § Dataviz), un radar par comparé.
            <ul className="rv-radar-multi" aria-label={t("replay.ui.compare.picker.radarSmall")}>
              {compared.map((c) => {
                const pair = t("replay.ui.compare.picker.pair", {
                  me: player.name,
                  name: c.player.name,
                });
                return (
                  <li key={c.player.name} className="rv-radar-cell">
                    <p className="rv-radar-cell-title">
                      <span className="rv-swatch" data-slot={c.slot} aria-hidden="true" />
                      <span>{c.player.name}</span>
                    </p>
                    <Radar
                      label={`${t("replay.ui.compare.radarTitle")} — ${pair}`}
                      height={220}
                      axes={axes}
                      format={(n) => String(Math.round(n))}
                      series={[seriesOf(c), meSeries]}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="rv-compare-aside">
          <GradeLegend />
        </div>
      </div>
      <ComparatorSections
        idPrefix={id}
        sheet={sheet}
        player={player}
        rated={rated}
        compared={compared}
      />
    </section>
  );
}
