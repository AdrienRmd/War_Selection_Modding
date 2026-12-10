#!/usr/bin/env bash
# apply-0025.sh — Migration 0025 (10/12/2026) : XP de carrière + 22 grades.
# ADDITIVE + backfill rétroactif idempotent :
#   - replay_player_games : + xp, xp_v (INTEGER NULL — NULL = pas encore calculée) ;
#   - player_career(player_name PK, xp, games, shared, xp_v, updated_at) + index xp ;
#   - backfill : scripts/backfill-xp.mjs (lib/replay/xp.ts, même module que
#     l'ingestion) — XP recalculée partie par partie depuis les colonnes du
#     registre, écrite par LOTS de codes (BATCH, défaut 400 parties ≈ 5 000
#     lignes, une transaction wrangler par lot), puis player_career
#     reconstruite et flag « pseudo partagé » posé. Aucune ligne supprimée,
#     aucune requête réseau. REPRENABLE : relancer ne réécrit que le reste.
#
# Patron apply-0023 (backup frais du STATE_DIR AVANT toute écriture, détection
# d'état, idempotence, DRY_RUN).
#
# ORDRE DE DÉPLOIEMENT :
#   1. bash deploy/vps/apply-0025.sh            (schéma + backfill)
#   2. déployer le build qui écrit xp/xp_v (update-vps.sh)
#   3. BACKFILL_ONLY=1 bash deploy/vps/apply-0025.sh
#      (rattrape les parties ingérées par l'ANCIEN build entre 1 et 2 : xp NULL)
#   Le cron (scripts/replay-nightly.sh) recalcule ensuite le flag « partagé »
#   au plus une fois par 20 h (scripts/career-shared.mjs).
#
# Usage : cd ~/war_selecion && bash deploy/vps/apply-0025.sh
#         DRY_RUN=1 bash deploy/vps/apply-0025.sh       (backup + état + backfill --dry-run)
#         BACKFILL_ONLY=1 bash deploy/vps/apply-0025.sh (re-backfill, sans DDL)
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0025-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0025-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
BACKFILL_ONLY="${BACKFILL_ONLY:-0}"
BATCH="${BATCH:-400}"
SQL_FILE="drizzle/0025_career_xp.sql"

. deploy/vps/lib-d1-retry.sh  # d1_retry : backoff 5/15/60 s sur SQLITE_BUSY
W=(d1_retry node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to "$STATE_DIR")

mkdir -p "$BACKUP_DIR"

query() {
  "${W[@]}" --command "$1" --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(JSON.stringify(j[0].results));})'
}
scalar() {
  query "$1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0]?.n ?? 0))'
}
col_ok() { scalar "SELECT COUNT(*) AS n FROM pragma_table_info('$1') WHERE name = '$2'"; }
table_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='$1'"; }
backfill() { XP_BACKFILL_PROD=1 node --import tsx scripts/backfill-xp.mjs --state-dir "$STATE_DIR" --batch "$BATCH" "$@"; }

echo "[0025] D1 locale : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0025] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0025] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0025] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
[ -x node_modules/.bin/tsx ] || { echo "[0025] ERREUR : tsx absent (npm install requis)" >&2; exit 1; }
[ "$(table_ok replay_player_games)" = "1" ] || { echo "[0025] ERREUR : table replay_player_games absente — base inattendue, arrêt" >&2; exit 1; }

echo "[0025] 1/4 backup frais → $BACKUP"
TAR_RC=0
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")" || TAR_RC=$?
if [ "$TAR_RC" -eq 1 ]; then
  # Service en marche : la base a changé pendant l'archivage (tar rc=1). On
  # complète par une copie SQLite COHÉRENTE (API backup en ligne) de chaque base.
  echo "[0025]    tar : fichier modifié pendant la copie — ajout de copies SQLite cohérentes"
  for db in "$STATE_DIR"/v3/d1/miniflare-D1DatabaseObject/*.sqlite; do
    [ "$(basename "$db")" = "metadata.sqlite" ] && continue
    sqlite3 "$db" ".backup '$BACKUP_DIR/pre-0025-$STAMP-$(basename "$db")'"
    echo "[0025]    copie cohérente : $BACKUP_DIR/pre-0025-$STAMP-$(basename "$db")"
  done
elif [ "$TAR_RC" -ne 0 ]; then
  echo "[0025] ERREUR : backup impossible (tar rc=$TAR_RC) — arrêt avant toute écriture" >&2; exit 1
fi
echo "[0025]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0025 $STAMP — XP de carrière (additif + backfill)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0025] 2/4 détection d'état"
STATE="xp=$(col_ok replay_player_games xp) xp_v=$(col_ok replay_player_games xp_v) player_career=$(table_ok player_career)"
echo "[0025]    $STATE" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then
  echo "[0025] DRY_RUN : backfill --dry-run (lecture seule)…" | tee -a "$LOG"
  backfill --dry-run --report-file "$BACKUP_DIR/apply-0025-$STAMP-dry.json" 2>&1 | grep -v ExperimentalWarning | tee -a "$LOG"
  echo "[0025] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0
fi

# Découpe sur les breakpoints drizzle ; une instruction par entrée NUL-séparée.
mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")

echo "[0025] 3/4 application de $SQL_FILE"
APPLIED=0; SKIPPED=0
for stmt in "${STATEMENTS[@]}"; do
  if [[ "$stmt" =~ ^ALTER\ TABLE\ \`([a-z_]+)\`\ ADD\ \`([a-z_0-9]+)\` ]]; then
    tbl="${BASH_REMATCH[1]}"; col="${BASH_REMATCH[2]}"
    if [ "$BACKFILL_ONLY" = "1" ] || [ "$(col_ok "$tbl" "$col")" = "1" ]; then
      echo "[0025]    $tbl.$col déjà présente — SAUTÉE" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
  elif [[ "$stmt" == "CREATE TABLE IF NOT EXISTS"* || "$stmt" == "CREATE INDEX IF NOT EXISTS"* ]]; then
    if [ "$BACKFILL_ONLY" = "1" ]; then SKIPPED=$((SKIPPED + 1)); continue; fi
  else
    echo "[0025] ERREUR : instruction non idempotente inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
  echo "[0025]    → ${stmt%%(*}" | tee -a "$LOG"
  "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0025] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
  APPLIED=$((APPLIED + 1))
done
echo "[0025]    $APPLIED instruction(s) exécutée(s), $SKIPPED sautée(s)" | tee -a "$LOG"
for c in xp xp_v; do
  [ "$(col_ok replay_player_games "$c")" = "1" ] || { echo "[0025] ERREUR : colonne $c absente" | tee -a "$LOG"; exit 1; }
done
[ "$(table_ok player_career)" = "1" ] || { echo "[0025] ERREUR : table player_career absente" | tee -a "$LOG"; exit 1; }

echo "[0025]    backfill XP par lots de $BATCH parties" | tee -a "$LOG"
backfill 2>&1 | grep -v ExperimentalWarning | tee -a "$LOG" || { echo "[0025] ERREUR backfill (relançable : BACKFILL_ONLY=1 ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }

echo "[0025] 4/4 vérifications"
query "SELECT COUNT(*) AS lignes, COUNT(xp) AS avec_xp, SUM(xp_v = 1) AS xp_v1, (SELECT COUNT(*) FROM player_career) AS carrieres, (SELECT COUNT(*) FROM player_career WHERE shared = 1) AS partages, (SELECT COUNT(DISTINCT player_name) FROM replay_player_games) AS pseudos FROM replay_player_games" | tee -a "$LOG"
MISSING=$(scalar "SELECT COUNT(*) AS n FROM replay_player_games WHERE xp IS NULL")
[ "$MISSING" = "0" ] || { echo "[0025] ERREUR : $MISSING ligne(s) sans XP — relancer BACKFILL_ONLY=1" | tee -a "$LOG"; exit 1; }
echo "[0025] OK — schéma présent, XP calculée sur toutes les lignes (journal : $LOG)." | tee -a "$LOG"
