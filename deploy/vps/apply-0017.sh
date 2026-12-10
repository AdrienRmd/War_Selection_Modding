#!/usr/bin/env bash
# apply-0017.sh — Migration 0017 : tables Steam Charts (steam_samples,
# steam_monthly, steam_meta) — purement additive (patron apply-0016 :
# backup du STATE_DIR réel, détection d'état, idempotence, DRY_RUN).
#
# Étapes (arrêt sur premier échec) :
#   1. Backup FRAIS du STATE_DIR ciblé AVANT toute écriture.
#   2. Détection d'état : les 3 tables existent-elles déjà ?
#   3. Application de drizzle/0017_steam_charts.sql (SAUTÉE si déjà migrée).
#   4. Vérifications : 3 tables + index présents.
#
# Usage : cd ~/war_selecion && bash deploy/vps/apply-0017.sh
#         DRY_RUN=1 bash deploy/vps/apply-0017.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="$HOME/backups"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0017-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0017-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0017_steam_charts.sql"

. deploy/vps/lib-d1-retry.sh  # d1_retry : backoff 5/15/60 s sur SQLITE_BUSY
W=(d1_retry node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to "$STATE_DIR")

mkdir -p "$BACKUP_DIR"

query() {
  local sql="$1"
  "${W[@]}" --command "$sql" --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(JSON.stringify(j[0].results));})'
}
count_tables() {
  query "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('steam_samples','steam_monthly','steam_meta')" \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0]?.n ?? 0))'
}

echo "[0017] D1 locale de production : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0017] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0017] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
echo "[0017] 1/4 backup frais → $BACKUP"
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")"
echo "[0017]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{
  echo "apply-0017 $STAMP — tables Steam Charts (additif)"
  echo "backup: $BACKUP"
} > "$LOG"

echo "[0017] 2/4 détection d'état"
N=$(count_tables)
case "$N" in
  3) MIGRATED=1 ;;
  0) MIGRATED=0 ;;
  *) echo "[0017] ERREUR : état partiel ($N/3 tables) — intervention manuelle" | tee -a "$LOG" >&2; exit 1 ;;
esac
echo "[0017]    base $([ "$MIGRATED" = "1" ] && echo 'déjà 0017' || echo 'pré-0017')" | tee -a "$LOG"

if [ "$DRY_RUN" = "1" ]; then
  echo "[0017] DRY_RUN : arrêt avant application." | tee -a "$LOG"
  exit 0
fi

echo "[0017] 3/4 application de $SQL_FILE"
if [ "$MIGRATED" = "1" ]; then
  echo "[0017]    déjà migrée — application SAUTÉE (idempotence)" | tee -a "$LOG"
else
  "${W[@]}" --file "$SQL_FILE" | tee -a "$LOG"
fi

echo "[0017] 4/4 vérifications"
[ "$(count_tables)" = "3" ] || { echo "[0017] ERREUR : tables absentes" | tee -a "$LOG"; exit 1; }
IDX=$(query "SELECT name FROM sqlite_master WHERE type='index' AND name='idx_steam_samples_source_ts'")
echo "$IDX" | grep -q idx_steam_samples_source_ts || { echo "[0017] ERREUR : index absent" | tee -a "$LOG"; exit 1; }
echo "[0017] OK — 3 tables Steam + index présents." | tee -a "$LOG"
