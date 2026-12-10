#!/usr/bin/env bash
# apply-0022.sh — Migration 0022 (09/12/2026) : votes communautaires + « À la une ».
# Purement ADDITIVE :
#   - CREATE TABLE votes (id, target_type, target_id, user_id, created_at)
#     + idx_votes_unique UNIQUE(target_type,target_id,user_id)
#     + idx_votes_user (user_id,target_type) ;
#   - creators : + featured_rank (INTEGER NULL — NULL = pas à la une).
# Aucune donnée copiée, aucune ligne existante modifiée.
#
# Patron apply-0020 (backup frais du STATE_DIR AVANT toute écriture, détection
# d'état, idempotence, DRY_RUN) : chaque ALTER TABLE ADD n'est exécuté que si
# la colonne manque ; les CREATE portent IF NOT EXISTS.
#
# ORDRE DE DÉPLOIEMENT : appliquer 0022 AVANT de redémarrer sur le build qui
# embarque les votes (les lectures /createurs, /mods et /maps interrogent la
# table votes et la colonne featured_rank).
#
# Usage : cd ~/war_selecion && bash deploy/vps/apply-0022.sh
#         DRY_RUN=1 bash deploy/vps/apply-0022.sh   (backup + état seulement)
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0022-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0022-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0022_votes_featured.sql"
VOTE_COLS="id target_type target_id user_id created_at"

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
index_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='index' AND name='$1'"; }

echo "[0022] D1 locale de production : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0022] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0022] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0022] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
[ "$(table_ok creators)" = "1" ] || { echo "[0022] ERREUR : table creators absente — base inattendue, arrêt" >&2; exit 1; }

echo "[0022] 1/4 backup frais → $BACKUP"
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")"
echo "[0022]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0022 $STAMP — votes + featured_rank (additif)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0022] 2/4 détection d'état"
STATE="creators.featured_rank=$(col_ok creators featured_rank) votes=$(table_ok votes) idx_votes_unique=$(index_ok idx_votes_unique) idx_votes_user=$(index_ok idx_votes_user)"
echo "[0022]   $STATE" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0022] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

echo "[0022] 3/4 application de $SQL_FILE (instruction par instruction)"
# Découpe sur les breakpoints drizzle ; une instruction par ligne NUL-séparée.
mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    const t = s.trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")
APPLIED=0; SKIPPED=0
for stmt in "${STATEMENTS[@]}"; do
  if [[ "$stmt" =~ ^ALTER\ TABLE\ \`([a-z_]+)\`\ ADD\ \`([a-z_]+)\` ]]; then
    tbl="${BASH_REMATCH[1]}"; col="${BASH_REMATCH[2]}"
    if [ "$(col_ok "$tbl" "$col")" = "1" ]; then
      echo "[0022]    $tbl.$col déjà présente — SAUTÉE" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
  elif ! [[ "$stmt" =~ IF\ NOT\ EXISTS ]]; then
    echo "[0022] ERREUR : instruction non idempotente inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
  echo "[0022]    → ${stmt:0:90}" | tee -a "$LOG"
  "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0022] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
  APPLIED=$((APPLIED + 1))
done
echo "[0022]    $APPLIED instruction(s) exécutée(s), $SKIPPED sautée(s)" | tee -a "$LOG"

echo "[0022] 4/4 vérifications"
[ "$(col_ok creators featured_rank)" = "1" ] || { echo "[0022] ERREUR : creators.featured_rank absente" | tee -a "$LOG"; exit 1; }
[ "$(table_ok votes)" = "1" ] || { echo "[0022] ERREUR : table votes absente" | tee -a "$LOG"; exit 1; }
N=$(scalar "SELECT COUNT(*) AS n FROM pragma_table_info('votes')"); EXPECT=$(echo $VOTE_COLS | wc -w)
[ "$N" = "$EXPECT" ] || { echo "[0022] ERREUR : votes a $N colonnes (attendu $EXPECT)" | tee -a "$LOG"; exit 1; }
for idx in idx_votes_unique idx_votes_user; do
  [ "$(index_ok "$idx")" = "1" ] || { echo "[0022] ERREUR : index $idx absent" | tee -a "$LOG"; exit 1; }
done
query "SELECT COUNT(*) AS creators, SUM(featured_rank IS NOT NULL) AS featured, (SELECT COUNT(*) FROM votes) AS votes FROM creators" | tee -a "$LOG"
echo "[0022] OK — table votes + creators.featured_rank présentes." | tee -a "$LOG"
