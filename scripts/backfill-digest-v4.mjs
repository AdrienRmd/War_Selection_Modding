#!/usr/bin/env node
// backfill-digest-v4.mjs — rattrapage du digest v4 des replays DÉJÀ stockés
// (refonte M6, 05/12/2026). Best effort : échecs tolérés et comptés, jamais
// bloquants (exit 0 sauf configuration absente), rythme poli (~2 s).
//
//   node --import tsx scripts/backfill-digest-v4.mjs [--dry-run]
//        [--limit N] [--delay-ms MS] [--if-requested] [--codes A,B]
//        [--site URL] [--d1-sqlite PATH] [--state PATH] [--context PATH]
//        [--api-base URL] [--report-file PATH]
//
// Étapes :
//   1. LECTURE SEULE de la D1 locale (node:sqlite, readOnly) : codes de
//      replay_results dont le digest n'est pas en v4, du plus récent au plus
//      ancien (saison courante d'abord : benchmarks utiles en premier) ;
//      les codes en échec définitif de l'état local sont écartés.
//   2. Pour chaque code : GET games-api (délai ≥ --delay-ms, 429 → pause
//      60 s, 3 consécutifs → arrêt propre du run) → parse local (lib/replay
//      via tsx — le MÊME moteur que la récolte nocturne) → digest v4.
//   3. POST $SITE/admin/ingest/api/digest (X-Ingest-Secret) : le serveur
//      remplace le digest stocké (200 ; 503 passager « Temporary failure. »
//      = SQLITE_BUSY → backoff 5/15/60 s, cf. scripts/lib/site-retry.mjs),
//      refuse un code déjà à jour (409 :
//      version stockée ≥ v du digest, DIGEST_VERSION = 5 depuis le 10/12), inconnu
//      (404) ou dont les joueurs diffèrent (422). L'ingest historique
//      (/api/replay/ingest) répond 409 sur tout code connu : il ne peut pas
//      servir au rattrapage.
//   4. Résumé numérique POSTé à $SITE/admin/ingest/api/report (kind
//      backfill) — consomme la demande « relancer le backfill » quand la
//      file est vide ou que le run n'a plus progressé.
//
// --codes A,B : diagnostic ciblé (aucun rapport au site).
// --if-requested : ne fait RIEN sauf si une demande est posée depuis
// /admin/ingest (appelé à chaque cycle par replay-nightly.sh, sous son flock).
//
// Secret : INGEST_SECRET de l'environnement, sinon ~/war_selecion/.dev.vars
// (même canal que replay-nightly.sh). Sa valeur n'est JAMAIS journalisée.
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { parseBackoff, sendWithBackoff } from "./lib/site-retry.mjs";

const UA = "ws-atlas-backfill-v4/1.0 (+https://stats.warselection.fr)";
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DRY_RUN = flag("dry-run");
const IF_REQUESTED = flag("if-requested");
const LIMIT = Math.max(1, Number(opt("limit", "300")) || 300);
const DELAY_MS = Math.max(0, Number(opt("delay-ms", process.env.BACKFILL_DELAY_MS || "2000")));
const PAUSE_429_MS = Number(process.env.BACKFILL_429_PAUSE_MS || "60000");
const MAX_429_STREAK = 3;
const MAX_TRANSIENT_TRIES = 3;
// 503 passager du site (SQLITE_BUSY : wrangler/apply-NNNN écrit la même base)
// : backoff 5/15/60 s par code ; après BUSY_STREAK_STOP codes consécutifs
// encore occupés, arrêt POLI (reprise au cycle suivant), pas « configuration ».
const BUSY_BACKOFF_MS = parseBackoff(process.env.BACKFILL_BUSY_BACKOFF_MS);
const BUSY_STREAK_STOP = 3;
const SITE = opt("site", "http://127.0.0.1:8787").replace(/\/+$/, "");
const API_BASE = opt("api-base", "https://games-api.warselect.io/getByReplay?code=");
const STATE_PATH = opt("state", "/home/ubuntu/War-Selection/datasets/replays/auto-ingest/backfill-v4.json");
const CONTEXT_PATH = opt("context", "/home/ubuntu/War-Selection/datasets/served/content/context.json");
const D1_DIR = path.join(REPO_ROOT, ".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
const D1_SQLITE = opt("d1-sqlite", process.env.REPLAY_D1_SQLITE || null);
const REPORT_FILE = opt("report-file", null);
const CODES = opt("codes", null);

const startedAt = Date.now();
const report = {
  kind: "backfill",
  runId: new Date(startedAt).toISOString(),
  dryRun: DRY_RUN,
  durationMs: 0,
  candidates: 0,
  processed: 0,
  fetches: 0,
  created: 0, // digests rafraîchis (200)
  conflict: 0, // déjà à jour (409 : version stockée ≥ entrante)
  http4xx: 0, // échecs définitifs : API 4xx, site 400/404/422
  http5xx: 0, // site 5xx
  transient: 0, // réseau/timeout/5xx API (repris au run suivant)
  parseFailed: 0,
  skippedInvalid: 0, // digest non v4 produit par le parseur
  pending: 0, // candidats restant après ce run
  errors: 0,
  stopped: null,
  warnings: [],
};
const log = (msg) => console.log(`[backfill-v4] ${msg}`);
const warn = (msg) => {
  if (report.warnings.length < 50) report.warnings.push(String(msg).slice(0, 200));
  log(`ATTENTION: ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- secret (jamais affiché) ----------
function loadSecret() {
  if (process.env.INGEST_SECRET) return process.env.INGEST_SECRET;
  try {
    const vars = readFileSync(path.join(REPO_ROOT, ".dev.vars"), "utf8");
    const line = vars.split(/\r?\n/).filter((l) => l.startsWith("INGEST_SECRET=")).pop();
    return line ? line.slice("INGEST_SECRET=".length).replace(/^["']|["']$/g, "").trim() : "";
  } catch {
    return "";
  }
}
const SECRET = loadSecret();

// ---------- état local : échecs définitifs / essais passagers ----------
function loadState() {
  try {
    const parsed = JSON.parse(readFileSync(STATE_PATH, "utf8"));
    return { failed: parsed.failed ?? {}, tries: parsed.tries ?? {} };
  } catch {
    return { failed: {}, tries: {} };
  }
}
function saveState(state) {
  mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  const tmp = `${STATE_PATH}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, STATE_PATH);
}

// ---------- D1 en lecture seule ----------
function d1Path() {
  if (D1_SQLITE) return D1_SQLITE;
  const files = existsSync(D1_DIR)
    ? readdirSync(D1_DIR).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")
    : [];
  return files.length === 1 ? path.join(D1_DIR, files[0]) : null;
}
function candidateCodes(failed, targetVersion) {
  const file = d1Path();
  if (!file) throw new Error(`base D1 introuvable (${D1_DIR}) — --d1-sqlite`);
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = db
      .prepare(
        "SELECT code FROM replay_results WHERE json_valid(data) AND (json_extract(data, '$.v') IS NULL OR json_extract(data, '$.v') < ?) ORDER BY started_at DESC",
      )
      .all(targetVersion);
    return rows.map((r) => r.code).filter((c) => typeof c === "string" && !failed[c]);
  } finally {
    db.close();
  }
}

// ---------- site ----------
async function site(pathname, init = {}) {
  return fetch(`${SITE}${pathname}`, {
    ...init,
    headers: { "X-Ingest-Secret": SECRET, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  });
}
async function backfillRequested() {
  try {
    const res = await site("/admin/ingest/api/backfill-request");
    if (res.status !== 200) return false;
    const body = await res.json();
    return body?.requested === true;
  } catch {
    return false;
  }
}
async function postReport() {
  try {
    const res = await site("/admin/ingest/api/report", { method: "POST", body: JSON.stringify(report) });
    if (res.status !== 201) warn(`rapport site HTTP ${res.status} (ignoré)`);
  } catch (e) {
    warn(`rapport site : ${e instanceof Error ? e.message : String(e)} (ignoré)`);
  }
}

// ---------- games-api ----------
async function fetchReplay(code) {
  let res;
  try {
    res = await fetch(`${API_BASE}${code}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30_000) });
  } catch {
    return { transient: "réseau/timeout" };
  }
  if (res.status === 429) return { rateLimited: true };
  if (res.status >= 500) return { transient: `HTTP ${res.status}` };
  if (!res.ok) return { fatal: `HTTP ${res.status}` };
  try {
    const json = await res.json();
    if (json.error !== 0 && json.error !== undefined) return { fatal: `API error ${json.error}` };
    return { json };
  } catch {
    return { transient: "corps non-JSON" };
  }
}

// ============================ RUN ============================
async function main() {
  if (!SECRET && !DRY_RUN) {
    log("ERREUR INGEST_SECRET introuvable (ni env, ni .dev.vars) — arrêt");
    report.errors += 1;
    return 2;
  }
  if (IF_REQUESTED && !(await backfillRequested())) {
    log("aucune demande de backfill — rien à faire");
    return 0;
  }
  // --codes = diagnostic ciblé : jamais rapporté à la supervision (il ne
  // doit ni fausser « dernier backfill » ni consommer la demande).
  reportable = !CODES;

  const { ReplayInfoParser } = await import("../lib/replay/parser.ts");
  const { buildGameContext } = await import("../lib/replay/context.ts");
  const { buildReplayAnalysis } = await import("../lib/replay/analysis.ts");
  const { buildReplayDigest, DIGEST_VERSION } = await import("../lib/replay/digest.ts");
  const gameContext = buildGameContext(JSON.parse(readFileSync(CONTEXT_PATH, "utf8")));
  // Replays sans section 7 : mapping legacy (même source que le navigateur,
  // lib/replay/index.ts) — sans lui, tués/perdus/créés vides (12/2026).
  const legacyUnitIds = JSON.parse(readFileSync(path.join(REPO_ROOT, "public/legacy-ids.json"), "utf8")).units;
  const parse = (code, json) => {
    const result = new ReplayInfoParser(gameContext, code, legacyUnitIds).parse(json);
    if (result.error !== 0) return { error: result.message };
    return { digest: buildReplayDigest(result, buildReplayAnalysis(result)) };
  };

  const state = loadState();
  const all = CODES ? CODES.split(",").map((c) => c.trim()).filter(Boolean) : candidateCodes(state.failed, DIGEST_VERSION);
  report.candidates = all.length;
  const batch = all.slice(0, LIMIT);
  const done = new Set();
  log(`${all.length} code(s) sous le digest v${DIGEST_VERSION} — lot de ${batch.length}${DRY_RUN ? " (dry-run)" : ""}`);

  const closeFatal = (code, reason, counter = "http4xx") => {
    report[counter] += 1;
    state.failed[code] = { reason: String(reason).slice(0, 80), at: new Date().toISOString() };
    delete state.tries[code];
    done.add(code);
  };
  const markTransient = (code, reason, counter = "transient") => {
    report[counter] += 1;
    state.tries[code] = (state.tries[code] ?? 0) + 1;
    warn(`${code}: ${reason} (essai ${state.tries[code]}/${MAX_TRANSIENT_TRIES})`);
    if (state.tries[code] >= MAX_TRANSIENT_TRIES) {
      state.failed[code] = { reason: `transient×${MAX_TRANSIENT_TRIES}: ${reason}`.slice(0, 80), at: new Date().toISOString() };
      delete state.tries[code];
      done.add(code);
    }
  };

  let streak429 = 0;
  let busyStreak = 0;
  for (const code of batch) {
    report.processed += 1;
    await sleep(DELAY_MS);
    report.fetches += 1;
    let fetched = await fetchReplay(code);
    while (fetched.rateLimited) {
      streak429 += 1;
      if (streak429 >= MAX_429_STREAK) break;
      log(`429 — pause ${Math.round(PAUSE_429_MS / 1000)} s`);
      await sleep(PAUSE_429_MS);
      report.fetches += 1;
      fetched = await fetchReplay(code);
    }
    if (fetched.rateLimited) {
      report.stopped = `429×${MAX_429_STREAK} — arrêt poli, reprise au prochain cycle`;
      warn(report.stopped);
      report.processed -= 1;
      break;
    }
    streak429 = 0;
    if (fetched.transient) { markTransient(code, `fetch ${fetched.transient}`); continue; }
    if (fetched.fatal) { closeFatal(code, `fetch ${fetched.fatal}`); continue; }

    let parsed;
    try {
      parsed = parse(code, fetched.json);
    } catch (e) {
      parsed = { error: e instanceof Error ? e.message : String(e) };
    }
    if (parsed.error) {
      report.parseFailed += 1;
      state.tries[code] = (state.tries[code] ?? 0) + 1;
      if (state.tries[code] >= MAX_TRANSIENT_TRIES) {
        state.failed[code] = { reason: "parse", at: new Date().toISOString() };
        delete state.tries[code];
        done.add(code);
      }
      warn(`${code}: parse ${String(parsed.error).slice(0, 80)}`);
      continue;
    }
    if (!(parsed.digest?.v >= DIGEST_VERSION)) {
      closeFatal(code, `digest non v${DIGEST_VERSION}`, "skippedInvalid");
      continue;
    }
    if (DRY_RUN) { log(`dry-run ${code}: digest v${parsed.digest.v} prêt`); continue; }

    let res;
    try {
      res = await sendWithBackoff(
        () => site("/admin/ingest/api/digest", { method: "POST", body: JSON.stringify({ code, digest: parsed.digest }) }),
        { delays: BUSY_BACKOFF_MS, onRetry: (n, ms) => log(`${code}: site HTTP 503 passager (base occupée ?) — essai ${n + 1} dans ${Math.round(ms / 1000)} s`) },
      );
    } catch (e) {
      markTransient(code, `site ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    if (res.busy) {
      // Base occupée : PAS d'essai consommé dans state.tries (une contention
      // ne dit rien du code) — il reste candidat au cycle suivant.
      report.http5xx += 1;
      warn(`${code}: site HTTP 503 passager ×${res.attempts} — repris au prochain cycle`);
      busyStreak += 1;
      if (busyStreak >= BUSY_STREAK_STOP) {
        report.stopped = `site HTTP 503 passager sur ${busyStreak} codes consécutifs — arrêt poli, reprise au prochain cycle`;
        warn(report.stopped);
        break;
      }
      continue;
    }
    busyStreak = 0;
    if (res.status === 200) { report.created += 1; delete state.tries[code]; done.add(code); }
    else if (res.status === 409) { report.conflict += 1; done.add(code); }
    else if (res.status === 403 || res.config) {
      // Configuration (secret refusé / récolte éteinte) : inutile d'insister.
      report.errors += 1;
      report.stopped = `site HTTP ${res.status} — arrêt (configuration)`;
      warn(report.stopped);
      break;
    } else if (res.status >= 500) { report.http5xx += 1; markTransient(code, `site HTTP ${res.status}`, "http5xx"); }
    else closeFatal(code, `site HTTP ${res.status}`);
  }

  report.pending = Math.max(0, all.length - done.size);
  if (!DRY_RUN) saveState(state);
  return 0;
}

let code = 0;
let reportable = false;
try {
  code = await main();
} catch (e) {
  // Best effort : une panne (D1 illisible, contexte absent…) est journalisée
  // et rapportée, jamais propagée comme échec bloquant du cycle.
  report.errors += 1;
  warn(e instanceof Error ? e.message : String(e));
} finally {
  report.durationMs = Date.now() - startedAt;
  if (!DRY_RUN && SECRET && reportable) {
    await postReport();
  }
  if (REPORT_FILE && (reportable || report.errors > 0)) {
    mkdirSync(path.dirname(REPORT_FILE), { recursive: true });
    writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2));
  }
  log(
    `fin — ${report.created} rafraîchi(s), ${report.conflict} déjà à jour, ${report.http4xx} échec(s) définitif(s), ` +
      `${report.transient + report.http5xx} passager(s), ${report.parseFailed} parse KO, ${report.pending} restant(s)`,
  );
}
process.exit(code);
