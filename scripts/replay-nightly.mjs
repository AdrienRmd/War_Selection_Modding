#!/usr/bin/env node
// replay-nightly.mjs — récolte automatique des replays (socle SITE, mission
// 07/11 ; option B de l'étude ~/War-Selection/docs/2026-11-07-etude-recolte-
// auto-replays.md). Appelé par scripts/replay-nightly.sh (flock, rapports) ;
// CONVENTION ws-data (cron 02:30 UTC) :
//
//   node --import tsx scripts/replay-nightly.mjs [--dry-run] [--resume]
//        [--backfill N] [--max-fetch N] [--index-url URL] [--api-base URL]
//        [--ingest-url URL] [--state PATH] [--context PATH]
//        [--index-ttl MIN] [--benchmarks-refresh]
//
// Étapes :
//   1. GET index ws-stats (saveFile) avec ETag If-None-Match → 304 = rien.
//   2. Diff codes inconnus vs état local (fichier JSON d'état, cf. --state).
//   3. Pour chaque code (du plus récent au plus ancien — politesse) :
//      GET games-api (délai inter-req ≥ 1 s, disjoncteur 429 : pauses
//      5→15→30 min, max 3 puis échec propre — patron wus-lib) → parse local
//      (lib/replay via tsx, context wus local) → digest → POST
//      $INGEST_URL/api/replay/ingest (header X-Ingest-Secret).
//
//   4. Fin de run, SEULEMENT avec --benchmarks-refresh (best effort) : POST
//      /api/replay/benchmarks-refresh — tranches benchmarks « all » sous
//      garde 60 min côté site. Par défaut depuis le 16/12/2026 : rien ici,
//      cron horaire scripts/rebuild-replay-benchmarks.mjs --all-only (Node).
//
// Garde-fous : --dry-run (aucune écriture réseau ni état), plafonds
// --backfill (défaut 300) et --max-fetch, garde disque (> 90 % sur le FS de
// l'état → backfill sauté + avertissement), UA identifiable, JAMAIS de
// contournement de défi humain, codes historiques « # » ignorés.
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";

const UA = "ws-atlas-replay-nightly/1.0 (+https://stats.warselection.fr)";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const DRY_RUN = flag("dry-run");
const RESUME = flag("resume");
const BACKFILL = Math.max(1, Number(opt("backfill", "300")) || 300);
const MAX_FETCH = Math.max(1, Number(opt("max-fetch", String(BACKFILL))) || BACKFILL);
// Index espacé (09/12) : intervalle MINIMAL entre deux GET de l'index
// ws-stats (~3,1 Mo brotli/requête, ETag change en < 90 min). Défaut 0 =
// à chaque run (comportement historique). En cron */5 : --index-ttl 15 →
// index ≤ 1 fois/15 min ; entre-temps le run ne traite que la file pending.
// Tolérance 60 s : l'index posé à hh:00:0x est re-demandé au run de hh:15.
const INDEX_TTL_MS = Math.max(0, Number(opt("index-ttl", "0")) || 0) * 60_000;
const INDEX_TTL_SLACK_MS = 60_000;
// Parse KO (09/12) : un code qui échoue au parse est remis en FIN de file
// (la tête avance) ; au MAX_PARSE_ATTEMPTS-ième échec il est clos
// « parse-failed » (même modèle que skipped-invalid : marqué vu, raison
// tracée dans state.parseFailed). Avant : il restait en tête de pending et
// bouchait la file (27 codes « Bad escaped character », 14 runs/14).
const MAX_PARSE_ATTEMPTS = 3;
const INDEX_URL = opt("index-url", "https://ws-stats.pl/saveFile");
const API_BASE = opt("api-base", "https://games-api.warselect.io/getByReplay?code=");
const INGEST_URL = opt("ingest-url", "http://127.0.0.1:8787/api/replay/ingest");
// Refonte M6 : résumé numérique du run POSTé à /admin/ingest/api/report
// (supervision /admin/ingest) — best effort, --no-site-report coupe.
const SITE_REPORT_URL = opt("site-report-url", new URL("/admin/ingest/api/report", INGEST_URL).href);
const SITE_REPORT = !flag("no-site-report");
// Benchmarks « all » : 16/12/2026 (correctif P1 fuite workerd v317), le
// recalcul ne passe PLUS par le worker par défaut — il laissait ≈ 230 Mo de
// déchets V8 jamais collectés par refresh. Il tourne en cron horaire sous
// Node : scripts/rebuild-replay-benchmarks.mjs --all-only (verrou
// ws-d1-ecriture). --benchmarks-refresh réactive l'ancien appel
// POST /api/replay/benchmarks-refresh (garde 60 min côté site), usage
// manuel / repli uniquement ; --no-benchmarks-refresh reste accepté (no-op).
const BENCHMARKS_REFRESH_URL = opt(
  "benchmarks-refresh-url",
  new URL("/api/replay/benchmarks-refresh", INGEST_URL).href,
);
const BENCHMARKS_REFRESH = flag("benchmarks-refresh") && !flag("no-benchmarks-refresh");
const STATE_PATH = opt(
  "state",
  "/home/ubuntu/War-Selection/datasets/replays/auto-ingest/state.json",
);
const CONTEXT_PATH = opt(
  "context",
  "/home/ubuntu/War-Selection/datasets/served/content/context.json",
);
// Tests : pauses/disjoncteur raccourcis via env (jamais en cron).
const PAUSES_MS = String(process.env.REPLAY_429_PAUSES_MS || "300000,900000,1800000")
  .split(",")
  .map((v) => Number(v.trim()))
  .filter((n) => Number.isFinite(n) && n >= 0);
const MAX_PAUSES = PAUSES_MS.length;
// Seuils du disjoncteur (patron wus-lib : 15 consécutifs / 50 cumulés) —
// surcharge de TEST UNIQUEMENT (jamais en cron) : REPLAY_429_CONSEC,
// REPLAY_429_CUMUL, REPLAY_429_PAUSES_MS (ms, virgules).
const THRESHOLD_CONSEC = Number(process.env.REPLAY_429_CONSEC || "15") || 15;
const THRESHOLD_CUMUL = Number(process.env.REPLAY_429_CUMUL || "50") || 50;
const MIN_DELAY_MS = Number(process.env.REPLAY_MIN_DELAY_MS || "1000");
// Garde disque : backfill sauté au-delà de ce % (défaut 90). Surcharge de
// TEST UNIQUEMENT (jamais en cron) : REPLAY_DISK_MAX_PCT — sans elle, la suite
// vitest échoue dès que la racine dépasse 90 % (état dans tmpdir()).
const DISK_MAX_PCT = Number(process.env.REPLAY_DISK_MAX_PCT || "90") || 90;
// IndexNow (02/12) : ping best-effort des profils joueurs NOUVEAUX du run.
// Clé = celle déjà servie par le site (public/<clé>.txt, commit a3a4041 —
// keyLocation https://stats.warselection.fr/<clé>.txt). --no-indexnow coupe.
const SITE_ORIGIN = "https://stats.warselection.fr";
const INDEXNOW = !flag("no-indexnow");
const INDEXNOW_ENDPOINT = opt("indexnow-endpoint", "https://api.indexnow.org/indexnow");
const INDEXNOW_BATCH = 10000; // limite protocole : 10 000 URL par POST
const INDEXNOW_TIMEOUT_MS = 10000;
const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const D1_DIR = path.join(REPO_ROOT, ".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
const D1_SQLITE = opt("d1-sqlite", process.env.REPLAY_D1_SQLITE || null);

const startedAt = Date.now();
const REPORT_FILE = opt("report-file", null);
const report = {
  runId: new Date().toISOString(),
  dryRun: DRY_RUN,
  resume: RESUME,
  durationMs: null,
  index: { status: null, etag: null, etagReused: null, entries: 0, skippedTtl: false },
  disk: { usedPct: null, backfillSkipped: false },
  fetches: 0,
  ingest: { created: 0, conflict: 0, errors: 0, http4xx: 0, http5xx: 0 },
  // Refonte M6 : file restante après le run (codes pending de l'état).
  pendingTotal: null,
  indexnow: { enabled: false, newProfiles: 0, submitted: 0, batches: [] },
  benchmarks: { status: null, durationMs: null },
  transient: 0,
  skippedInvalid: 0,
  // Parse KO remis en fin de file / clos définitivement (parse-failed).
  parseRequeued: 0,
  parseFailedClosed: 0,
  warnings: [],
  parse: { ok: 0, failed: 0 },
  newCodes: 0,
  processed: 0,
  errors: [],
};

const log = (msg) => console.log(`[replay-nightly] ${msg}`);
/** Erreur FATALE du run (disjoncteur, index inaccessible…) → exit ≠ 0. */
const fail = (msg) => {
  report.errors.push(msg.slice(0, 300));
  log(`ERREUR: ${msg}`);
};
/** Anomalie RÉCUPÉRABLE (5xx/timeout/réseau/parse KO passager) : le code
 *  reste pending, repris au run suivant — le run peut se terminer OK. */
const warn = (msg) => {
  report.warnings.push(msg.slice(0, 300));
  log(`ATTENTION: ${msg}`);
};

// ---------- état local (codes vus + ETag) ----------
function loadState() {
  const empty = () => ({ etag: null, indexCheckedAt: null, codes: {}, pending: [], parseAttempts: {}, parseFailed: {} });
  if (!existsSync(STATE_PATH)) return empty();
  try {
    const parsed = JSON.parse(readFileSync(STATE_PATH, "utf8"));
    const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
    return {
      etag: parsed.etag ?? null,
      // Dernier GET d'index réussi (200 ou 304), ISO — base de --index-ttl.
      indexCheckedAt: typeof parsed.indexCheckedAt === "string" ? parsed.indexCheckedAt : null,
      codes: parsed.codes ?? {},
      pending: Array.isArray(parsed.pending) ? parsed.pending : [],
      // code → nombre d'échecs de parse consécutifs (code encore pending).
      parseAttempts: obj(parsed.parseAttempts),
      // code → { at, error } : codes clos parse-failed (traçabilité/reprise).
      parseFailed: obj(parsed.parseFailed),
    };
  } catch {
    return empty();
  }
}
function saveState(state) {
  mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  const tmp = `${STATE_PATH}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, STATE_PATH); // atomique
}

// ---------- garde disque (FS de l'état) ----------
function diskUsedPct() {
  try {
    const stat = readFileSync("/proc/mounts", "utf8");
    const target = path.dirname(STATE_PATH);
    // premier mount qui couvre le chemin (heuristique : montage le plus long)
    let best = null;
    for (const line of stat.split("\n")) {
      const [, mnt] = line.split(/\s+/);
      if (mnt && target.startsWith(mnt) && (!best || mnt.length > best.length)) best = mnt;
    }
    if (!best) return null;
    const df = dfOf(best);
    const line = df.split("\n")[1] || "";
    const cols = line.trim().split(/\s+/);
    return Number(cols[4]?.replace("%", "")) || null;
  } catch {
    return null;
  }
}
import { spawnSync } from "node:child_process";
function dfOf(mountPoint) {
  return spawnSync("df", ["-P", mountPoint], { encoding: "utf8" }).stdout || "";
}

// ---------- disjoncteur 429 (patron wus-lib) ----------
let consecutive429 = 0;
let total429 = 0;
let pausesUsed = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function breakerOn429() {
  consecutive429 += 1;
  total429 += 1;
  if (consecutive429 >= THRESHOLD_CONSEC || total429 >= THRESHOLD_CUMUL) {
    if (pausesUsed >= MAX_PAUSES) {
      throw new Error(
        `disjoncteur 429 ouvert (${consecutive429} consécutifs / ${total429} cumulés) après ${pausesUsed} pauses — échec propre`,
      );
    }
    const pause = PAUSES_MS[pausesUsed++];
    log(`429 en salve — pause ${Math.round(pause / 60000)} min (palier ${pausesUsed}/${MAX_PAUSES})`);
    await sleep(pause);
  }
}

// ---------- fetch index (ETag) ----------
async function fetchIndex(etag) {
  const headers = { "User-Agent": UA };
  if (etag) headers["If-None-Match"] = etag;
  const res = await fetch(INDEX_URL, { headers });
  report.index.status = res.status;
  if (res.status === 304) return { notModified: true, etag, body: null };
  if (!res.ok) throw new Error(`index ${INDEX_URL} → HTTP ${res.status}`);
  const body = await res.json();
  report.index.etag = res.headers.get("etag");
  return { notModified: false, etag: res.headers.get("etag"), body };
}

// ---------- fetch un replay ----------
// Classification (revue 07/11) — le code doit-il être consommé ?
//   TRANSIENT (5xx, timeout, erreur réseau) → code PENDING, repris au run
//   suivant ; DÉFINITIF (4xx hors 429, API error) → code VU (on n'insiste
//   pas sur un code refusé par l'API officielle).
async function fetchReplay(code) {
  let res;
  try {
    // Timeout matériel : 30 s — un hang réseau est TRANSIENT, jamais bloquant.
    res = await fetch(`${API_BASE}${code}`, {
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return { transient: true, error: "réseau/timeout" };
  }
  if (res.status === 429) {
    await breakerOn429();
    return { retry: true };
  }
  consecutive429 = 0; // un 200 remet le compteur
  if (res.status >= 500) return { transient: true, error: `HTTP ${res.status}` };
  if (!res.ok) return { error: `HTTP ${res.status}` }; // 4xx : définitif
  let json;
  try {
    json = await res.json();
  } catch {
    return { transient: true, error: "corps non-JSON" };
  }
  if (json.error !== 0 && json.error !== undefined) return { error: `API error ${json.error}` };
  return { json };
}

// ---------- parse local (lib TS via tsx) → digest ----------
const { ReplayInfoParser } = await import("../lib/replay/parser.ts");
const { buildGameContext } = await import("../lib/replay/context.ts");
const { buildReplayAnalysis } = await import("../lib/replay/analysis.ts");
const { buildReplayDigest } = await import("../lib/replay/digest.ts");
const gameContext = buildGameContext(JSON.parse(readFileSync(CONTEXT_PATH, "utf8")));
// Mapping legacy index → id des replays SANS section 7 (versions de jeu
// anciennes) — le navigateur le charge (lib/replay/index.ts) ; sans lui le
// parseur écartait toutes les unités (tués/perdus/créés vides, 12/2026).
const legacyUnitIds = JSON.parse(readFileSync(path.join(REPO_ROOT, "public/legacy-ids.json"), "utf8")).units;

function parseReplay(code, json) {
  const result = new ReplayInfoParser(gameContext, code, legacyUnitIds).parse(json);
  if (result.error !== 0) return { error: result.message };
  const analysis = buildReplayAnalysis(result);
  const mvp = [...result.players].sort((a, b) => (b.mvpScore ?? 0) - (a.mvpScore ?? 0))[0];
  return {
    payload: {
      code,
      source: "auto",
      teamSize: analysis.verdict.teamSize,
      modeKey: analysis.verdict.modeKey,
      mvpName: mvp?.nickname ?? null,
      digest: buildReplayDigest(result, analysis),
    },
  };
}

// ---------- ingest ----------
const INGEST_SECRET = process.env.INGEST_SECRET || "";
async function ingest(payload) {
  if (!INGEST_SECRET) throw new Error("INGEST_SECRET absent de l'environnement (crawler)");
  // Erreur RÉSEAU (ECONNREFUSED pendant un restart ws-atlas, timeout) :
  // TRANSIENT — 1 nouvel essai après 5 s, puis code PENDING. Avant (02/12),
  // l'exception sortait de la boucle : saveState sauté, progression du run
  // perdue (constaté 12:52 et 14:32, restarts ws-atlas concurrents).
  let res;
  for (let attempt = 1; ; attempt += 1) {
    try {
      res = await fetch(INGEST_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Ingest-Secret": INGEST_SECRET },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
      });
      break;
    } catch (e) {
      if (attempt >= 2) return { error: `réseau ${e instanceof Error ? e.message : String(e)}` };
      await sleep(5000);
    }
  }
  if (res.status === 201) return { created: true };
  if (res.status === 409) return { conflict: true };
  if (res.status >= 500) report.ingest.http5xx += 1;
  else if (res.status >= 400) report.ingest.http4xx += 1;
  return { error: `ingest HTTP ${res.status}: ${(await res.text()).slice(0, 120)}` };
}

// ---------- supervision /admin/ingest (refonte M6) ----------
/** Résumé NUMÉRIQUE du run (aucun code, aucun message) — best effort :
 *  avant le déploiement de la page, le site répond 404 → simple log. */
async function postSiteReport() {
  if (!SITE_REPORT || DRY_RUN || !INGEST_SECRET) return;
  const summary = {
    kind: "nightly",
    runId: report.runId,
    durationMs: report.durationMs,
    dryRun: report.dryRun,
    fetches: report.fetches,
    created: report.ingest.created,
    conflict: report.ingest.conflict,
    http4xx: report.ingest.http4xx,
    http5xx: report.ingest.http5xx,
    transient: report.transient,
    parseFailed: report.parse.failed,
    skippedInvalid: report.skippedInvalid,
    // État non réécrit (salve 429, erreur fatale) : toute la file reste due.
    pending: report.pendingTotal ?? report.newCodes,
    errors: report.errors.length,
  };
  try {
    const res = await fetch(SITE_REPORT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Ingest-Secret": INGEST_SECRET },
      body: JSON.stringify(summary),
      signal: AbortSignal.timeout(10_000),
    });
    log(`supervision: résumé du run → HTTP ${res.status}`);
  } catch (e) {
    log(`supervision: résumé non remis (${e instanceof Error ? e.message : String(e)}) — ignoré`);
  }
}

// ---------- benchmarks « all » (crashfix 12/12/2026) ----------
/** Best effort : un échec (site redémarré, 404 avant déploiement) ne fait
 *  jamais échouer le run — la garde 60 min est rejouée au run suivant. */
async function refreshBenchmarksAll() {
  if (!BENCHMARKS_REFRESH || DRY_RUN || !INGEST_SECRET) return;
  try {
    const res = await fetch(BENCHMARKS_REFRESH_URL, {
      method: "POST",
      headers: { "X-Ingest-Secret": INGEST_SECRET, "User-Agent": UA },
      signal: AbortSignal.timeout(120_000),
    });
    report.benchmarks.status = res.status;
    const body = await res.json().catch(() => null);
    report.benchmarks.durationMs = body?.durationMs ?? null;
    const done = Array.isArray(body?.slices) ? body.slices.filter((s) => s.refreshed).map((s) => s.mode) : [];
    log(`benchmarks « all » → HTTP ${res.status}${done.length ? ` recalculés: ${done.join(",")}` : " (garde 60 min)"}`);
  } catch (e) {
    log(`benchmarks « all » : non rafraîchis (${e instanceof Error ? e.message : String(e)}) — ignoré`);
  }
}

// ---------- IndexNow : profils joueurs nouveaux ----------
const createdCodes = [];

/** Même critère que lib/player-sitemap.ts isIndexablePlayerName (sitemap ↔
 *  page indexable) — dupliqué ici : le .mjs n'importe pas les alias « @/ ». */
const XML_INVALID = /[^\u0009\u000A\u000D -\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;
function isIndexablePlayerName(name) {
  if (!name || name !== name.trim() || name.length > 40) return false;
  if (name === "." || name === "..") return false;
  // « / » → %2F : Apache (AllowEncodedSlashes Off) répond 404 en public alors
  // que l'app rend 200 en local (constat 02/12, ex. « :/ ») — ne pas soumettre
  // une URL 404 à IndexNow. (Le sitemap a le même défaut : signalé à part.)
  if (name.includes("/")) return false;
  return !XML_INVALID.test(name);
}
const playerUrl = (name) => `${SITE_ORIGIN}/player/${encodeURIComponent(name)}`;

/** Clé servie par le site : public/<32 hex>.txt dont le contenu = le nom. */
function indexNowKey() {
  const dir = path.join(REPO_ROOT, "public");
  for (const f of readdirSync(dir)) {
    const m = /^([0-9a-f]{32})\.txt$/.exec(f);
    if (m && readFileSync(path.join(dir, f), "utf8").trim() === m[1]) return m[1];
  }
  return null;
}

/** Base D1 locale (wrangler/miniflare), ouverte en LECTURE SEULE. */
function d1Path() {
  if (D1_SQLITE) return D1_SQLITE;
  const files = existsSync(D1_DIR)
    ? readdirSync(D1_DIR).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")
    : [];
  return files.length === 1 ? path.join(D1_DIR, files[0]) : null;
}

/** Profil NOUVEAU = joueur dont TOUTES les parties (replay_player_games)
 *  viennent de codes créés par CE run (avant le run : aucune partie, donc
 *  pas de profil indexable). Un code « stats-pending » sans lignes agrégées
 *  ne compte pas ; son profil sera déclaré par le sitemap. */
function newProfileNames(codes) {
  const file = d1Path();
  if (!file) throw new Error(`base D1 introuvable (${D1_DIR}) — --d1-sqlite`);
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = db
      .prepare(
        "WITH c(code) AS (SELECT value FROM json_each(?)) " +
          "SELECT g.player_name AS name FROM replay_player_games g " +
          "WHERE g.code IN (SELECT code FROM c) GROUP BY g.player_name " +
          "HAVING NOT EXISTS (SELECT 1 FROM replay_player_games h " +
          "WHERE h.player_name = g.player_name AND h.code NOT IN (SELECT code FROM c)) " +
          "ORDER BY g.player_name",
      )
      .all(JSON.stringify(codes));
    return rows.map((r) => r.name).filter((n) => typeof n === "string" && isIndexablePlayerName(n));
  } finally {
    db.close();
  }
}

/** Ping IndexNow par lots — best-effort : toute erreur = warn, jamais fail. */
async function notifyIndexNow(codes) {
  report.indexnow.enabled = true;
  if (codes.length === 0) return;
  try {
    const key = indexNowKey();
    if (!key) return warn("indexnow: clé introuvable dans public/ — ping sauté");
    const names = newProfileNames(codes);
    report.indexnow.newProfiles = names.length;
    if (names.length === 0) return log("indexnow: aucun profil nouveau");
    const host = new URL(SITE_ORIGIN).host;
    const urls = names.map(playerUrl);
    for (let i = 0; i < urls.length; i += INDEXNOW_BATCH) {
      const urlList = urls.slice(i, i + INDEXNOW_BATCH);
      const batch = { urls: urlList.length, status: null };
      report.indexnow.batches.push(batch);
      try {
        const res = await fetch(INDEXNOW_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json; charset=utf-8", "User-Agent": UA },
          body: JSON.stringify({ host, key, keyLocation: `${SITE_ORIGIN}/${key}.txt`, urlList }),
          signal: AbortSignal.timeout(INDEXNOW_TIMEOUT_MS),
        });
        batch.status = res.status;
        if (res.status === 200 || res.status === 202) report.indexnow.submitted += urlList.length;
        else warn(`indexnow: HTTP ${res.status} (${urlList.length} URL) — ignoré`);
      } catch (e) {
        batch.status = "erreur";
        warn(`indexnow: ${e instanceof Error ? e.message : String(e)} — ignoré`);
      }
    }
    log(`indexnow: ${report.indexnow.submitted}/${urls.length} profil(s) nouveau(x) notifié(s)`);
  } catch (e) {
    warn(`indexnow: ${e instanceof Error ? e.message : String(e)} — ignoré`);
  }
}

// ============================ RUN ============================
try {
  if (!INGEST_SECRET && !DRY_RUN) {
    fail("INGEST_SECRET absent — arrêt (aucune ingestion sans secret)");
    process.exit(2);
  }

  const usedPct = diskUsedPct();
  report.disk.usedPct = usedPct;
  if (usedPct !== null && usedPct > DISK_MAX_PCT) {
    report.disk.backfillSkipped = true;
    log(`AVERTISSEMENT disque ${usedPct}% > ${DISK_MAX_PCT}% sur ${path.dirname(STATE_PATH)} — backfill SAUTÉ`);
  }

  const state = loadState();
  report.index.etagReused = !!state.etag;
  const sinceIndexMs = state.indexCheckedAt ? Date.now() - Date.parse(state.indexCheckedAt) : Infinity;
  let index;
  if (INDEX_TTL_MS > 0 && sinceIndexMs >= 0 && sinceIndexMs < INDEX_TTL_MS - INDEX_TTL_SLACK_MS) {
    // Index récent : AUCUNE requête ws-stats — traité comme un 304 (file pending).
    report.index.skippedTtl = true;
    log(`index sauté (TTL ${INDEX_TTL_MS / 60_000} min, dernier GET il y a ${Math.round(sinceIndexMs / 1000)} s)`);
    index = { notModified: true, etag: state.etag, body: null };
  } else {
    log(`index ${INDEX_URL} (ETag ${state.etag ? "présent" : "absent"})…`);
    try {
      index = await fetchIndex(state.etag);
    } catch (e) {
      // Index KO (ws-stats 502/504 constatés 09/12, réseau) : erreur signalée
      // (exit 1) MAIS la file pending est traitée quand même (games-api est un
      // autre hôte). Horodaté aussi : l'index n'est retenté qu'après le TTL.
      fail(e instanceof Error ? e.message : String(e));
      log("index indisponible — repli sur la file pending");
      index = { notModified: true, etag: state.etag, body: null };
    }
    state.indexCheckedAt = new Date().toISOString();
  }

  // File à traiter : codes inconnus du NOUVEL index (200) — du plus récent
  // au plus ancien (createdAt local UTC+1 : l'ordre suffit, la saison vient
  // de data.start games-api) — OU codes PENDING d'un run précédent (304 :
  // codes vus mais non traités : hors plafond, ou interrompus par 429).
  let queue = [];
  if (index.notModified) {
    log(`304 Not Modified — ${state.pending.length} code(s) en attente de reprise`);
    queue = state.pending.filter((code) => !state.codes[code]);
  } else {
    report.index.entries = Object.keys(index.body ?? {}).length;
    log(`index reçu : ${report.index.entries} entrées (ETag ${index.etag})`);
    const fresh = Object.entries(index.body ?? {})
      .filter(([code, meta]) => /^[A-Za-z0-9]{11}$/.test(code) && meta && typeof meta.createdAt === "string")
      .filter(([code]) => !state.codes[code])
      .filter(([code]) => !state.pending.includes(code))
      .sort((a, b) => (a[1].createdAt < b[1].createdAt ? 1 : -1));
    // Codes NOUVEAUX d'abord (classement à jour), backlog pending ensuite :
    // l'ordre inverse affamait les parties récentes derrière ~37 500 codes
    // historiques (classement figé au 07/11 — correctif ws-data 02/12).
    queue = [...fresh.map(([code]) => code), ...state.pending.filter((code) => !state.codes[code])];
    state.etag = index.etag ?? state.etag;
  }
  // Idempotence : un code déjà vu de l'état ne repasse jamais.
  queue = queue.filter((code) => !state.codes[code]);
  report.newCodes = queue.length;
  log(`codes à traiter : ${queue.length}${report.disk.backfillSkipped ? " (backfill SAUTÉ — disque)" : ""}`);

  const batch = report.disk.backfillSkipped ? [] : queue.slice(0, Math.min(BACKFILL, MAX_FETCH));
  const requeued = new Set(); // parse KO à remettre en fin de file
  for (const code of batch) {
    report.processed += 1;
    await sleep(MIN_DELAY_MS); // ≥ 1 s entre requêtes games-api (politesse)
    report.fetches += 1;
    const fetched = await fetchReplay(code);
    if (fetched.retry) {
      // 429 isolé : code en pending (repris au run suivant), on continue la
      // file (le disjoncteur global tranche en salve).
      continue;
    }
    if (fetched.transient) {
      // 5xx/timeout/réseau : TRANSIENT — code PENDING, non consommé
      // (revue 07/11 : un 502 passager ne doit pas perdre le code).
      report.transient += 1;
      warn(`${code}: fetch ${fetched.error} (transient — repris au prochain run)`);
      continue;
    }
    if (fetched.error) { fail(`fetch ${code}: ${fetched.error}`); state.codes[code] = 1; continue; }
    const parsed = parseReplay(code, fetched.json);
    if (parsed.error) {
      // Parse KO : échecs 1..N-1 → code remis en FIN de pending (la tête
      // avance, le parser/JSON peut évoluer) ; échec N → clos parse-failed.
      report.parse.failed += 1;
      const attempts = (Number(state.parseAttempts[code]) || 0) + 1;
      if (attempts >= MAX_PARSE_ATTEMPTS) {
        delete state.parseAttempts[code];
        state.parseFailed[code] = { at: new Date().toISOString(), error: String(parsed.error).slice(0, 200) };
        state.codes[code] = 1;
        report.parseFailedClosed += 1;
        warn(`${code}: parse ${parsed.error} (parse-failed — ${attempts}e échec, code clos)`);
      } else {
        state.parseAttempts[code] = attempts;
        requeued.add(code);
        report.parseRequeued += 1;
        warn(`${code}: parse ${parsed.error} (échec ${attempts}/${MAX_PARSE_ATTEMPTS} — remis en fin de file)`);
      }
      continue;
    }
    report.parse.ok += 1;
    delete state.parseAttempts[code]; // compteur = échecs CONSÉCUTIFS
    // Pré-filtre INVALIDITÉ DÉTERMINISTE (micro-correctif prod 07/11) :
    // un payload que cleanReplayBody refuserait à coup sûr (teamSize hors
    // 1..16 — replays atypiques de l'index, ~5 %) ne part JAMAIS en POST :
    // code marqué VU avec raison skipped-invalid, compteur dédié, run OK.
    // (Le 4xx-déterministe DU SERVEUR reste un échec de run : c'est lui qui
    // détecte les vraies régressions côté site.)
    const ts = parsed.payload.teamSize;
    if (!Number.isInteger(ts) || ts < 1 || ts > 16) {
      warn(`${code}: teamSize=${ts} invalide (skipped-invalid — aucun POST, code clos)`);
      report.skippedInvalid += 1;
      state.codes[code] = 1;
      continue;
    }
    if (!DRY_RUN) {
      const result = await ingest(parsed.payload);
      if (result.created) {
        report.ingest.created += 1;
        createdCodes.push(code);
      } else if (result.conflict) report.ingest.conflict += 1;
      else if (result.warning === "stats-pending") {
        // Publié mais stats non agrégées (assainissement serveur) : le
        // replay_results reste aggregated_at=NULL, rattrapé plus tard — le
        // code est VU (le replay EST en base, re-POST = 409).
        report.ingest.created += 1;
        createdCodes.push(code);
        warn(`${code}: publié avec stats en attente (agrégation différée)`);
      } else if (result.error && /HTTP 4[0-9][0-9]/.test(result.error)) {
        // 4xx DÉTERMINISTE du site (payload refusé) : notre bug — marquer le
        // code pour ne pas boucler chaque nuit, et échouer le run (visible).
        state.codes[code] = 1;
        fail(`ingest ${code}: ${result.error} (code marqué — payload déterministe refusé)`);
        continue;
      } else {
        // 5xx / réseau ingest : TRANSIENT — code PENDING, repris au run suivant.
        report.transient += 1;
        warn(`${code}: ingest ${result.error} (transient — repris au prochain run)`);
        continue;
      }
      state.codes[code] = 1; // créé, 409 ou stats-pending : le replay EST en base
    } else {
      log(`dry-run ${code}: digest prêt (${parsed.payload.teamSize}v${parsed.payload.teamSize})`);
    }
  }
  // ÉTAT : codes traités avec succès marqués vus ; les autres (hors plafond,
  // 429, erreur ingest) restent PENDING pour le prochain run (--resume).
  // En salve 429 (disjoncteur ouvert) on n'écrit RIEN : reprise intégrale.
  if (!DRY_RUN) {
    const remaining = queue.filter((code) => !state.codes[code]);
    state.pending = [
      ...remaining.filter((code) => !requeued.has(code)),
      ...remaining.filter((code) => requeued.has(code)),
    ];
    // Compteurs orphelins (code sorti de la file par ailleurs) : purgés.
    const pendingSet = new Set(state.pending);
    for (const code of Object.keys(state.parseAttempts)) if (!pendingSet.has(code)) delete state.parseAttempts[code];
    report.pendingTotal = state.pending.length;
    saveState(state);
    // Best-effort, APRÈS saveState : ne peut ni faire échouer le run ni
    // perdre la progression.
    if (INDEXNOW) await notifyIndexNow(createdCodes);
  }
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
} finally {
  await refreshBenchmarksAll();
  report.durationMs = Date.now() - startedAt;
  process.exitCode = report.errors.length > 0 ? 1 : 0;
  await postSiteReport();
  if (REPORT_FILE) {
    mkdirSync(path.dirname(REPORT_FILE), { recursive: true });
    writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2));
  }
  console.log(JSON.stringify(report, null, 2));
}
