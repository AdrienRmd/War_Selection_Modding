#!/usr/bin/env bash
# apply-0019.sh — Migration 0019 (refonte M0, 05/12/2026) : table dérivée
# replay_benchmarks (mode × saison × métrique, quantiles p10–p99 + n).
# Purement additive (CREATE TABLE/INDEX IF NOT EXISTS), aucune donnée copiée,
# aucune table existante touchée. Patron apply-0018 : backup frais du
# STATE_DIR réellement ciblé AVANT toute écriture, détection d'état par
# sqlite_master + pragma_table_info, idempotence, DRY_RUN.
#
# Usage : cd ~/war_selecion && bash deploy/vps/apply-0019.sh
#         DRY_RUN=1 bash deploy/vps/apply-0019.sh
# Pas de restart ws-atlas nécessaire (même fichier SQLite ouvert par le worker).
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0019-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0019-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0019_replay_benchmarks.sql"
COLS="mode season metric n p10 p25 p50 p75 p90 p95 p99 updated_at"

. deploy/vps/lib-d1-retry.sh  # d1_retry : backoff 5/15/60 s sur SQLITE_BUSY
W=(d1_retry node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to "$STATE_DIR")

mkdir -p "$BACKUP_DIR"

query() {
  "${W[@]}" --command "$1" --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(JSON.stringify(j[0].results));})'
}
scalar() {
  query "$1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0]?.n ?? 0))'
}
table_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='replay_benchmarks'"; }
index_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='index' AND name='pk_replay_benchmarks'"; }
cols_ok() { scalar "SELECT COUNT(*) AS n FROM pragma_table_info('replay_benchmarks')"; }

echo "[0019] D1 locale de production : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0019] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0019] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0019] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
[ "$(scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='replay_results'")" = "1" ] \
  || { echo "[0019] ERREUR : replay_results absente — base inattendue, arrêt" >&2; exit 1; }

echo "[0019] 1/4 backup frais → $BACKUP"
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")"
echo "[0019]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0019 $STAMP — replay_benchmarks (additif)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0019] 2/4 détection d'état"
T=$(table_ok); I=$(index_ok)
echo "[0019]    table=$T index=$I" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0019] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

echo "[0019] 3/4 application de $SQL_FILE"
if [ "$T" = "1" ] && [ "$I" = "1" ]; then
  echo "[0019]    déjà migrée — application SAUTÉE (idempotence)" | tee -a "$LOG"
else
  "${W[@]}" --file "$SQL_FILE" | tee -a "$LOG"   # IF NOT EXISTS : sûr même en état partiel
fi

echo "[0019] 4/4 vérifications"
[ "$(table_ok)" = "1" ] || { echo "[0019] ERREUR : table absente" | tee -a "$LOG"; exit 1; }
[ "$(index_ok)" = "1" ] || { echo "[0019] ERREUR : index absent" | tee -a "$LOG"; exit 1; }
N=$(cols_ok); EXPECT=$(echo $COLS | wc -w)
[ "$N" = "$EXPECT" ] || { echo "[0019] ERREUR : $N colonnes (attendu $EXPECT)" | tee -a "$LOG"; exit 1; }
query "SELECT COUNT(*) AS rows FROM replay_benchmarks" | tee -a "$LOG"
echo "[0019] OK — replay_benchmarks présente ($N colonnes, index unique)." | tee -a "$LOG"
