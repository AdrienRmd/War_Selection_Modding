"use client";
/** Sélecteur « Se mesurer à » multi-joueurs (mission m15) : presets en
 *  boutons-bascule (aria-pressed), ajout par <select> natif (clavier et
 *  lecteurs d'écran sans surprise), joueurs choisis en chips retirables.
 *  Logique pure : compare-selection.ts. */
import { memo, useRef } from "react";
import { Users, X } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import type { PlayerSheet } from "./model";
import { MAX_COMPARED, isFull, presetActive, slotNames, type Preset, type Slots } from "./compare-selection";

export const ComparePicker = memo(function ComparePicker({
  idPrefix,
  player,
  others,
  slots,
  presets,
  announce,
  onAdd,
  onRemove,
  onPreset,
  onClear,
}: {
  idPrefix: string;
  player: PlayerSheet;
  others: PlayerSheet[];
  slots: Slots;
  presets: Preset[];
  /** Message d'état (ajout, retrait, preset plafonné…) lu en polite. */
  announce: string;
  onAdd: (name: string) => void;
  onRemove: (name: string) => void;
  onPreset: (p: Preset) => void;
  onClear: () => void;
}) {
  const t = useT();
  const selectRef = useRef<HTMLSelectElement>(null);
  const chipRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selected = slotNames(slots);
  const full = isFull(slots);
  const hintId = `${idPrefix}-vs-hint`;
  const blue = others.filter((p) => p.side === 0);
  const red = others.filter((p) => p.side === 1);
  const rest = others.filter((p) => p.side === null);
  const option = (p: PlayerSheet) => (
    <option key={p.name} value={p.name} disabled={full || selected.includes(p.name)}>
      {p.name}
    </option>
  );

  // Plein : les options sont désactivées mais le <select> reste focusable
  // (le désactiver au 5e ajout ferait perdre le focus) ; l'indice l'explique.
  // Retrait au clavier : le focus passe au chip suivant (sinon précédent,
  // sinon au sélecteur) — jamais perdu sur <body>.
  const remove = (name: string, slot: number) => {
    onRemove(name);
    const order = slots
      .map((s, i) => (s !== null && i !== slot ? i : -1))
      .filter((i) => i >= 0);
    const next = order.find((i) => i > slot) ?? order[order.length - 1];
    requestAnimationFrame(() => {
      const el = next !== undefined ? chipRefs.current[next] : null;
      (el ?? selectRef.current)?.focus();
    });
  };

  return (
    <div className="rv-vs" role="group" aria-labelledby={`${idPrefix}-vs-label`}>
      <div className="rv-vs-controls">
        <div className="rv-field">
          <label id={`${idPrefix}-vs-label`} htmlFor={`${idPrefix}-opp`} className="ds-eyebrow">
            {t("replay.ui.compare.opponent")}
          </label>
          <select
            ref={selectRef}
            id={`${idPrefix}-opp`}
            className="rv-select"
            value=""
            aria-describedby={hintId}
            onChange={(e) => {
              if (e.target.value) onAdd(e.target.value);
            }}
          >
            <option value="">{t("replay.ui.compare.picker.add")}</option>
            {blue.length ? (
              <optgroup label={t("replay.ui.match.teamBlue")}>{blue.map(option)}</optgroup>
            ) : null}
            {red.length ? (
              <optgroup label={t("replay.ui.match.teamRed")}>{red.map(option)}</optgroup>
            ) : null}
            {rest.map(option)}
          </select>
        </div>
        {presets.length ? (
          <div className="rv-field">
            <span id={`${idPrefix}-vs-presets`} className="ds-eyebrow">
              {t("replay.ui.compare.picker.presets")}
            </span>
            <div
              className="rv-vs-presets"
              role="group"
              aria-labelledby={`${idPrefix}-vs-presets`}
            >
              {presets.map((p) => {
                const hint = t(`replay.ui.compare.picker.presetHint.${p.id}` as CatalogKey, {
                  name: player.name,
                });
                return (
                  <button
                    key={p.id}
                    type="button"
                    className="rv-preset"
                    aria-pressed={presetActive(p, slots)}
                    title={hint}
                    onClick={() => onPreset(p)}
                  >
                    <Users size={14} aria-hidden="true" />
                    <span>{t(`replay.ui.compare.picker.preset.${p.id}` as CatalogKey)}</span>
                    <span className="rv-preset-n ds-num" aria-hidden="true">
                      {p.members.length}
                    </span>
                    <span className="ds-sr-only">{` — ${hint} (${p.members.length})`}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      <div className="rv-vs-selection">
        <ul
          className="rv-vs-chips"
          aria-label={t("replay.ui.compare.picker.selected", {
            n: selected.length,
            max: MAX_COMPARED,
          })}
        >
          <li className="rv-vs-chip rv-vs-chip--me">
            <span className="rv-swatch" data-slot="me" aria-hidden="true" />
            <span className="rv-vs-name">{player.name}</span>
            <span className="rv-vs-ref">{t("replay.ui.compare.picker.reference")}</span>
          </li>
          {slots.map((name, slot) =>
            name === null ? null : (
              <li key={name} className="rv-vs-chip">
                <span className="rv-swatch" data-slot={slot} aria-hidden="true" />
                <span className="rv-vs-name">{name}</span>
                <button
                  ref={(el) => {
                    chipRefs.current[slot] = el;
                  }}
                  type="button"
                  className="rv-vs-remove"
                  aria-label={t("replay.ui.compare.picker.remove", { name })}
                  title={t("replay.ui.compare.picker.remove", { name })}
                  onClick={() => remove(name, slot)}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            ),
          )}
        </ul>
        {selected.length > 0 ? (
          <button
            type="button"
            className="rv-vs-clear"
            onClick={() => {
              onClear();
              requestAnimationFrame(() => selectRef.current?.focus());
            }}
          >
            {t("replay.ui.compare.picker.clear")}
          </button>
        ) : null}
      </div>
      <p id={hintId} className="rv-vs-hint" data-full={full ? "" : undefined}>
        {full
          ? t("replay.ui.compare.picker.limitReached", { max: MAX_COMPARED })
          : selected.length === 0
            ? `${t("replay.ui.compare.picker.empty")} ${t("replay.ui.compare.picker.limit", { max: MAX_COMPARED })}`
            : t("replay.ui.compare.picker.limit", { max: MAX_COMPARED })}
      </p>
      <p className="ds-sr-only" role="status" aria-live="polite">
        {announce}
      </p>
    </div>
  );
});
