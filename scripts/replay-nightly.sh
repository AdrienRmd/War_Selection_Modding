#!/usr/bin/env bash
# replay-nightly.sh — récolte automatique des replays (socle SITE, 07/11).
# Orchestrateur du crawler (le vrai travail est dans scripts/replay-nightly.mjs,
# lancé via tsx pour parser avec lib/replay du repo — prouvé hors navigateur
# par tests/replay-parser.test.ts sous vitest).
#
# CONTRAT ws-data (cron 02:30 UTC, APRÈS wus-nightly 02:00) :
#   bash ~/war_selecion/scripts/replay-nightly.sh [--dry-run] [--resume]
#        [--backfill N] [--max-fetch N]
#
#   - flock idempotent (un seul run à la fois) ;
#   - --dry-run     : aucune écriture réseau (ni ingest, ni état) ;
#   - --resume      : accepté pour la reprise après salve 429 (les codes non
#                     traités ne sont jamais marqués vus — le run suivant les
#                     reprend naturellement ; le drapeau est surtout un
#                     marqueur de log/rapport) ;
#   - --backfill N  : plafond de codes traités par exécution (défaut 300) ;
#   - --max-fetch N : plafond de requêtes games-api par exécution (défaut = backfill) ;
#   - environnement : INGEST_SECRET (header X-Ingest-Secret du crawler) —
#                     JAMAIS de valeur en dur ici ;
#   - sorties : log horodaté (~/War-Selection/logs/replay-nightly.log) et
#     rapport JSON par run dans ~/War-Selection/logs/reports/replay-nightly/
#     (durée, fetchs, 201/409/erreurs, ETag) ;
#   - état local : ~/War-Selection/datasets/replays/auto-ingest/state.json
#     (codes vus + ETag de l'index — documenté, sauvegarde atomique) ;
#   - POLITENESSE : UA identifiable, délai ≥ 1 s entre requêtes games-api,
#     disjoncteur 429 (pauses 5→15→30 min, max 3 puis échec propre — patron
#     wus-lib), backfill du plus récent au plus ancien, JAMAIS de
#     contournement de défi humain ; index = 1 requête/jour avec ETag.
#
# Refonte M6 : après le crawl, backfill digest v4 si demandé depuis
# /admin/ingest (scripts/backfill-digest-v4.mjs --if-requested, même flock).
#
# Ne touche AUCUN cron (installation = ws-data, protocole cron-edit).
set -uo pipefail

ROOT_REPO="${REPLAY_NIGHTLY_REPO:-/home/ubuntu/war_selecion}"
ROOT_DATA="${REPLAY_NIGHTLY_DATA:-/home/ubuntu/War-Selection}"
LOGS="$ROOT_DATA/logs"
STATE_DIR="$ROOT_DATA/datasets/replays/auto-ingest"
REPORTS="$LOGS/reports/replay-nightly"
NODE="${NODE_BIN:-node}"

mkdir -p "$LOGS" "$REPORTS" "$STATE_DIR"

# flock : un seul crawl à la fois (patron wus-nightly).
exec 9>"$LOGS/.replay-nightly.lock"
if ! flock -n 9; then
  echo "[$(date -u -Is)] replay-nightly déjà en cours — abandon (flock)" >>"$LOGS/replay-nightly.log"
  exit 0
fi

RUNID="$(date -u +%Y%m%dT%H%M%SZ)"
REPORT="$REPORTS/run-$RUNID.json"
say() { echo "[$RUNID] $*" | tee -a "$LOGS/replay-nightly.log"; }

say "début — repo=$ROOT_REPO data=$ROOT_DATA args=$*"

# Le parseur TS du repo exige tsx (dépendance locale du repo).
cd "$ROOT_REPO" || { say "ERREUR repo introuvable"; exit 1; }

# Secret d'ingest : l'environnement cron ne le fournit pas (cause des exit 2
# du 08/11 au 02/12). Repli sur le canal serveur documenté (.dev.vars, mode
# 600) — même valeur que celle comparée par ws-atlas. Valeur jamais journalisée.
if [ -z "${INGEST_SECRET:-}" ] && [ -r "$ROOT_REPO/.dev.vars" ]; then
  INGEST_SECRET="$(sed -n 's/^INGEST_SECRET=//p' "$ROOT_REPO/.dev.vars" | tail -n1 | tr -d '\r"'"'")"
  [ -n "$INGEST_SECRET" ] && say "INGEST_SECRET chargé depuis .dev.vars (env vide)"
fi
if [ -z "${INGEST_SECRET:-}" ] && [[ " $* " != *" --dry-run "* ]]; then
  say "ERREUR INGEST_SECRET introuvable (ni env, ni $ROOT_REPO/.dev.vars)"
  exit 2
fi
if [ ! -x "$ROOT_REPO/node_modules/.bin/tsx" ]; then
  say "ERREUR tsx absent (npm install requis dans $ROOT_REPO)"
  exit 1
fi

# Garde disque (documentée aussi dans le .mjs — double étage) :
# > 90 % sur le FS de l'état → avertissement; le .mjs saute le backfill.
DF_PCT=$(df -P "$STATE_DIR" | awk 'NR==2 {gsub("%","",$5); print $5}')
if [ -n "${DF_PCT:-}" ] && [ "$DF_PCT" -gt 90 ]; then
  say "AVERTISSEMENT disque ${DF_PCT}% > 90% — le crawl sautera le backfill"
fi

# Backfill digest v4 (refonte M6) : exécuté APRÈS le crawl, sous le MÊME
# flock, uniquement si une demande est posée depuis /admin/ingest
# (--if-requested : sinon sortie immédiate). Best effort : son code de
# sortie n'affecte JAMAIS celui de la récolte. Désactivable :
# REPLAY_BACKFILL=0. Lot par cycle : REPLAY_BACKFILL_LIMIT (défaut 300).
run_backfill() {
  [ "${REPLAY_BACKFILL:-1}" = "0" ] && return 0
  [[ " $* " == *" --dry-run "* ]] && return 0
  local BF_REPORT="$REPORTS/backfill-$RUNID.json"
  if INGEST_SECRET="${INGEST_SECRET:-}" "$NODE" --import tsx scripts/backfill-digest-v4.mjs \
     --if-requested --limit "${REPLAY_BACKFILL_LIMIT:-300}" --report-file "$BF_REPORT" \
     >>"$LOGS/replay-nightly.log" 2>&1; then
    say "backfill v4 : terminé (rapport $BF_REPORT si exécuté)"
  else
    say "backfill v4 : sortie $? (ignorée — best effort)"
  fi
}

# Carrière XP (10/12/2026) : flag « pseudo partagé » de player_career
# (scripts/career-shared.mjs — calcul global des chevauchements, trop coûteux
# pour l'ingestion). Au plus une fois par 20 h (fichier stamp), sous le MÊME
# flock, best effort : sans effet sur le code de sortie de la récolte ; sans
# table player_career (migration 0025 non appliquée) : no-op.
# Désactivable : REPLAY_CAREER_SHARED=0.
run_career_shared() {
  [ "${REPLAY_CAREER_SHARED:-1}" = "0" ] && return 0
  [[ " $* " == *" --dry-run "* ]] && return 0
  if "$NODE" --import tsx scripts/career-shared.mjs --min-interval-h 20 \
     --stamp "$LOGS/.career-shared.stamp" >>"$LOGS/replay-nightly.log" 2>&1; then
    say "career-shared : terminé"
  else
    say "career-shared : sortie $? (ignorée — best effort)"
  fi
}

# tsx : node --import tsx (résout les imports .ts de lib/replay).
if REPLAY_NIGHTLY_REPORT_FILE="$REPORT" INGEST_SECRET="${INGEST_SECRET:-}" \
   "$NODE" --import tsx scripts/replay-nightly.mjs "$@" \
   --report-file "$REPORT" >>"$LOGS/replay-nightly.log" 2>&1; then
  say "fin OK — rapport $REPORT"
  run_backfill "$@"
  run_career_shared "$@"
  exit 0
else
  RC=$?
  say "fin en ÉCHEC (exit $RC) — rapport $REPORT (les codes non traités seront repris au prochain run)"
  run_backfill "$@"
  run_career_shared "$@"
  exit "$RC"
fi
