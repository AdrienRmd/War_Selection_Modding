/** Steam Charts — logique pure (sans I/O), partagée par la page /steam,
 *  l'endpoint d'ingestion et le script de collecte (testée par
 *  tests/steam.test.ts).
 *
 *  Sources AUTORISÉES uniquement :
 *   - API Steam officielle ISteamUserStats/GetNumberOfCurrentPlayers
 *     (appid 1022450, sans clé) → échantillons « api » ;
 *   - seed mensuel fourni par l'utilisateur (TSV) → mois historiques +
 *     en-tête live du jour (joueurs, pic 24 h, record absolu).
 *  Aucun scraping de site tiers. */

export const STEAM_APP_ID = 1022450;
export const STEAM_API_URL = `https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${STEAM_APP_ID}`;

export interface SteamSample {
  /** Secondes Unix (UTC). */
  ts: number;
  players: number;
  source?: "api" | "seed";
}

export interface SteamMonth {
  /** AAAA-MM (UTC). */
  month: string;
  avg: number;
  gain: number | null;
  gainPct: number | null;
  peak: number;
  /** « seed » (historique utilisateur) ou « samples » (calculé depuis la collecte). */
  source: "seed" | "samples";
}

export interface SteamSeedHeader {
  /** Date AAAA-MM-JJ de l'en-tête live. */
  date: string;
  players: number;
  peak24h: number;
  record: number;
}

export interface SteamSeed {
  months: SteamMonth[];
  header: SteamSeedHeader | null;
}

/* ------------------------------------------------------------------ */
/* Seed TSV utilisateur                                                */
/* ------------------------------------------------------------------ */

const num = (s: string): number | null => {
  const t = s.trim().replace("%", "").replace(",", ".");
  if (t === "" || t === "-" || t === "—") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** Parse le seed : lignes « AAAA-MM \t moyenne \t gain \t %gain \t pic »,
 *  commentaires « # » (dont l'en-tête live : « En-tête live fourni le
 *  2026-12-02 : 666 joueurs … pic 24 h = 878 · record absolu = 1984 »). */
export function parseSteamSeed(text: string): SteamSeed {
  const months: SteamMonth[] = [];
  let header: SteamSeedHeader | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      const m = line.match(
        /(\d{4}-\d{2}-\d{2})\s*:\s*(\d+)\s*joueurs.*?pic 24 h\s*=\s*(\d+).*?record absolu\s*=\s*(\d+)/i,
      );
      if (m) header = { date: m[1]!, players: +m[2]!, peak24h: +m[3]!, record: +m[4]! };
      continue;
    }
    const cols = line.split("\t");
    if (cols.length < 5 || !/^\d{4}-\d{2}$/.test(cols[0]!.trim())) continue;
    const avg = num(cols[1]!);
    const peak = num(cols[4]!);
    if (avg === null || peak === null) continue;
    months.push({
      month: cols[0]!.trim(),
      avg,
      gain: num(cols[2]!),
      gainPct: num(cols[3]!),
      peak: Math.round(peak),
      source: "seed",
    });
  }
  months.sort((a, b) => (a.month < b.month ? 1 : -1));
  return { months, header };
}

/* ------------------------------------------------------------------ */
/* Agrégats                                                            */
/* ------------------------------------------------------------------ */

export const monthOf = (ts: number): string => new Date(ts * 1000).toISOString().slice(0, 7);

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Tableau mensuel (desc) : mois du seed + mois couverts seulement par la
 *  collecte (moyenne/pic des échantillons « api »), gains recalculés pour
 *  ces derniers par rapport au mois précédent. Le seed fait foi pour ses mois. */
export function buildMonthlyTable(seedMonths: SteamMonth[], samples: SteamSample[]): SteamMonth[] {
  const byMonth = new Map<string, SteamMonth>();
  for (const m of seedMonths) byMonth.set(m.month, m);
  const groups = new Map<string, number[]>();
  for (const s of samples) {
    if (s.source === "seed") continue;
    const k = monthOf(s.ts);
    if (byMonth.has(k)) continue;
    const g = groups.get(k) ?? [];
    g.push(s.players);
    groups.set(k, g);
  }
  for (const [month, values] of groups) {
    byMonth.set(month, {
      month,
      avg: round1(values.reduce((a, b) => a + b, 0) / values.length),
      gain: null,
      gainPct: null,
      peak: Math.max(...values),
      source: "samples",
    });
  }
  const asc = [...byMonth.values()].sort((a, b) => (a.month < b.month ? -1 : 1));
  for (let i = 1; i < asc.length; i++) {
    const cur = asc[i]!;
    if (cur.source !== "samples") continue;
    const prev = asc[i - 1]!;
    cur.gain = round1(cur.avg - prev.avg);
    cur.gainPct = prev.avg > 0 ? round2(((cur.avg - prev.avg) / prev.avg) * 100) : null;
  }
  return asc.reverse();
}

export interface SteamSummary {
  current: { players: number; ts: number; source: "api" | "seed" } | null;
  peak24h: number | null;
  record: number | null;
}

/** Cartes d'en-tête : dernier échantillon, pic sur 24 h glissantes (échantillons
 *  + pic de l'en-tête seed s'il date de moins de 24 h), record absolu (max du
 *  record seed, des pics mensuels et des échantillons). */
export function steamSummary(
  samples: SteamSample[],
  months: SteamMonth[],
  header: (SteamSeedHeader & { ts: number }) | null,
  nowSec: number,
): SteamSummary {
  const sorted = [...samples].sort((a, b) => a.ts - b.ts);
  const last = sorted.at(-1);
  const since = nowSec - 24 * 3600;
  const recent = sorted.filter((s) => s.ts >= since).map((s) => s.players);
  if (header && header.ts >= since) recent.push(header.peak24h);
  const candidates = [
    ...(header ? [header.record] : []),
    ...months.map((m) => m.peak),
    ...sorted.map((s) => s.players),
  ];
  return {
    current: last ? { players: last.players, ts: last.ts, source: last.source ?? "api" } : null,
    peak24h: recent.length ? Math.max(...recent) : null,
    record: candidates.length ? Math.max(...candidates) : null,
  };
}

/* ------------------------------------------------------------------ */
/* Plages du graphique                                                 */
/* ------------------------------------------------------------------ */

export const STEAM_RANGES = ["48h", "7d", "30d", "all"] as const;
export type SteamRange = (typeof STEAM_RANGES)[number];
export const RANGE_SECONDS: Record<Exclude<SteamRange, "all">, number> = {
  "48h": 48 * 3600,
  "7d": 7 * 86400,
  "30d": 30 * 86400,
};

export function samplesInRange(samples: SteamSample[], range: SteamRange, nowSec: number) {
  const sorted = [...samples].sort((a, b) => a.ts - b.ts);
  if (range === "all") return sorted;
  const since = nowSec - RANGE_SECONDS[range];
  return sorted.filter((s) => s.ts >= since);
}

/** Plages utiles selon les données : 48 h toujours ; une plage plus large
 *  n'est proposée que si des échantillons existent au-delà de la précédente ;
 *  « tout » dès qu'il existe au moins un échantillon. */
export function availableRanges(samples: SteamSample[], nowSec: number): SteamRange[] {
  if (samples.length === 0) return [];
  const oldest = Math.min(...samples.map((s) => s.ts));
  const age = nowSec - oldest;
  const out: SteamRange[] = ["48h"];
  if (age > RANGE_SECONDS["48h"]) out.push("7d");
  if (age > RANGE_SECONDS["7d"]) out.push("30d");
  out.push("all");
  return out;
}

/* ------------------------------------------------------------------ */
/* Ingestion (validation stricte du corps POST /api/steam/ingest)       */
/* ------------------------------------------------------------------ */

export interface SteamIngest {
  samples: Required<SteamSample>[];
  months: SteamMonth[];
  meta: Record<string, string>;
}

const META_KEYS = new Set(["seed_header"]);
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const isNum = (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e7;

/** Valide le corps d'ingestion ; lève une Error lisible sinon. Bornes :
 *  ≤ 500 échantillons, ≤ 240 mois, joueurs 0..1 000 000, ts 2019..2100. */
export function validateSteamIngest(body: unknown): SteamIngest {
  if (!body || typeof body !== "object") throw new Error("corps JSON objet attendu");
  const b = body as Record<string, unknown>;
  const rawSamples = b.samples ?? [];
  const rawMonths = b.months ?? [];
  const rawMeta = b.meta ?? {};
  if (!Array.isArray(rawSamples) || rawSamples.length > 500) throw new Error("samples invalide");
  if (!Array.isArray(rawMonths) || rawMonths.length > 240) throw new Error("months invalide");
  if (!rawMeta || typeof rawMeta !== "object" || Array.isArray(rawMeta))
    throw new Error("meta invalide");
  const samples = rawSamples.map((s, i) => {
    const o = s as Record<string, unknown>;
    if (!isInt(o.ts, 1546300800, 4102444800) || !isInt(o.players, 0, 1_000_000))
      throw new Error(`échantillon ${i} invalide`);
    const source = o.source === "seed" ? "seed" : "api";
    return { ts: o.ts, players: o.players, source } as Required<SteamSample>;
  });
  const months = rawMonths.map((m, i) => {
    const o = m as Record<string, unknown>;
    if (typeof o.month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(o.month))
      throw new Error(`mois ${i} invalide`);
    if (!isNum(o.avg) || (o.avg as number) < 0 || !isInt(o.peak, 0, 1_000_000))
      throw new Error(`mois ${i} invalide`);
    if (o.gain !== null && o.gain !== undefined && !isNum(o.gain))
      throw new Error(`mois ${i} : gain`);
    if (o.gainPct !== null && o.gainPct !== undefined && !isNum(o.gainPct))
      throw new Error(`mois ${i} : gainPct`);
    return {
      month: o.month,
      avg: o.avg as number,
      gain: (o.gain as number | null | undefined) ?? null,
      gainPct: (o.gainPct as number | null | undefined) ?? null,
      peak: o.peak as number,
      source: "seed",
    } satisfies SteamMonth;
  });
  const meta: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawMeta as Record<string, unknown>)) {
    if (!META_KEYS.has(k) || typeof v !== "string" || v.length > 2000)
      throw new Error(`meta ${k} invalide`);
    meta[k] = v;
  }
  return { samples, months, meta };
}

/** Extrait player_count de la réponse officielle Steam (result 1 = OK). */
export function parseSteamPlayerCount(json: unknown): number {
  const r = (json as { response?: { player_count?: unknown; result?: unknown } })?.response;
  if (!r || r.result !== 1 || !isInt(r.player_count, 0, 1_000_000))
    throw new Error("réponse Steam inattendue");
  return r.player_count;
}

/** Horodatage (s) d'un en-tête seed : midi UTC du jour indiqué (l'heure
 *  exacte n'est pas fournie — « il y a une heure » au moment de l'envoi). */
export function seedHeaderTs(header: SteamSeedHeader): number {
  return Math.floor(Date.parse(`${header.date}T12:00:00Z`) / 1000);
}

/** Largeur estimée (px) d'un libellé d'axe en police système `fontSize` :
 *  CJK ≈ 1 em, autres ≈ 0,62 em (majorant prudent pour chiffres/latin). */
export function estimateLabelWidth(label: string, fontSize = 11): number {
  let w = 0;
  for (const ch of label) w += /[⺀-鿿＀-￯]/.test(ch) ? fontSize : fontSize * 0.62;
  return Math.ceil(w);
}

/** Abscisses des graduations X sans chevauchement (mission 5, 02/12) : nombre
 *  de ticks déduit de la largeur réelle du tracé. Les extrêmes sont ancrés
 *  start/end, les intermédiaires centrés : deux ticks voisins doivent être
 *  séparés d'au moins 1,5 × labelW + gap (cas extrême ↔ voisin centré).
 *  `snap` (ex. les mois de la vue mensuelle) : chaque tick est recalé sur le
 *  point de données le plus proche, doublons retirés. */
export function axisTicks(
  xMin: number,
  xMax: number,
  plotW: number,
  labelW: number,
  opts: { gap?: number; max?: number; snap?: number[] } = {},
): number[] {
  const gap = opts.gap ?? 14;
  const max = opts.max ?? 6;
  if (!(xMax > xMin) || plotW <= 0) return [xMin];
  let n = 2;
  for (let k = max; k >= 3; k--) {
    if (plotW / (k - 1) >= 1.5 * labelW + gap) {
      n = k;
      break;
    }
  }
  if (n === 2 && plotW < 2 * labelW + gap) return [xMin];
  let ticks = Array.from({ length: n }, (_, i) => xMin + ((xMax - xMin) * i) / (n - 1));
  const snap = opts.snap;
  if (snap?.length) {
    ticks = ticks.map((t) => snap.reduce((b, p) => (Math.abs(p - t) < Math.abs(b - t) ? p : b)));
    ticks = ticks.filter((t, i) => i === 0 || t !== ticks[i - 1]);
  }
  return ticks;
}
