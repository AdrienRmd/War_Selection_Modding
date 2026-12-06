"use client";
/** Événements décisifs de la partie (mission m13) — timeline verticale
 *  sobre, horodatage mm:ss, ligne « ce joueur » mise en avant quand il a
 *  contribué (« A provoqué 4 des 24 points du swing », « A tué environ 24
 *  travailleurs »…). Données : `MatchSheet.events` (lib/replay/team-events).
 *  Hors duel : pas de chance de gagner, jauge « part d'armée » à la place. */
import { useState } from "react";
import { ChevronsUp, Landmark, Pickaxe, Skull, TrendingUp } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import type { SheetEvent } from "@/lib/replay/team-events";
import { researchDisplayName } from "@/lib/replay/wsva-view";
import type { MatchSheet, PlayerSheet } from "./model";
import { SourceNote } from "./bits";

/** Horloge mm:ss (h:mm:ss au-delà d'une heure). */
export function clock2(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Pseudo affichable : un pseudo composé uniquement de caractères invisibles
 *  (étiquettes Unicode U+E0000–E007F, formats, espaces) est remplacé. */
export function visibleName(name: string | undefined, fallback: string): string {
  if (!name) return fallback;
  return name.replace(/[\p{Cf}\p{Z}\u{E0000}-\u{E007F}]/gu, "") ? name : fallback;
}

const ICON = {
  elimination: Skull,
  swing: TrendingUp,
  workers: Pickaxe,
  wonder: Landmark,
  age: ChevronsUp,
} as const;

/** Le joueur figure-t-il dans l'événement (acteur, victime, contributeur) ? */
export function involves(e: SheetEvent, name: string): boolean {
  return (
    e.victim === name ||
    e.actor === name ||
    e.contributors.some((c) => c.name === name && c.value > 0)
  );
}

/** Équipe dont la jauge est annotée : bénéficiaire. Pour une élimination
 *  ou une chute de travailleurs (`team` = victime), c'est l'adversaire en
 *  duel. */
export function gaugeTeam(e: SheetEvent): number {
  return e.gauge === "win" && (e.kind === "elimination" || e.kind === "workers")
    ? 1 - e.team
    : e.team;
}

export function DecisiveEvents({ sheet, player }: { sheet: MatchSheet; player: PlayerSheet }) {
  const t = useT();
  const { locale } = useI18n();
  const [mine, setMine] = useState(false);
  const all = sheet.events;
  if (!all) return null;
  const duel = (sheet.teamCount ?? 2) === 2;
  const teamName = (k: number) =>
    duel && k === 0
      ? t("replay.ui.match.teamBlue")
      : duel && k === 1
        ? t("replay.ui.match.teamRed")
        : t("replay.ui.match.teamN", { n: k + 1 });
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const nm = (name: string | undefined) => visibleName(name, t("replay.ui.events.unnamed"));
  const events = mine ? all.filter((e) => involves(e, player.name)) : all;
  const mineCount = all.filter((e) => involves(e, player.name)).length;

  const headline = (e: SheetEvent) => {
    const team = teamName(e.team);
    switch (e.kind) {
      case "swing":
        return t(e.gauge === "win" ? "replay.ui.events.swingWin" : "replay.ui.events.swingArmy", {
          team,
        });
      case "workers":
        return t("replay.ui.events.workers", {
          team,
          pct: `${e.lostPct ?? 0} %`,
          min: e.minutes ?? 0,
          n: e.lostApprox ?? 0,
        });
      case "elimination":
        return t(e.leftGame ? "replay.ui.events.left" : "replay.ui.events.elimination", {
          victim: nm(e.victim),
          team,
          left: e.downTo ?? 0,
        });
      case "wonder":
        return t("replay.ui.events.wonder", { actor: nm(e.actor), team });
      case "age":
        return t("replay.ui.events.age", {
          actor: nm(e.actor),
          team,
          age: e.researchId !== undefined ? researchDisplayName(e.researchId, locale) : "",
          lead: clock2(e.leadS ?? 0),
        });
    }
  };

  const contribution = (e: SheetEvent, name: string, value: number) => {
    if (e.kind === "swing")
      return t("replay.ui.events.causedSwing", { name, pts: value, total: e.swingPts ?? 0 });
    if (e.kind === "workers") return t("replay.ui.events.killedWorkers", { name, n: value });
    return t("replay.ui.events.eliminatedBy", { name, pct: `${value} %` });
  };

  return (
    <section className="rv-panel rv-events" aria-labelledby="rv-events-h">
      <header className="rv-impact-head">
        <h3 className="rv-h3" id="rv-events-h">
          {t("replay.ui.events.title")}
        </h3>
        {mineCount > 0 && mineCount < all.length ? (
          <label className="rv-switch">
            <input type="checkbox" checked={mine} onChange={(ev) => setMine(ev.target.checked)} />
            <span>{t("replay.ui.events.onlyMine", { name: player.name })}</span>
          </label>
        ) : null}
      </header>
      <p className="rv-impact-lead">{t("replay.ui.events.lead")}</p>
      {events.length === 0 ? (
        <SourceNote>{t("replay.ui.events.none")}</SourceNote>
      ) : (
        <ol className="rv-timeline">
          {events.map((e, i) => {
            const Icon = ICON[e.kind];
            const self = e.contributors.find((c) => c.name === player.name && c.value > 0);
            const others = e.contributors.filter((c) => c.name !== player.name).slice(0, 3);
            const tone =
              duel && (e.team === 0 || e.team === 1) ? (e.team === 0 ? "blue" : "red") : "neutral";
            const gauge =
              e.gauge && e.before !== null && e.after !== null
                ? t(
                    e.gauge === "win" ? "replay.ui.events.gaugeWin" : "replay.ui.events.gaugeArmy",
                    {
                      team: teamName(gaugeTeam(e)),
                      before: pct(e.before),
                      after: pct(e.after),
                    },
                  )
                : null;
            return (
              <li
                key={`${e.kind}-${e.t}-${i}`}
                className="rv-tl-item"
                data-kind={e.kind}
                data-tone={tone}
                data-mine={involves(e, player.name) ? "" : undefined}
              >
                <span className="rv-tl-time ds-num">{clock2(e.t)}</span>
                <span className="rv-tl-dot" aria-hidden="true">
                  <Icon size={14} />
                </span>
                <div className="rv-tl-body">
                  <p className="rv-tl-head">
                    <span className="ds-sr-only">
                      {t(`replay.ui.events.kind.${e.kind}` as CatalogKey)} ·{" "}
                    </span>
                    {headline(e)}
                  </p>
                  {gauge ? <p className="rv-tl-gauge ds-num">{gauge}</p> : null}
                  {self ? (
                    <p className="rv-tl-self">{contribution(e, player.name, self.value)}</p>
                  ) : null}
                  {others.length > 0 ? (
                    <p className="rv-tl-others">
                      {t("replay.ui.events.top", {
                        list: others
                          .map((c) =>
                            e.kind === "swing"
                              ? `${nm(c.name)} ${c.value}`
                              : e.kind === "workers"
                                ? `${nm(c.name)} ≈${c.value}`
                                : `${nm(c.name)} ${c.value} %`,
                          )
                          .join(" · "),
                      })}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <SourceNote>{t("replay.ui.events.source")}</SourceNote>
    </section>
  );
}
