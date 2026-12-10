#!/usr/bin/env bash
# apply-0018.sh — Migration 0018 : vues de lecture Steam Charts
# (steam_player_samples, steam_monthly_stats) au-dessus des tables 0017.
# Purement additive (CREATE VIEW IF NOT EXISTS), aucune donnée copiée.
# Patron apply-0017 : backup du STATE_DIR réel, détection d'état, idempotence, DRY_RUN.
#
# Usage : cd ~/war_selecion && bash deploy/vps/apply-0018.sh
#         DRY_RUN=1 bash deploy/vps/apply-0018.sh
# Pas de restart ws-atlas nécessaire : le worker (wrangler dev --persist-to
# .wrangler/state) ouvre le même fichier SQLite et voit le nouveau schéma.
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="$HOME/backups"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0018-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0018-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0018_steam_views.sql"

. deploy/vps/lib-d1-retry.sh  # d1_retry : backoff 5/15/60 s sur SQLITE_BUSY
W=(d1_retry node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to "$STATE_DIR")

mkdir -p "$BACKUP_DIR"

query() {
  "${W[@]}" --command "$1" --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(JSON.stringify(j[0].results));})'
}
count() {
  query "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='$1' AND name IN ($2)" \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0]?.n ?? 0))'
}
VIEWS="'steam_player_samples','steam_monthly_stats'"

echo "[0018] D1 locale de production : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0018] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0018] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ "$(count table "'steam_samples','steam_monthly'")" = "2" ] || { echo "[0018] ERREUR : tables 0017 absentes (appliquer apply-0017.sh d'abord)" >&2; exit 1; }

echo "[0018] 1/4 backup frais → $BACKUP"
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")"
echo "[0018]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0018 $STAMP — vues Steam Charts (additif)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0018] 2/4 détection d'état"
N=$(count view "$VIEWS")
echo "[0018]    $N/2 vue(s) déjà présente(s)" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0018] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

echo "[0018] 3/4 application de $SQL_FILE"
if [ "$N" = "2" ]; then
  echo "[0018]    déjà migrée — application SAUTÉE (idempotence)" | tee -a "$LOG"
else
  "${W[@]}" --file "$SQL_FILE" | tee -a "$LOG"   # IF NOT EXISTS : sûr même en état partiel
fi

echo "[0018] 4/4 vérifications"
[ "$(count view "$VIEWS")" = "2" ] || { echo "[0018] ERREUR : vues absentes" | tee -a "$LOG"; exit 1; }
query "SELECT (SELECT COUNT(*) FROM steam_player_samples) AS samples, (SELECT COUNT(*) FROM steam_monthly_stats) AS months" | tee -a "$LOG"
echo "[0018] OK — 2 vues Steam présentes et lisibles." | tee -a "$LOG"
