/** Laboratoire de bataille (BÊTA) — briques PAGE, hors moteur.
 *
 *  Pur TypeScript, zéro DOM : bundlé dans public/lab/battle-table.html
 *  avec le moteur (diorama3d/build.mjs → esbuild) et testé par vitest.
 *  Rien ici ne touche aux règles : le composeur appelle `simulateV4` tel
 *  quel, ce module ne fait que (dé)sérialiser une composition, lire le log
 *  et en tirer des agrégats d'affichage.
 *
 *  - `encodeLab` / `decodeLab` : composition + seed dans le hash d'URL
 *    (lien de partage ; ordre des stacks = placement latéral, haut → bas) ;
 *  - `squadReport` : bilan de fin par stack (dégâts infligés / reçus
 *    bruts, pertes, précision, portée tenue) ;
 *  - `squadReportAt` : même bilan lu après n rounds (affichage EN DIRECT)
 *    avec les dégâts EFFECTIFS (overkill plafonné aux PV restants) ;
 *  - `aliveSeries` : effectifs par camp après chaque round ;
 *  - `stackStateAt` : état vivant d'une stack après n rounds (effectif,
 *    PV restants avec report des dégâts, position, dernier mouvement). */
import type { SimLogV4, SimulateInput } from "../src/types.ts";
import {
  DEFAULT_FORMATION,
  FORMATIONS as ENGINE_FORMATIONS,
  formationFamilyOf,
  type FormationFamily,
} from "../src/formations.ts";
import { MAX_STACKS_PER_ARMY_V4, stackIdsOf, stackOrdinalOf } from "../src/stacks.ts";
import { MAX_BUDGET, MAX_COUNT_PER_STACK } from "../src/v2/rules.ts";

export type Side = "A" | "B";
export interface LabStack {
  readonly id: string;
  readonly count: number;
  /** CONTRAT inter-lanes (compose-v2 ↔ sim-form-v2) : clé de formation de la
   *  famille de l'unité ; null / absent = formation de rôle (défaut). */
  readonly formation?: string | null;
  /** CONTRAT : position initiale du CENTRE de la troupe, en MÈTRES, sur
   *  l'axe A→B (0 = bord A, g = ouverture du moteur) ; null / absent =
   *  placement automatique actuel. */
  readonly x?: number | null;
}
export interface LabSetup {
  readonly seed: number;
  /** budget supply commun (null = sans plafond) */
  readonly budget: number | null;
  /** ordre = placement latéral (couloir du haut vers le bas) */
  readonly A: readonly LabStack[];
  readonly B: readonly LabStack[];
}

/** Seuils DURS du composeur (lane limits-v3) : au-delà, la composition
 *  est refusée. Ce ne sont PLUS des limites de jeu (le joueur compose ce
 *  qu'il veut, cf. LAB_WARN) mais des garde-fous techniques : rendu 3D à
 *  une figurine par soldat, lien de partage, entiers du moteur. Jamais
 *  plus larges que le moteur v4 (64 stacks, 10 000 / stack, budget
 *  100 000) — vérifié par test.
 *  Avant limits-v3 : 8 stacks, 60 / stack, 160 / camp, budget 400, sans
 *  doublon (bloquants). */
export const LAB_LIMITS = {
  maxStacks: MAX_STACKS_PER_ARMY_V4, // 64 troupes par camp
  maxCount: 1_000, // soldats par troupe
  maxSoldiersPerSide: 10_000,
  maxBudget: MAX_BUDGET, // 100 000 ; null = budget libre (illimité)
  maxSeed: 2_147_483_647,
} as const;

/** Seuils d'AVERTISSEMENT (non bloquants) : au-delà, l'UI passe la jauge
 *  en ambre et explique que performance et lisibilité se dégradent.
 *  « 200 contre 200 » ne déclenche rien (avertissement STRICTEMENT
 *  au-delà de 200 soldats par camp). */
export const LAB_WARN = {
  soldiersPerSide: 200,
  stacksPerSide: 16,
} as const;

export interface LabWarning {
  readonly side: Side;
  readonly kind: "soldiers" | "stacks";
  readonly value: number;
  readonly limit: number;
  /** phrase claire, prête à afficher */
  readonly msg: string;
}

/** Avertissements NON bloquants d'une composition (camp A puis B). */
export function labWarnings(lab: Pick<LabSetup, "A" | "B">): LabWarning[] {
  const out: LabWarning[] = [];
  for (const side of ["A", "B"] as const) {
    const army = side === "A" ? "l'armée bleue" : "l'armée rouge";
    const soldiers = lab[side].reduce((s, u) => s + u.count, 0);
    if (soldiers > LAB_WARN.soldiersPerSide)
      out.push({
        side,
        kind: "soldiers",
        value: soldiers,
        limit: LAB_WARN.soldiersPerSide,
        msg:
          army.charAt(0).toUpperCase() + army.slice(1) + " compte " + soldiers + " soldats : au-delà de " +
          LAB_WARN.soldiersPerSide + " soldats par armée, performance et lisibilité dégradées.",
      });
    const n = lab[side].length;
    if (n > LAB_WARN.stacksPerSide)
      out.push({
        side,
        kind: "stacks",
        value: n,
        limit: LAB_WARN.stacksPerSide,
        msg:
          army.charAt(0).toUpperCase() + army.slice(1) + " a " + n + " troupes : au-delà de " +
          LAB_WARN.stacksPerSide + " troupes par armée, performance et lisibilité dégradées.",
      });
  }
  return out;
}

/** Garde-fou de cohérence avec le moteur (évalué au chargement). */
if (LAB_LIMITS.maxCount > MAX_COUNT_PER_STACK) throw new Error("LAB_LIMITS.maxCount > moteur");

const PREFIX = "WarSelection/";
const short = (id: string) => (id.startsWith(PREFIX) ? id.slice(PREFIX.length) : id);
const full = (id: string) => (id.startsWith(PREFIX) ? id : PREFIX + id);

/** Hash de partage : `#s=18&b=79&A=3/ee/pikeman*23,…&B=…` (ids sans le
 *  préfixe « WarSelection/ », ordre conservé).
 *  Extension compose-v2 (PUREMENT ADDITIVE) : `&fA=phalanx,,wedge` (clé de
 *  formation par troupe, vide = défaut) et `&xA=40,,25` (x en mètres,
 *  vide = placement auto), alignés sur la liste A (idem fB / xB). Émis
 *  seulement si au moins une valeur est posée dans le camp : une
 *  composition sans placement donne EXACTEMENT le hash d'avant, et un
 *  ancien décodeur lit un lien étendu en ignorant ces paramètres. */
export function encodeLab(lab: LabSetup): string {
  const army = (list: readonly LabStack[]) =>
    list.map((u) => short(u.id) + "*" + u.count).join(",");
  let h = "#s=" + lab.seed + "&b=" + (lab.budget ?? 0) + "&A=" + army(lab.A) + "&B=" + army(lab.B);
  for (const side of ["A", "B"] as const) {
    const list = lab[side];
    if (list.some((u) => u.formation != null)) h += "&f" + side + "=" + list.map((u) => u.formation ?? "").join(",");
    if (list.some((u) => u.x != null)) h += "&x" + side + "=" + list.map((u) => (u.x == null ? "" : String(u.x))).join(",");
  }
  return h;
}

/* ── Formations et familles (CONTRAT inter-lanes, figé) ─────────────── */

export type Family = FormationFamily;
/** Formations autorisées par famille ; la PREMIÈRE est la formation de
 *  rôle (défaut quand `formation` est null). Dérivé de la table du MOTEUR
 *  (src/formations.ts) : une seule source pour les clés (intégration 16/12). */
export const FORMATIONS: Readonly<Record<Family, readonly string[]>> = Object.fromEntries(
  (Object.keys(ENGINE_FORMATIONS) as Family[]).map((f) => [
    f,
    [DEFAULT_FORMATION[f], ...Object.keys(ENGINE_FORMATIONS[f]).filter((k) => k !== DEFAULT_FORMATION[f])],
  ]),
) as unknown as Record<Family, readonly string[]>;
const FORMATION_KEYS = new Set(Object.values(FORMATIONS).flat());
export const defaultFormation = (f: Family): string => DEFAULT_FORMATION[f];

/** Famille d'une unité = `formationFamilyOf` du MOTEUR (source unique du
 *  mapping du contrat). `role` est conservé pour compatibilité d'appel
 *  (gabarits) mais n'est plus lu : le moteur classe la cavalerie qui tire
 *  par sa portée (> CONTACT_BAND), ce qui coïncide avec le rôle v4 shooter. */
export function familyOf(
  u: { readonly id: string; readonly cls: string; readonly range: number },
  _role?: string, // eslint-disable-line @typescript-eslint/no-unused-vars
): Family {
  return formationFamilyOf(u as Parameters<typeof formationFamilyOf>[0]);
}

/** No man's land central (mètres) : 2 × 5 m autour de g/2 (contrat). */
export const NO_MANS_LAND_HALF = 5;
/** Zone de déploiement d'un camp, en mètres, pour une ouverture g (m). */
export function deployZone(side: Side, g: number): [number, number] {
  return side === "A" ? [0, g / 2 - NO_MANS_LAND_HALF] : [g / 2 + NO_MANS_LAND_HALF, g];
}
export type PlacementIssue =
  | { readonly side: Side; readonly index: number; readonly why: "zone" }
  | { readonly side: Side; readonly index: number; readonly why: "formation" };
/** Vérifie formations et positions d'une composition pour une ouverture g
 *  (mètres) : formation de la famille de l'unité, x dans la zone du camp.
 *  null = OK ; sinon la première troupe fautive (la page la nomme). */
export function checkPlacement(
  lab: LabSetup,
  g: number,
  familyById: (id: string) => Family | undefined,
): PlacementIssue | null {
  for (const side of ["A", "B"] as const) {
    const [lo, hi] = deployZone(side, g);
    for (let index = 0; index < lab[side].length; index++) {
      const u = lab[side][index];
      const fam = familyById(u.id);
      if (u.formation != null && (!fam || !FORMATIONS[fam].includes(u.formation)))
        return { side, index, why: "formation" };
      if (u.x != null && (!Number.isFinite(u.x) || u.x < lo || u.x > hi)) return { side, index, why: "zone" };
    }
  }
  return null;
}

export type DecodeResult = { ok: true; lab: LabSetup } | { ok: false; error: string | null };

/** Supply d'une armée (fiches du roster). */
export function supplyOf(
  list: readonly LabStack[],
  supplyById: (id: string) => number | undefined,
): number {
  return list.reduce((s, u) => s + (supplyById(u.id) ?? 0) * u.count, 0);
}

/** Valide une composition (bornes du composeur + budget). `null` = OK,
 *  sinon un message lisible (français). */
export function checkLab(
  lab: LabSetup,
  supplyById: (id: string) => number | undefined,
): string | null {
  if (!Number.isInteger(lab.seed) || lab.seed < 0 || lab.seed > LAB_LIMITS.maxSeed)
    return "seed invalide (entier 0–2147483647)";
  if (
    lab.budget !== null &&
    (!Number.isInteger(lab.budget) || lab.budget < 1 || lab.budget > LAB_LIMITS.maxBudget)
  )
    return "budget invalide (1–" + LAB_LIMITS.maxBudget + ")";
  for (const side of ["A", "B"] as const) {
    const list = lab[side];
    if (list.length === 0) return "camp " + side + " : aucune unité";
    if (list.length > LAB_LIMITS.maxStacks)
      return "camp " + side + " : " + LAB_LIMITS.maxStacks + " escouades au plus (limite technique)";
    // Doublons ADMIS (limits-v3) : même unité dans plusieurs escouades.
    let soldiers = 0;
    for (const u of list) {
      if (supplyById(u.id) === undefined) return "unité inconnue : " + short(u.id);
      if (!Number.isInteger(u.count) || u.count < 1 || u.count > LAB_LIMITS.maxCount)
        return "camp " + side + " : effectif 1–" + LAB_LIMITS.maxCount + " par escouade";
      soldiers += u.count;
    }
    if (soldiers > LAB_LIMITS.maxSoldiersPerSide)
      return "camp " + side + " : " + LAB_LIMITS.maxSoldiersPerSide + " soldats au plus (limite technique)";
    if (lab.budget !== null && supplyOf(list, supplyById) > lab.budget)
      return "camp " + side + " : supply " + supplyOf(list, supplyById) + " > budget " + lab.budget;
  }
  return null;
}

/** Lit un hash de partage. Hash vide / sans composition → `{ok:false,
 *  error:null}` (contenu par défaut) ; hash présent mais invalide →
 *  message d'erreur. */
export function decodeLab(
  hash: string,
  supplyById: (id: string) => number | undefined,
): DecodeResult {
  const raw = hash.replace(/^#/, "");
  if (!raw) return { ok: false, error: null };
  const params = new Map<string, string>();
  for (const part of raw.split("&")) {
    const i = part.indexOf("=");
    if (i > 0) params.set(part.slice(0, i), decodeURIComponent(part.slice(i + 1)));
  }
  if (!params.has("A") && !params.has("B")) return { ok: false, error: null };
  const int = (v: string | undefined) =>
    v !== undefined && /^\d{1,10}$/.test(v) ? Number(v) : NaN;
  const army = (v: string | undefined): LabStack[] | null => {
    if (!v) return [];
    const out: LabStack[] = [];
    for (const item of v.split(",")) {
      const m = /^([A-Za-z0-9_\-/]+)\*(\d{1,6})$/.exec(item);
      if (!m) return null;
      out.push({ id: full(m[1]), count: Number(m[2]) });
    }
    return out;
  };
  const seed = int(params.get("s"));
  const b = params.has("b") ? int(params.get("b")) : 0;
  const A = army(params.get("A")),
    B = army(params.get("B"));
  if (Number.isNaN(seed)) return { ok: false, error: "lien invalide : seed manquant" };
  if (Number.isNaN(b)) return { ok: false, error: "lien invalide : budget" };
  if (!A || !B) return { ok: false, error: "lien invalide : composition illisible" };
  /* Extension compose-v2 (fA/xA, fB/xB) : listes alignées, vides = null. */
  const extend = (side: Side, list: LabStack[]): string | null => {
    const fRaw = params.get("f" + side),
      xRaw = params.get("x" + side);
    const fs = fRaw === undefined ? null : fRaw.split(","),
      xs = xRaw === undefined ? null : xRaw.split(",");
    if ((fs && fs.length !== list.length) || (xs && xs.length !== list.length))
      return "lien invalide : placement illisible";
    for (let i = 0; i < list.length; i++) {
      const f = fs ? fs[i] : "",
        x = xs ? xs[i] : "";
      if (f && !FORMATION_KEYS.has(f)) return "lien invalide : formation inconnue (" + f + ")";
      if (x && !/^\d{1,5}$/.test(x)) return "lien invalide : position illisible";
      if (f || x) list[i] = { ...list[i], ...(f ? { formation: f } : {}), ...(x ? { x: Number(x) } : {}) };
    }
    return null;
  };
  const extErr = extend("A", A) || extend("B", B);
  if (extErr) return { ok: false, error: extErr };
  const lab: LabSetup = { seed, budget: b === 0 ? null : b, A, B };
  const err = checkLab(lab, supplyById);
  return err ? { ok: false, error: err } : { ok: true, lab };
}

/** Entrée moteur d'une composition — aucun réglage ajouté. Stack étendu
 *  du CONTRAT : `formation` et `x` (mètres) ne sont transmis que s'ils sont
 *  posés ; sans eux l'entrée est octet pour octet celle d'avant. */
export function toSimInput(lab: LabSetup, rulesVersion: string): SimulateInput {
  const units = (list: readonly LabStack[]) =>
    list.map((u) => ({
      id: u.id,
      count: u.count,
      ...(u.formation != null ? { formation: u.formation } : {}),
      ...(u.x != null ? { x: u.x } : {}),
    }));
  return {
    seed: lab.seed,
    rulesVersion,
    budgetSupply: lab.budget,
    armyA: { units: units(lab.A) },
    armyB: { units: units(lab.B) },
  };
}

/* ── Agrégats du log v4 (affichage) ─────────────────────────────────── */

export interface SquadStat {
  /** clé de stack du log : `${side}:${stackId}` (stackId = id, ou id#n
   *  pour la n-ième troupe de la même unité — src/stacks.ts) */
  readonly key: string;
  readonly side: Side;
  /** id d'UNITÉ (fiche roster) — partagé par les doublons */
  readonly id: string;
  /** identifiant de stack (= id sans doublon) */
  readonly stackId: string;
  /** rang de la troupe parmi celles de la même unité dans son camp (1…) */
  readonly ordinal: number;
  /** nombre de troupes de cette unité dans le camp (≥ 2 : doublon → la
   *  page nomme « Archers n°2 ») */
  readonly copies: number;
  readonly count: number;
  readonly lost: number;
  /** dégâts (×1000) infligés / reçus, toutes causes */
  readonly dealt: number;
  readonly taken: number;
  /** dont dégâts infligés à distance (tir, tir-repli) */
  readonly dealtShot: number;
  /** jets de tir (un par tireur vivant et par volée), touches, à-côtés */
  readonly shots: number;
  readonly hits: number;
  readonly misses: number;
  /** distance moyenne de tir pondérée par les jets (×1000), null sans tir */
  readonly meanDist: number | null;
  /** distance de tir min / max (×1000) */
  readonly minDist: number | null;
  readonly maxDist: number | null;
  /** round (1-based) où la stack est anéantie, null si survivante */
  readonly wipedAt: number | null;
}

const SHOT_CAUSES = new Set(["tir", "tir-repli", "a-cote"]);
const other = (s: Side): Side => (s === "A" ? "B" : "A");

/** Bilan par stack, dans l'ordre du log (armyA puis armyB) — tout le
 *  log, dégâts BRUTS (overkill compris). Pour l'affichage, préférer
 *  `squadReportAt` (lecture à un round donné + dégâts effectifs). */
export function squadReport(log: SimLogV4): SquadStat[] {
  return accumulate(log, log.rounds.length, null).map((r) => {
    const out: { -readonly [K in keyof SquadStatLive]?: SquadStatLive[K] } = { ...r };
    delete out.dealtEff;
    delete out.takenEff;
    return out as SquadStat;
  });
}

export interface SquadStatLive extends SquadStat {
  /** dégâts EFFECTIFS (×1000) infligés / reçus : plafonnés, par round et
   *  par cible, aux PV restants de la cible (vivants × PV − report) — rien
   *  n'est compté au-delà de la mort. `dealt` / `taken` restent les bruts. */
  readonly dealtEff: number;
  readonly takenEff: number;
}

/** Bilan par stack après les `done` premiers rounds (0 = départ ; borné à
 *  la longueur du log) : mêmes champs que `squadReport` restreints à ces
 *  rounds (pertes, anéantissement, tirs…), plus les dégâts effectifs.
 *  `unitHp(id)` = PV d'un soldat (×1000, fiche roster).
 *
 *  Plafond : si les dégâts entrants d'un round dépassent les PV restants
 *  de la cible, le moteur l'anéantit et perd le surplus (combat.ts, étape
 *  5). Les PV restants sont alors répartis entre les attaquants au
 *  prorata de leurs dégâts bruts, en entiers, par plus grand reste (à
 *  reste égal : id d'attaquant croissant) — déterministe, et la somme
 *  des effectifs d'un round vaut exactement les PV perdus par la cible. */
export function squadReportAt(
  log: SimLogV4,
  done: number,
  unitHp: (id: string) => number | undefined,
): SquadStatLive[] {
  return accumulate(log, done, unitHp);
}

/** Répartit `cap` (entier) au prorata de `parts` (entiers > 0, ordre
 *  déterministe déjà fixé), par plus grand reste ; somme = cap exactement. */
function largestRemainder(cap: number, parts: readonly number[]): number[] {
  const total = parts.reduce((s, x) => s + x, 0);
  if (total <= 0) return parts.map(() => 0);
  const out = parts.map((x) => Math.floor((cap * x) / total));
  let left = cap - out.reduce((s, x) => s + x, 0);
  const order = parts
    .map((x, i) => ({ i, rem: (cap * x) % total }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k].i]++;
  return out;
}

function accumulate(
  log: SimLogV4,
  done: number,
  unitHp: ((id: string) => number | undefined) | null,
): SquadStatLive[] {
  const rows = new Map<
    string,
    {
      key: string;
      side: Side;
      id: string;
      stackId: string;
      ordinal: number;
      copies: number;
      count: number;
      lost: number;
      dealt: number;
      taken: number;
      dealtEff: number;
      takenEff: number;
      dealtShot: number;
      shots: number;
      hits: number;
      misses: number;
      distW: number;
      minDist: number | null;
      maxDist: number | null;
      wipedAt: number | null;
    }
  >();
  /* état « PV restants » par stack, règle du moteur (cf. stackStateAt) */
  const life = new Map<string, { hp: number; alive: number; carried: number }>();
  for (const [side, army] of [
    ["A", log.armyA],
    ["B", log.armyB],
  ] as const) {
    const sids = stackIdsOf(army);
    const copies = new Map<string, number>();
    for (const u of army) copies.set(u.id, (copies.get(u.id) ?? 0) + 1);
    army.forEach((u, ui) => {
      const key = side + ":" + sids[ui];
      rows.set(key, {
        key,
        side,
        id: u.id,
        stackId: sids[ui],
        ordinal: stackOrdinalOf(sids[ui]),
        copies: copies.get(u.id) ?? 1,
        count: u.count,
        lost: 0,
        dealt: 0,
        taken: 0,
        dealtEff: 0,
        takenEff: 0,
        dealtShot: 0,
        shots: 0,
        hits: 0,
        misses: 0,
        distW: 0,
        minDist: null,
        maxDist: null,
        wipedAt: null,
      });
      if (unitHp) {
        const hp = unitHp(u.id);
        if (hp === undefined || !(hp > 0)) throw new Error("PV inconnus : " + u.id);
        life.set(key, { hp, alive: u.count, carried: 0 });
      }
    });
  }
  const n = Math.max(0, Math.min(Math.floor(done), log.rounds.length));
  for (let ri = 0; ri < n; ri++) {
    const R = log.rounds[ri];
    /* dégâts bruts du round, par cible puis par attaquant */
    const inc = new Map<string, Map<string, number>>();
    for (const a of R.acts) {
      const src = rows.get(a.side + ":" + a.src);
      const tk = other(a.side) + ":" + a.tgt;
      const tgt = rows.get(tk);
      if (src) {
        src.dealt += a.dmg;
        if (SHOT_CAUSES.has(a.cause)) {
          src.dealtShot += a.dmg;
          const k = a.shots ?? 0;
          src.shots += k;
          src.hits += a.hits ?? 0;
          src.misses += a.misses ?? 0;
          if (a.dist !== undefined && k > 0) {
            src.distW += a.dist * k;
            src.minDist = src.minDist === null ? a.dist : Math.min(src.minDist, a.dist);
            src.maxDist = src.maxDist === null ? a.dist : Math.max(src.maxDist, a.dist);
          }
        }
      }
      if (tgt) tgt.taken += a.dmg;
      if (unitHp && src && tgt && a.dmg > 0) {
        if (!inc.has(tk)) inc.set(tk, new Map());
        const by = inc.get(tk)!;
        by.set(src.key, (by.get(src.key) ?? 0) + a.dmg);
      }
    }
    /* plafond aux PV restants, puis report (règle du moteur, étape 5) */
    for (const [tk, by] of inc) {
      const st = life.get(tk)!;
      const tgt = rows.get(tk)!;
      const srcs = [...by.keys()].sort();
      const raw = srcs.map((k) => by.get(k)!);
      const total = raw.reduce((s, x) => s + x, 0);
      const rem = st.alive * st.hp - st.carried;
      const eff = total <= rem ? raw : largestRemainder(Math.max(0, rem), raw);
      srcs.forEach((k, i) => {
        rows.get(k)!.dealtEff += eff[i];
        tgt.takenEff += eff[i];
      });
      const all = st.carried + total;
      const kills = Math.min(Math.floor(all / st.hp), st.alive);
      st.alive -= kills;
      st.carried = st.alive > 0 ? all - kills * st.hp : 0;
    }
    for (const [key, k] of Object.entries(R.losses)) {
      const row = rows.get(key);
      if (!row) continue;
      row.lost += k;
      if (row.lost >= row.count && row.wipedAt === null) row.wipedAt = R.r;
    }
  }
  return [...rows.values()].map(({ distW, ...r }) => ({
    ...r,
    meanDist: r.shots > 0 && r.minDist !== null ? Math.round(distW / r.shots) : null,
  }));
}

/** Soldats debout par camp : [départ, après round 1, …]. */
export function aliveSeries(log: SimLogV4): { A: number[]; B: number[] } {
  let a = log.armyA.reduce((s, u) => s + u.count, 0);
  let b = log.armyB.reduce((s, u) => s + u.count, 0);
  const out = { A: [a], B: [b] };
  for (const R of log.rounds) {
    for (const [key, n] of Object.entries(R.losses)) {
      if (key.startsWith("A:")) a -= n;
      else if (key.startsWith("B:")) b -= n;
    }
    out.A.push(a);
    out.B.push(b);
  }
  return out;
}

export interface StackState {
  readonly alive: number;
  /** PV restants de la stack (×1000) : vivants × PV − dégâts reportés */
  readonly hp: number;
  readonly hpMax: number;
  /** position (×1000) après `done` rounds */
  readonly pos: number;
  /** distance (×1000) à la stack ennemie vivante la plus proche, null si aucune */
  readonly nearest: number | null;
  /** dernier mouvement / action du round `done` (null au départ) */
  readonly move: string | null;
  readonly act: string | null;
}

/** État d'une stack après `done` rounds joués (0 = départ). Le report des
 *  dégâts suit la règle du moteur (reste = total − pertes × PV, remis à
 *  zéro à l'anéantissement) — lecture du log, aucune re-simulation. */
export function stackStateAt(log: SimLogV4, key: string, done: number, unitHp: number): StackState {
  const side = key[0] as Side;
  const id = key.slice(2); // stackId (id, ou id#n pour un doublon)
  const own = side === "A" ? log.armyA : log.armyB;
  const unit = own[stackIdsOf(own).indexOf(id)];
  const count = unit ? unit.count : 0;
  let alive = count,
    carried = 0;
  const n = Math.max(0, Math.min(done, log.rounds.length));
  const aliveOf = new Map<string, number>();
  for (const [s, army] of [
    ["A", log.armyA],
    ["B", log.armyB],
  ] as const) {
    const sids = stackIdsOf(army);
    army.forEach((u, ui) => aliveOf.set(s + ":" + sids[ui], u.count));
  }
  for (let r = 0; r < n; r++) {
    const R = log.rounds[r];
    let inc = 0;
    for (const a of R.acts) if (a.side !== side && a.tgt === id) inc += a.dmg;
    const kills = R.losses[key] ?? 0;
    if (inc > 0) {
      const total = carried + inc;
      alive -= kills;
      carried = alive > 0 ? total - kills * unitHp : 0;
    }
    for (const [k, v] of Object.entries(R.losses)) aliveOf.set(k, (aliveOf.get(k) ?? 0) - v);
  }
  const pos = n === 0 ? (log.start[key] ?? 0) : (log.rounds[n - 1].pos[key] ?? log.start[key] ?? 0);
  let nearest: number | null = null;
  const posMap = n === 0 ? log.start : log.rounds[n - 1].pos;
  for (const [k, v] of Object.entries(posMap)) {
    if (k[0] === side || (aliveOf.get(k) ?? 0) <= 0) continue;
    const d = Math.abs(v - pos);
    if (nearest === null || d < nearest) nearest = d;
  }
  let move: string | null = null,
    act: string | null = null;
  if (n > 0) {
    const R = log.rounds[n - 1];
    const m = R.moves.find((x) => x.side === side && x.id === id);
    if (m) move = m.from === m.to && m.kind === "avance" ? null : m.kind;
    const a = R.acts.find((x) => x.side === side && x.src === id);
    if (a) act = a.cause;
  }
  return {
    alive,
    hp: Math.max(0, alive * unitHp - carried),
    hpMax: count * unitHp,
    pos,
    nearest,
    move,
    act,
  };
}

/* ── Profil lisible d'une unité (fiche « Profil », lot L2) ───────────── */

/** Jauge 1–5, RELATIVE À L'ÂGE de l'unité (même méthode pour les trois). */
export type ProfileLevel = 1 | 2 | 3 | 4 | 5;
/** Portée en mots : contact (mêlée, choc), puis bornes ABSOLUES (même
 *  champ de bataille pour tous) : courte < 100, moyenne < 160, longue. */
export type ProfileReach = "contact" | "courte" | "moyenne" | "longue";
/** Familles nommées par « Fort contre / Faible contre » — chacune
 *  correspond à une règle v4 précise (voir `unitProfile`). */
export type ProfileFoe =
  | "cavalerie"
  | "tireurs"
  | "engins"
  | "lents"
  | "contact"
  | "anti-cavalerie"
  | "tireurs-rapides";
export type ProfileRole = "melee" | "shock" | "shooter" | "siege";
export interface UnitProfile {
  readonly attack: ProfileLevel;
  readonly protection: ProfileLevel;
  readonly speed: ProfileLevel;
  readonly reach: ProfileReach;
  readonly strong: readonly ProfileFoe[];
  readonly weak: readonly ProfileFoe[];
}
/** Champs de fiche roster utiles au profil (sous-ensemble de UnitSpec). */
export interface ProfileUnit {
  readonly id: string;
  readonly age: number;
  readonly hp: number;
  readonly armor: number;
  readonly speed: number;
  readonly range: number;
  readonly dps: number;
  readonly tags: readonly number[];
  readonly dpsByTag: Readonly<Record<string, number>>;
}
/** Constantes v4 relues (rules.ts) — passées par l'appelant pour que la
 *  brique reste sans import du moteur. */
export interface ProfileRules {
  readonly cavalryTag: number;
  readonly strongRatio: number;
}

export const REACH_SHORT_MAX = 100_000;
export const REACH_MEDIUM_MAX = 160_000;

/** Niveau 1–5 d'une valeur dans les valeurs de son âge : rang médian
 *  (strictement inférieurs + moitié des égaux) / effectif, par quintile. */
export function ageLevel(value: number, pool: readonly number[]): ProfileLevel {
  if (!pool.length) return 3;
  let below = 0,
    equal = 0;
  for (const v of pool) {
    if (v < value) below++;
    else if (v === value) equal++;
  }
  const q = (below + equal / 2) / pool.length;
  return Math.min(5, Math.max(1, 1 + Math.floor(q * 5))) as ProfileLevel;
}

/** Profil lisible : 3 jauges relatives à l'âge, portée en mots, contres.
 *  - Attaque = dégâts/s par soldat ; Vitesse = vitesse ; Protection =
 *    moyenne des rangs (PV par soldat, armure), puis même quintile.
 *  - Fort / Faible contre ne nomme QUE des règles du moteur v4 :
 *    anti-cavalerie (contre du dataset ≥ ratio fort → brise la charge) ;
 *    choc plein sur tireurs et engins ; tireur/engin pris au contact (dps
 *    réduit) ; tireur plus rapide que son poursuivant = intouchable en
 *    reculant (et l'inverse pour les troupes de contact). */
export function unitProfile(
  u: ProfileUnit,
  role: ProfileRole,
  roster: readonly ProfileUnit[],
  roleOf: (u: ProfileUnit) => ProfileRole,
  rules: ProfileRules,
): UnitProfile {
  const pool = roster.filter((x) => x.age === u.age);
  const same = pool.length ? pool : [u];
  const rank = (v: number, vals: number[]) => {
    let below = 0,
      equal = 0;
    for (const x of vals) {
      if (x < v) below++;
      else if (x === v) equal++;
    }
    return (below + equal / 2) / vals.length;
  };
  const hps = same.map((x) => x.hp),
    arms = same.map((x) => x.armor);
  const prot = (x: ProfileUnit) => (rank(x.hp, hps) + rank(x.armor, arms)) / 2;
  const braced = (x: ProfileUnit) => {
    const v = x.dpsByTag[String(rules.cavalryTag)];
    return v !== undefined && v >= x.dps * rules.strongRatio;
  };
  const shooting = role === "shooter" || role === "siege";
  const reach: ProfileReach = !shooting
    ? "contact"
    : u.range < REACH_SHORT_MAX
      ? "courte"
      : u.range < REACH_MEDIUM_MAX
        ? "moyenne"
        : "longue";
  const strong: ProfileFoe[] = [];
  const weak: ProfileFoe[] = [];
  if (role === "melee" && braced(u)) strong.push("cavalerie");
  if (role === "shock") strong.push("tireurs", "engins");
  else if (role === "melee") strong.push("tireurs");
  if (shooting && pool.some((x) => x !== u && !["shooter", "siege"].includes(roleOf(x)) && x.speed < u.speed))
    strong.push("lents");
  if (shooting) weak.push("contact");
  if ((role === "shock" || u.tags.includes(rules.cavalryTag)) && pool.some((x) => roleOf(x) === "melee" && braced(x)))
    weak.push("anti-cavalerie");
  if (!shooting && pool.some((x) => roleOf(x) === "shooter" && x.speed > u.speed)) weak.push("tireurs-rapides");
  return {
    attack: ageLevel(u.dps, same.map((x) => x.dps)),
    protection: ageLevel(prot(u), same.map(prot)),
    speed: ageLevel(u.speed, same.map((x) => x.speed)),
    reach,
    strong,
    weak,
  };
}

/* ── Placement automatique ───────────────────────────────────────────── */

const ROLE_ORDER: Record<string, number> = { melee: 0, shock: 0, shooter: 1, siege: 2 };
/** Placement par défaut (celui du duel v5) : mêlée et choc au centre,
 *  puis tireurs, siège aux ailes, en alternant droite / gauche à partir
 *  du centre. Renvoie la liste triée du haut (−z) vers le bas (+z). */
export function autoPlacement(
  list: readonly LabStack[],
  roleOf: (id: string) => string,
): LabStack[] {
  const ranked = list
    .map((u, ui) => ({ u, ui, r: ROLE_ORDER[roleOf(u.id)] ?? 0 }))
    .sort((a, b) => a.r - b.r || a.ui - b.ui);
  const out: LabStack[] = [];
  ranked.forEach((x, i) => {
    if (i === 0 || i % 2 === 1)
      out.push(x.u); // centre, puis à droite (+z, bas)
    else out.unshift(x.u); // à gauche (−z, haut)
  });
  return out;
}

/* ── Presets (compositions lisibles ; placement auto au chargement) ──── */

export interface LabPreset {
  readonly key: string;
  readonly name: string;
  readonly blurb: string;
  readonly lab: LabSetup;
}
const P3 = PREFIX + "3/";
const P2 = PREFIX + "2/";
const P1 = PREFIX + "1/";
const P4 = PREFIX + "4/";
const P5 = PREFIX + "5/";
export const LAB_PRESETS: readonly LabPreset[] = [
  {
    key: "grande-bataille",
    name: "Grande bataille",
    blurb: "Âge 3 · 6 types contre 7 · supply 79/79 · seed 18 (duel par défaut)",
    lab: {
      seed: 18,
      budget: null,
      A: [
        { id: P3 + "ee/pikeman", count: 23 },
        { id: P3 + "ee/crossbow", count: 14 },
        { id: P3 + "ew/longbow", count: 10 },
        { id: P3 + "ee/cuirassier", count: 6 },
        { id: P3 + "ee/catapult", count: 2 },
        { id: P3 + "ee/grenadier", count: 12 },
      ],
      B: [
        { id: P3 + "aw/janissary", count: 21 },
        { id: P3 + "aw/azap", count: 12 },
        { id: P3 + "aw/sarbaz", count: 11 },
        { id: P3 + "aw/oglan", count: 6 },
        { id: P3 + "aw/mamluk", count: 3 },
        { id: P3 + "aw/elephant", count: 2 },
        { id: P3 + "aw/ballista", count: 3 },
      ],
    },
  },
  {
    key: "duel-42",
    name: "Duel historique",
    blurb: "Le premier duel du labo : piquiers et archers longs contre chevaliers · seed 42",
    lab: {
      seed: 42,
      budget: null,
      A: [
        { id: P3 + "ew/longbow", count: 12 },
        { id: P3 + "ew/pikeman", count: 12 },
      ],
      B: [{ id: P3 + "ee/knight", count: 8 }],
    },
  },
  {
    key: "charge-piques",
    name: "Charge contre piques",
    blurb: "Âge 3 · hussards ailés et cuirassiers contre un carré de piques · seed 11",
    lab: {
      seed: 11,
      budget: null,
      A: [
        { id: P3 + "ee/husaria", count: 8 },
        { id: P3 + "ew/cuirassier", count: 6 },
        { id: P3 + "ew/musketeer", count: 12 },
      ],
      B: [
        { id: P3 + "ew/pikeman", count: 16 },
        { id: P3 + "ew/halberdier", count: 8 },
        { id: P3 + "ew/longbow", count: 10 },
      ],
    },
  },
  {
    key: "canons-samourais",
    name: "Canons et samouraïs",
    blurb:
      "Âge 3 · canons et mousquets tenus par des hallebardes face à l'assaut samouraï · seed 23",
    lab: {
      seed: 23,
      budget: null,
      A: [
        { id: P3 + "ew/cannon/elevation", count: 2 },
        { id: P3 + "ew/musketeer", count: 14 },
        { id: P3 + "ew/halberdier", count: 12 },
      ],
      B: [
        { id: P3 + "ae/samurai", count: 16 },
        { id: P3 + "ae/samurai_mounted", count: 8 },
        { id: P3 + "ae/bowman", count: 12 },
      ],
    },
  },
  {
    key: "pluie-de-fleches",
    name: "Pluie de flèches",
    blurb:
      "Âge 2 · peu d'archers qui reculent en tirant contre une cavalerie deux fois plus chère · seed 12",
    lab: {
      seed: 12,
      budget: null,
      A: [
        { id: P2 + "e/archer", count: 12 },
        { id: P2 + "e/swordman", count: 8 },
      ],
      B: [
        { id: P2 + "a/horseman", count: 10 },
        { id: P2 + "a/lance_knight_heavy", count: 10 },
        { id: P2 + "a/mounted_archer", count: 4 },
      ],
    },
  },
  /* m30 (17/12/2026) : duels des âges 1 à 5 (le roster de simulation
     s'arrête à l'âge 5). Validés par checkLab + simulateV4 (tests presets). */
  {
    key: "loi-massue",
    name: "La loi de la massue",
    blurb: "Âge 1 · 22 porteurs de massue et frondeurs contre 32 guerriers · seed 7",
    lab: {
      seed: 7,
      budget: null,
      A: [
        { id: P1 + "maceman", count: 14 },
        { id: P1 + "slinger", count: 8 },
      ],
      B: [
        { id: P1 + "warrior", count: 20 },
        { id: P1 + "slinger", count: 12 },
      ],
    },
  },
  {
    key: "mur-legion",
    name: "Le mur de la légion",
    blurb: "Âge 2 · légionnaires et archers contre haches, cavaliers et archers d'Asie · seed 5",
    lab: {
      seed: 5,
      budget: null,
      A: [
        { id: P2 + "e/legioneer", count: 18 },
        { id: P2 + "e/archer", count: 10 },
      ],
      B: [
        { id: P2 + "e/axeman", count: 14 },
        { id: P2 + "e/horseman", count: 6 },
        { id: P2 + "a/archer_light", count: 6 },
      ],
    },
  },
  {
    key: "elephants-canons",
    name: "Éléphants contre canons",
    blurb: "Âge 3 · éléphants en armure et sipakhs contre strelets, hallebardes et canons · seed 3",
    lab: {
      seed: 3,
      budget: null,
      A: [
        { id: P3 + "aw/elephant_armored", count: 3 },
        { id: P3 + "aw/elephant_archer", count: 2 },
        { id: P3 + "aw/sipah", count: 6 },
      ],
      B: [
        { id: P3 + "ee/strelets", count: 14 },
        { id: P3 + "ee/halberdier", count: 12 },
        { id: P3 + "ee/cannon/elevation", count: 2 },
      ],
    },
  },
  {
    key: "premiers-chars",
    name: "Les premiers chars",
    blurb:
      "Âge 4 · chars Rhombus et Arditi contre lance-flammes, mortiers et lance-grenades · seed 14",
    lab: {
      seed: 14,
      budget: null,
      A: [
        { id: P4 + "gb/tank_mark", count: 2 },
        { id: P4 + "it/stormtrooper", count: 12 },
      ],
      B: [
        { id: P4 + "de/firewatch_heavy", count: 14 },
        { id: P4 + "hu/mortar", count: 6 },
        { id: P4 + "it/grenadetrower", count: 4 },
      ],
    },
  },
  {
    key: "sables-tachankas",
    name: "Sables et tachankas",
    blurb: "Âge 4 · Gardiens des Sables et uhlans contre tachankas et gardes montés · seed 21",
    lab: {
      seed: 21,
      budget: null,
      A: [
        { id: P4 + "ps/camel_machinegun", count: 4 },
        { id: P4 + "pl/horseman", count: 8 },
      ],
      B: [
        { id: P4 + "plu/tachanka", count: 4 },
        { id: P4 + "chn/guard_mounted", count: 8 },
      ],
    },
  },
  {
    key: "chasseurs-de-chars",
    name: "Chasseurs de chars",
    blurb:
      "Âge 5 · deux chars lourds et leur infanterie contre fusils antichars et lance-grenades · seed 31",
    lab: {
      seed: 31,
      budget: null,
      A: [
        { id: P5 + "tank_heavy/elevation", count: 2 },
        { id: P5 + "soldier", count: 16 },
      ],
      B: [
        { id: P5 + "atr", count: 6 },
        { id: P5 + "faustpatrone", count: 4 },
        { id: P5 + "submachine", count: 10 },
        { id: P5 + "machinegunner", count: 2 },
      ],
    },
  },
];

/** Composition d'un log (ordre du log, sans placement). */
export function labOfLog(log: SimLogV4): LabSetup {
  return {
    seed: log.seed,
    budget: log.budgetSupply,
    A: log.armyA.map((u) => ({ id: u.id, count: u.count })),
    B: log.armyB.map((u) => ({ id: u.id, count: u.count })),
  };
}

/** Même composition (mêmes stacks, effectifs, seed, budget), placement ignoré. */
export function sameBattle(a: LabSetup, b: LabSetup): boolean {
  const norm = (l: readonly LabStack[]) =>
    l
      .map((u) => u.id + "*" + u.count)
      .sort()
      .join(",");
  return (
    a.seed === b.seed &&
    (a.budget ?? 0) === (b.budget ?? 0) &&
    norm(a.A) === norm(b.A) &&
    norm(a.B) === norm(b.B)
  );
}

/* Constantes v4 du profil (relues, pas recopiées) — exposées au bundle
   page par `export *` (lab/entry.ts) pour `unitProfile`. */
export { CAVALRY_TAG, STRONG_COUNTER_RATIO } from "../src/v4/rules.ts";
