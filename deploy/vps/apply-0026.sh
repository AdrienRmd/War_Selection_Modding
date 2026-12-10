#!/usr/bin/env bash
# apply-0026.sh — Migration 0026 (10/12/2026) : « À la une » des cartes et mods.
# Purement ADDITIVE :
#   - CREATE TABLE featured_items (target_type, target_id, rank, featured_at,
#     featured_by, PK(target_type, target_id)) + idx_featured_items_rank.
# Aucune table existante modifiée (featured_maps / Stalingrad et
# creators.featured_rank intacts), aucune ligne copiée.
#
# Patron apply-0022/0025 : backup frais du STATE_DIR AVANT toute écriture
# (+ copies SQLite cohérentes si le service écrit pendant l'archivage),
# détection d'état, CREATE … IF NOT EXISTS uniquement, d1_retry (SQLITE_BUSY).
#
# ORDRE : le build qui lit featured_items tolère son absence (repli sans
# jointure, rangs vides) — appliquer 0026 avant OU après le restart.
# Écritures D1 : sous verrou partagé.
#
# Usage : cd ~/war_selecion && flock -n /run/user/1000/ws-d1-ecriture.lock bash deploy/vps/apply-0026.sh
#         DRY_RUN=1 bash deploy/vps/apply-0026.sh   (backup + état seulement)
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0026-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0026-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0026_featured_items.sql"
COLS="target_type target_id rank featured_at featured_by"

. deploy/vps/lib-d1-retry.sh  # d1_retry : backoff 5/15/60 s sur SQLITE_BUSY
W=(d1_retry node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to "$STATE_DIR")

mkdir -p "$BACKUP_DIR"

query() {
  "${W[@]}" --command "$1" --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(JSON.stringify(j[0].results));})'
}
scalar() {
  query "$1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0]?.n ?? 0))'
}
table_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='$1'"; }
index_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='index' AND name='$1'"; }

echo "[0026] D1 locale de production : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0026] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0026] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0026] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
[ "$(table_ok maps)" = "1" ] || { echo "[0026] ERREUR : table maps absente — base inattendue, arrêt" >&2; exit 1; }

echo "[0026] 1/4 backup frais → $BACKUP"
TAR_RC=0
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")" || TAR_RC=$?
if [ "$TAR_RC" -eq 1 ]; then
  echo "[0026]    tar : fichier modifié pendant la copie — ajout de copies SQLite cohérentes"
  for db in "$STATE_DIR"/v3/d1/miniflare-D1DatabaseObject/*.sqlite; do
    [ "$(basename "$db")" = "metadata.sqlite" ] && continue
    sqlite3 "$db" ".backup '$BACKUP_DIR/pre-0026-$STAMP-$(basename "$db")'"
    echo "[0026]    copie cohérente : $BACKUP_DIR/pre-0026-$STAMP-$(basename "$db")"
  done
elif [ "$TAR_RC" -ne 0 ]; then
  echo "[0026] ERREUR : backup impossible (tar rc=$TAR_RC) — arrêt avant toute écriture" >&2; exit 1
fi
echo "[0026]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0026 $STAMP — featured_items (additif)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0026] 2/4 détection d'état"
STATE="featured_items=$(table_ok featured_items) idx_featured_items_rank=$(index_ok idx_featured_items_rank) featured_maps=$(table_ok featured_maps)"
echo "[0026]    $STATE" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0026] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")

echo "[0026] 3/4 application de $SQL_FILE"
APPLIED=0
for stmt in "${STATEMENTS[@]}"; do
  if ! [[ "$stmt" == "CREATE TABLE IF NOT EXISTS"* || "$stmt" == "CREATE INDEX IF NOT EXISTS"* ]]; then
    echo "[0026] ERREUR : instruction non idempotente inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
  echo "[0026]    → ${stmt%%(*}" | tee -a "$LOG"
  "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0026] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
  APPLIED=$((APPLIED + 1))
done
echo "[0026]    $APPLIED instruction(s) exécutée(s)" | tee -a "$LOG"

echo "[0026] 4/4 vérifications"
[ "$(table_ok featured_items)" = "1" ] || { echo "[0026] ERREUR : table featured_items absente" | tee -a "$LOG"; exit 1; }
N=$(scalar "SELECT COUNT(*) AS n FROM pragma_table_info('featured_items')"); EXPECT=$(echo $COLS | wc -w)
[ "$N" = "$EXPECT" ] || { echo "[0026] ERREUR : featured_items a $N colonnes (attendu $EXPECT)" | tee -a "$LOG"; exit 1; }
[ "$(index_ok idx_featured_items_rank)" = "1" ] || { echo "[0026] ERREUR : index idx_featured_items_rank absent" | tee -a "$LOG"; exit 1; }
[ "$(table_ok featured_maps)" = "1" ] || { echo "[0026] ERREUR : featured_maps disparue ?!" | tee -a "$LOG"; exit 1; }
query "SELECT (SELECT COUNT(*) FROM featured_items) AS featured_items, (SELECT COUNT(*) FROM featured_maps) AS featured_maps, (SELECT COUNT(*) FROM maps) AS maps" | tee -a "$LOG"
echo "[0026] OK — table featured_items présente, featured_maps intacte (journal : $LOG)." | tee -a "$LOG"
