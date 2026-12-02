/** Steam Charts — accès D1 (lecture page /steam, écriture ingestion).
 *  SQL paramétré écrit à la main (convention du repo, cf. db/schema.ts) ;
 *  moyennes/gains stockés en entiers (×10, % ×100). */
import { bindings } from "@/lib/atlas-server";
import {
  buildMonthlyTable,
  steamSummary,
  type SteamIngest,
  type SteamMonth,
  type SteamSample,
  type SteamSeedHeader,
  type SteamSummary,
} from "@/lib/steam";

interface D1Statement {
  bind: (...values: unknown[]) => D1Statement;
  run: () => Promise<{ meta: { changes: number } }>;
  all: <T>() => Promise<{ results: T[] }>;
}
interface D1Like {
  prepare: (sql: string) => D1Statement;
  batch: (statements: D1Statement[]) => Promise<unknown>;
}

const db = () => bindings().DB as unknown as D1Like;

export interface SteamPageData {
  samples: SteamSample[];
  months: SteamMonth[];
  summary: SteamSummary;
  nowSec: number;
}

type MonthRow = {
  month: string;
  avg_players_x10: number;
  gain_x10: number | null;
  gain_pct_x100: number | null;
  peak: number;
};

/** Données de la page ; `null` si les tables ne sont pas encore migrées
 *  (0017 non appliquée) — la page affiche alors un état vide, jamais une 500. */
export async function readSteamData(
  nowSec = Math.floor(Date.now() / 1000),
): Promise<SteamPageData | null> {
  try {
    const d = db();
    const [s, m, meta] = await Promise.all([
      d
        .prepare("SELECT ts, players, source FROM steam_samples ORDER BY ts ASC")
        .all<{ ts: number; players: number; source: "api" | "seed" }>(),
      d
        .prepare(
          "SELECT month, avg_players_x10, gain_x10, gain_pct_x100, peak FROM steam_monthly ORDER BY month DESC",
        )
        .all<MonthRow>(),
      d.prepare("SELECT key, value FROM steam_meta").all<{ key: string; value: string }>(),
    ]);
    const samples: SteamSample[] = (s.results ?? []).map((r) => ({
      ts: r.ts,
      players: r.players,
      source: r.source === "seed" ? "seed" : "api",
    }));
    const seedMonths: SteamMonth[] = (m.results ?? []).map((r) => ({
      month: r.month,
      avg: r.avg_players_x10 / 10,
      gain: r.gain_x10 === null ? null : r.gain_x10 / 10,
      gainPct: r.gain_pct_x100 === null ? null : r.gain_pct_x100 / 100,
      peak: r.peak,
      source: "seed",
    }));
    let header: (SteamSeedHeader & { ts: number }) | null = null;
    const raw = (meta.results ?? []).find((r) => r.key === "seed_header")?.value;
    if (raw) {
      try {
        header = JSON.parse(raw) as SteamSeedHeader & { ts: number };
      } catch {
        header = null;
      }
    }
    const months = buildMonthlyTable(seedMonths, samples);
    return { samples, months, summary: steamSummary(samples, months, header, nowSec), nowSec };
  } catch (e) {
    console.warn("[steam] lecture impossible (migration 0017 appliquée ?)", e);
    return null;
  }
}

/** Upsert idempotent (échantillons par ts, mois par AAAA-MM, méta par clé). */
export async function ingestSteam(
  input: SteamIngest,
): Promise<{ samples: number; months: number; meta: number }> {
  const d = db();
  const now = new Date().toISOString();
  const statements: D1Statement[] = [
    ...input.samples.map((s) =>
      d
        .prepare(
          `INSERT INTO steam_samples (ts, players, source) VALUES (?, ?, ?)
           ON CONFLICT(ts) DO UPDATE SET players = excluded.players, source = excluded.source`,
        )
        .bind(s.ts, s.players, s.source),
    ),
    ...input.months.map((m) =>
      d
        .prepare(
          `INSERT INTO steam_monthly (month, avg_players_x10, gain_x10, gain_pct_x100, peak, source)
           VALUES (?, ?, ?, ?, ?, 'seed')
           ON CONFLICT(month) DO UPDATE SET avg_players_x10 = excluded.avg_players_x10,
             gain_x10 = excluded.gain_x10, gain_pct_x100 = excluded.gain_pct_x100,
             peak = excluded.peak, source = excluded.source`,
        )
        .bind(
          m.month,
          Math.round(m.avg * 10),
          m.gain === null ? null : Math.round(m.gain * 10),
          m.gainPct === null ? null : Math.round(m.gainPct * 100),
          m.peak,
        ),
    ),
    ...Object.entries(input.meta).map(([k, v]) =>
      d
        .prepare(
          `INSERT INTO steam_meta (key, value, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        )
        .bind(k, v, now),
    ),
  ];
  if (statements.length) await d.batch(statements);
  return {
    samples: input.samples.length,
    months: input.months.length,
    meta: Object.keys(input.meta).length,
  };
}

/** Compteur live (GET /api/steam/live, polling léger de la page /steam) :
 *  dernier relevé, pic 24 h glissantes, record absolu — mêmes règles que
 *  `steamSummary`, en 4 requêtes agrégées (pas de lecture de tout l'historique). */
export async function readSteamLive(
  nowSec = Math.floor(Date.now() / 1000),
): Promise<SteamSummary | null> {
  try {
    const d = db();
    const since = nowSec - 24 * 3600;
    const [last, recent, maxAll, meta] = await Promise.all([
      d
        .prepare("SELECT ts, players, source FROM steam_samples ORDER BY ts DESC LIMIT 1")
        .all<{ ts: number; players: number; source: string }>(),
      d
        .prepare("SELECT MAX(players) AS m FROM steam_samples WHERE ts >= ?")
        .bind(since)
        .all<{ m: number | null }>(),
      d
        .prepare(
          "SELECT MAX(m) AS m FROM (SELECT MAX(players) AS m FROM steam_samples UNION ALL SELECT MAX(peak) AS m FROM steam_monthly)",
        )
        .all<{ m: number | null }>(),
      d
        .prepare("SELECT value FROM steam_meta WHERE key = 'seed_header'")
        .all<{ value: string }>(),
    ]);
    let header: (SteamSeedHeader & { ts: number }) | null = null;
    const raw = meta.results?.[0]?.value;
    if (raw) {
      try {
        header = JSON.parse(raw) as SteamSeedHeader & { ts: number };
      } catch {
        header = null;
      }
    }
    const l = last.results?.[0];
    const peaks = [recent.results?.[0]?.m ?? null];
    if (header && header.ts >= since) peaks.push(header.peak24h);
    const records = [maxAll.results?.[0]?.m ?? null, header?.record ?? null];
    const max = (xs: (number | null)[]) => {
      const v = xs.filter((x): x is number => typeof x === "number");
      return v.length ? Math.max(...v) : null;
    };
    return {
      current: l
        ? { players: l.players, ts: l.ts, source: l.source === "seed" ? "seed" : "api" }
        : null,
      peak24h: max(peaks),
      record: max(records),
    };
  } catch (e) {
    console.warn("[steam] lecture live impossible", e);
    return null;
  }
}
