"use client";
/** Contributions d'équipe par catégorie de destruction (mission m13).
 *  Table « Part de l'équipe / Points d'impact / Valeur détruite » ×
 *  4 catégories, et vue « distribution » : barres empilées de la
 *  répartition dans l'équipe + ventilation par adversaire frappé.
 *  Données : `PlayerSheet.contributions` (lib/replay/contributions.ts). */
import { useId, useState } from "react";
import { ChartBar } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import { CONTRIBUTION_CATEGORIES, type ContributionCategory } from "@/lib/replay/contributions";
import type { MatchSheet, PlayerSheet } from "./model";
import { SourceNote } from "./bits";
import { fmtCompact, fmtDec, fmtInt } from "./format";
import { visibleName } from "./decisive-events";

/** Teintes de la distribution : ordre FIXE de la charte (viz-1…6), le
 *  joueur courant en ambre, le reste de l'équipe regroupé (« autres »). */
const VIZ = ["viz-1", "viz-3", "viz-6", "viz-2"] as const;

interface Slice {
  name: string;
  share: number;
  self: boolean;
  color: string;
}

/** Couleur FIXE de chaque coéquipier (même teinte dans toutes les barres) :
 *  joueur courant en ambre, les 4 plus gros destructeurs en viz-1…, le reste
 *  regroupé dans « autres » (gris). */
export function teamColors(team: PlayerSheet[], self: string): Map<string, string> {
  const total = (p: PlayerSheet) =>
    p.contributions
      ? CONTRIBUTION_CATEGORIES.reduce(
          (s, k) => s + (k === "elim" ? 0 : p.contributions!.cats[k].value),
          0,
        )
      : 0;
  const mates = team
    .filter((p) => p.name !== self)
    .sort((a, b) => total(b) - total(a) || a.name.localeCompare(b.name));
  const out = new Map<string, string>([[self, "amber"]]);
  mates.forEach((p, i) => out.set(p.name, i < VIZ.length ? VIZ[i] : "muted"));
  return out;
}

/** Tranches d'une catégorie dans l'équipe (« autres » fusionnés). */
export function teamSlices(
  team: PlayerSheet[],
  self: string,
  cat: ContributionCategory,
  othersLabel: string,
): Slice[] {
  const colors = teamColors(team, self);
  const rows = team
    .map((p) => ({ name: p.name, value: p.contributions?.cats[cat].value ?? 0 }))
    .filter((r) => r.value > 0);
  const total = rows.reduce((s, r) => s + r.value, 0);
  if (total <= 0) return [];
  const out: Slice[] = [];
  let rest = 0;
  for (const r of rows) {
    const color = colors.get(r.name) ?? "muted";
    if (color === "muted") rest += r.value;
    else out.push({ name: r.name, share: r.value / total, self: r.name === self, color });
  }
  const order = (s: Slice) => (s.self ? -1 : VIZ.indexOf(s.color as (typeof VIZ)[number]));
  out.sort((x, y) => order(x) - order(y));
  if (rest > 0) out.push({ name: othersLabel, share: rest / total, self: false, color: "muted" });
  return out;
}

export function TeamContributions({ sheet, player }: { sheet: MatchSheet; player: PlayerSheet }) {
  const t = useT();
  const { locale } = useI18n();
  const [dist, setDist] = useState(false);
  const distId = useId();
  const c = player.contributions;
  if (!c) return null;
  const team = sheet.players.filter((p) =>
    player.teamIdx !== undefined && player.teamIdx >= 0
      ? p.teamIdx === player.teamIdx
      : p.side === player.side && p.teamId === player.teamId,
  );
  const catLabel = (cat: ContributionCategory) => t(`replay.ui.contrib.cats.${cat}` as CatalogKey);
  const nm = (name: string) => visibleName(name, t("replay.ui.events.unnamed"));
  const pct = (x: number | null) => (x === null ? "—" : `${fmtDec(x * 100, locale)} %`);
  const nothing = CONTRIBUTION_CATEGORIES.every((cat) => c.cats[cat].value <= 0);
  const maxVictim = Math.max(1, ...c.byVictim.map((v) => v.army + v.eco + v.buildings));

  return (
    <section className="rv-panel rv-contrib" aria-labelledby={`${distId}-h`}>
      <header className="rv-impact-head">
        <h3 className="rv-h3" id={`${distId}-h`}>
          {t("replay.ui.contrib.title")}
        </h3>
        <button
          type="button"
          className="rv-btn rv-btn--ghost rv-btn--sm"
          aria-expanded={dist}
          aria-controls={distId}
          onClick={() => setDist((d) => !d)}
          disabled={nothing}
        >
          <ChartBar size={15} aria-hidden="true" />
          {dist ? t("replay.ui.contrib.hideDist") : t("replay.ui.contrib.showDist")}
        </button>
      </header>
      <p className="rv-impact-lead">{t("replay.ui.contrib.lead", { name: player.name })}</p>
      {nothing ? (
        <SourceNote>{t("replay.ui.contrib.none")}</SourceNote>
      ) : (
        <div className="rv-contrib-scroll">
          <table className="rv-contrib-table">
            <thead>
              <tr>
                <td />
                {CONTRIBUTION_CATEGORIES.map((cat) => (
                  <th key={cat} scope="col">
                    {catLabel(cat)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{t("replay.ui.contrib.rowShare")}</th>
                {CONTRIBUTION_CATEGORIES.map((cat) => {
                  const share = c.cats[cat].teamShare;
                  return (
                    <td key={cat} className="ds-num">
                      <span className="rv-contrib-pct">{pct(share)}</span>
                      <span className="rv-contrib-meter" aria-hidden="true">
                        <span style={{ width: `${Math.round((share ?? 0) * 100)}%` }} />
                      </span>
                    </td>
                  );
                })}
              </tr>
              <tr>
                <th scope="row">{t("replay.ui.contrib.rowPoints")}</th>
                {CONTRIBUTION_CATEGORIES.map((cat) => (
                  <td key={cat} className="ds-num rv-contrib-points">
                    {fmtInt(c.cats[cat].points, locale)}
                  </td>
                ))}
              </tr>
              <tr className="rv-contrib-faint">
                <th scope="row">{t("replay.ui.contrib.rowValue")}</th>
                {CONTRIBUTION_CATEGORIES.map((cat) => (
                  <td key={cat} className="ds-num">
                    {cat === "elim"
                      ? fmtDec(c.cats[cat].value, locale, 2)
                      : fmtCompact(c.cats[cat].value, locale)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {dist && !nothing ? (
        <div id={distId} className="rv-contrib-dist">
          <div>
            <h4 className="rv-h4">{t("replay.ui.contrib.distTeam")}</h4>
            <ul className="rv-dist-list">
              {CONTRIBUTION_CATEGORIES.map((cat) => {
                const slices = teamSlices(team, player.name, cat, t("replay.ui.contrib.others"));
                return (
                  <li key={cat} className="rv-dist-row">
                    <span className="rv-dist-label">{catLabel(cat)}</span>
                    {slices.length === 0 ? (
                      <span className="rv-faint">—</span>
                    ) : (
                      <span
                        className="rv-dist-bar"
                        role="img"
                        aria-label={`${catLabel(cat)} : ${slices
                          .map((s) => `${nm(s.name)} ${fmtDec(s.share * 100, locale)} %`)
                          .join(", ")}`}
                      >
                        {slices.map((s) => (
                          <span
                            key={s.name}
                            className="rv-dist-seg"
                            data-color={s.color}
                            data-self={s.self ? "" : undefined}
                            style={{ flexGrow: s.share }}
                            title={`${nm(s.name)} · ${fmtDec(s.share * 100, locale)} %`}
                          >
                            {s.share >= 0.12 ? (
                              <span className="rv-dist-seg-txt">{`${Math.round(s.share * 100)} %`}</span>
                            ) : null}
                          </span>
                        ))}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <ul className="rv-dist-legend">
              {[...teamColors(team, player.name)]
                .filter(([, color]) => color !== "muted")
                .map(([name, color]) => (
                  <li key={name}>
                    <span className="rv-dist-swatch" data-color={color} aria-hidden="true" />
                    {nm(name)}
                  </li>
                ))}
              {team.length > VIZ.length + 1 ? (
                <li>
                  <span className="rv-dist-swatch" data-color="muted" aria-hidden="true" />
                  {t("replay.ui.contrib.others")}
                </li>
              ) : null}
            </ul>
          </div>
          {c.byVictim.length > 0 ? (
            <div>
              <h4 className="rv-h4">{t("replay.ui.contrib.distVictims", { name: player.name })}</h4>
              <div className="rv-contrib-scroll">
                <table className="rv-victims">
                  <thead>
                    <tr>
                      <th scope="col">{t("replay.ui.contrib.victim")}</th>
                      <th scope="col">{catLabel("army")}</th>
                      <th scope="col">{catLabel("eco")}</th>
                      <th scope="col">{catLabel("buildings")}</th>
                      <th scope="col">{catLabel("elim")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.byVictim.map((v) => {
                      const tot = v.army + v.eco + v.buildings;
                      return (
                        <tr key={v.name}>
                          <th scope="row">
                            <span className="rv-victim-name">{nm(v.name)}</span>
                            <span className="rv-victim-bar" aria-hidden="true">
                              {(["army", "eco", "buildings"] as const).map((k) => (
                                <span
                                  key={k}
                                  data-cat={k}
                                  style={{ width: `${(v[k] / maxVictim) * 100}%` }}
                                />
                              ))}
                            </span>
                          </th>
                          <td className="ds-num">
                            {v.army > 0 ? fmtCompact(v.army, locale) : "—"}
                          </td>
                          <td className="ds-num">{v.eco > 0 ? fmtCompact(v.eco, locale) : "—"}</td>
                          <td className="ds-num">
                            {v.buildings > 0 ? fmtCompact(v.buildings, locale) : "—"}
                          </td>
                          <td className="ds-num">
                            {v.elim > 0 ? `${Math.round(v.elim * 100)} %` : tot > 0 ? "—" : ""}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      <SourceNote>{t("replay.ui.contrib.source")}</SourceNote>
    </section>
  );
}
