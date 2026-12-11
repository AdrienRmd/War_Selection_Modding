/** Préférences de jeu du profil joueur (/player/[name], 09/12/2026) —
 *  projection PURE et sérialisable d'une PeriodView (lib/player-profile)
 *  vers la section « Préférences de jeu » de la vue M5a :
 *  - pays favoris (ère industrielle, last_nation ≥ 9) et nations de l'âge du
 *    bronze : top N, part des parties de la période + largeur de barre
 *    relative au premier (lisibilité : le favori remplit la piste) ;
 *  - unités favorites par âge : quantité moyenne produite par partie
 *    (mission C 11/12 — métrique principale, digest [bucket, gameId,
 *    total] ; nombre de parties où l'unité figure dans le top-3 de son âge
 *    en sous-info — bâtiments inclus, comme le jeu les compte), icônes et
 *    noms du jeu ; homonymes de variantes de nation suffixés de la nation
 *    officielle ;
 *  - médailles les plus obtenues (icône + rang).
 *  Base (09/12/2026) : la page passe la vue « year » (parties depuis le
 *  1ᵉʳ janvier UTC) si elle existe, sinon « all » — `basis` le reflète
 *  pour le libellé (pref.noteYear / pref.note).
 *
 *  Aucune donnée inventée : seuls les champs déjà calculés par buildView
 *  sont projetés. Digests v1 (sans unités/médailles) → listes vides, la
 *  vue affiche un état vide gracieux. */
import type { Locale } from "@/lib/i18n";
import { localizedNationLabel, unitsIndex } from "@/lib/units";
import type { PeriodView } from "@/lib/player-profile";
import type { PreferencesBasis } from "@/lib/preferences-basis";
import { MEDAL_META, type MedalKey, type MedalTier } from "@/lib/replay/medals";
import {
  UNIT_AGE_BUCKETS,
  unitAgeBucketIcon,
  unitDisplayName,
  unitIconUrl,
  type UnitAgeBucket,
} from "@/lib/replay/wsva-view";

export const PREF_TOP_CHOICES = 5;
export const PREF_TOP_MEDALS = 6;

export interface PrefChoice {
  id: number;
  label: string;
  count: number;
  /** Part des parties de la période (0-100, arrondie). */
  sharePct: number;
  /** Largeur de barre relative au premier choix (0-100). */
  barPct: number;
}

export interface PrefUnit {
  gameId: string;
  name: string;
  icon: string;
  games: number;
  /** Quantité moyenne produite par partie (mission C 11/12 — métrique
   *  principale, le nombre de parties devient la sous-info). */
  avg: number;
}

export interface PrefAge {
  bucket: UnitAgeBucket;
  icon: string;
  units: PrefUnit[];
}

export interface PrefMedal {
  key: MedalKey;
  tier: MedalTier;
  icon: string;
  count: number;
}

export type { PreferencesBasis } from "@/lib/preferences-basis";

export interface ProfilePreferences {
  basis: PreferencesBasis;
  games: number;
  countries: PrefChoice[];
  bronzeNations: PrefChoice[];
  ages: PrefAge[];
  medals: PrefMedal[];
  totalMedals: number;
}

type ChoiceInput = PeriodView["countries"];

export function topChoices(
  choices: ChoiceInput,
  games: number,
  limit = PREF_TOP_CHOICES,
): PrefChoice[] {
  const sorted = [...choices]
    .filter((c) => Number.isFinite(c.count) && c.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
  const max = sorted[0]?.count ?? 0;
  return sorted.map((c) => ({
    id: c.id,
    label: c.label,
    count: c.count,
    sharePct: games > 0 ? Math.min(100, Math.round((c.count / games) * 100)) : 0,
    barPct: max > 0 ? Math.max(4, Math.round((c.count / max) * 100)) : 0,
  }));
}

let nationByUnit: Map<string, number> | null = null;

/** nationId officiel d'une unité (« WarSelection/3/aw/worker » → 6). */
function unitNationId(gameId: string): number | undefined {
  nationByUnit ??= new Map(
    unitsIndex.units
      .filter((u) => typeof u.nationId === "number")
      .map((u) => [u.id, u.nationId as number]),
  );
  return nationByUnit.get(gameId.replace(/^WarSelection\//, ""));
}

/** Homonymes dans un même âge (variantes de nation : « Ouvrier » ×2) →
 *  suffixe de nation officiel ; le comptage par gameId reste inchangé. */
export function disambiguateUnitNames(units: PrefUnit[], locale: Locale): PrefUnit[] {
  const counts = new Map<string, number>();
  for (const u of units) counts.set(u.name, (counts.get(u.name) ?? 0) + 1);
  return units.map((u) => {
    if ((counts.get(u.name) ?? 0) < 2) return u;
    const nationId = unitNationId(u.gameId);
    const nation =
      nationId !== undefined ? localizedNationLabel(unitsIndex, nationId, locale) : undefined;
    return nation ? { ...u, name: `${u.name} (${nation})` } : u;
  });
}

export function profilePreferences(view: PeriodView, locale: Locale): ProfilePreferences {
  const ages: PrefAge[] = UNIT_AGE_BUCKETS.map(({ key }) => {
    const entry = view.favouriteUnits.find((f) => f.bucket === key);
    return {
      bucket: key,
      icon: unitAgeBucketIcon(key),
      units: disambiguateUnitNames(
        (entry?.units ?? [])
          .filter((u) => u.games > 0)
          .map((u) => ({
            gameId: u.gameId,
            name: unitDisplayName(u.gameId, locale),
            icon: unitIconUrl(u.gameId),
            games: u.games,
            avg: u.avg,
          })),
        locale,
      ),
    };
  }).filter((a) => a.units.length > 0);

  const known = view.medals.filter((m) => Object.hasOwn(MEDAL_META, m.key) && m.count > 0);
  const medals: PrefMedal[] = known.slice(0, PREF_TOP_MEDALS).map((m) => ({
    key: m.key,
    tier: MEDAL_META[m.key].tier,
    icon: MEDAL_META[m.key].icon,
    count: m.count,
  }));

  return {
    basis: view.key === "year" ? "year" : "all",
    games: view.games,
    countries: topChoices(view.countries, view.games),
    bronzeNations: topChoices(view.bronzeNations, view.games),
    ages,
    medals,
    totalMedals: known.reduce((sum, m) => sum + m.count, 0),
  };
}

/** Vrai si la section a au moins une donnée à montrer. */
export function hasPreferences(p: ProfilePreferences): boolean {
  return (
    p.countries.length > 0 || p.bronzeNations.length > 0 || p.ages.length > 0 || p.medals.length > 0
  );
}
