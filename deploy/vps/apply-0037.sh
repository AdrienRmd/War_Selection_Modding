#!/usr/bin/env bash
# apply-0037.sh — Migration 0037 (18/12/2026, mission m35-latence) : index
# COUVRANT du classement toutes périodes + ANALYZE ciblé.
# STRICTEMENT ADDITIVE :
#   - CREATE INDEX IF NOT EXISTS idx_replay_player_games_name_points
#       ON replay_player_games (player_name, points)
#   - ANALYZE replay_player_games  (statistiques de CETTE table seulement)
# Aucun DROP / ALTER / UPDATE / DELETE : aucune ligne touchée (vérifié en 4/4 :
# nombre de lignes identique avant/après).
#
# Patron lib-backup-retention (en-tête d'apply-0035.sh) : backup frais
# compressé AVANT toute écriture, d1_retry, détection d'état, idempotence
# (index présent → CREATE sauté ; ANALYZE rejouable), DRY_RUN.
#
# ORDRE DE DÉPLOIEMENT : indifférent vis-à-vis du build (le code m35 marche
# avec ou sans l'index ; sans lui la reconstruction de fond du classement
# reste lente). Recommandé : appliquer 0037 AVANT le redémarrage sur le build
# m35. Durée mesurée sur copie prod : CREATE INDEX ~1,4 s, ANALYZE ~0,5 s —
# écritures brèves, la base reste lisible (WAL) pendant ce temps.
# Écritures D1 : sous verrou partagé ws-d1-ecriture.lock.
#
# Usage : cd ~/war_selecion && flock -w 600 /run/user/1000/ws-d1-ecriture.lock bash deploy/vps/apply-0037.sh
#         DRY_RUN=1 bash deploy/vps/apply-0037.sh   (backup + état seulement)
#         STATE_DIR=/tmp/copie/.wrangler/state DRY_RUN=1 bash deploy/vps/apply-0037.sh
# Variable : WRANGLER_CONFIG (défaut dist/server/wrangler.json).
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
STAMP="$(date +%Y%m%d-%H%M%S)"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0037_rank_covering_index.sql"
WRANGLER_CONFIG="${WRANGLER_CONFIG:-dist/server/wrangler.json}"
INDEX="idx_replay_player_games_name_points"
TABLE="replay_player_games"
export RET_MISSION="${RET_MISSION:-m35-latence}"

. deploy/vps/lib-d1-retry.sh  # d1_retry : backoff 5/15/60 s sur SQLITE_BUSY
. deploy/vps/lib-backup-retention.sh
W=(d1_retry node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config "$WRANGLER_CONFIG" --persist-to "$STATE_DIR")

query() {
  "${W[@]}" --command "$1" --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(JSON.stringify(j[0].results));})'
}
scalar() {
  query "$1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0]?.n ?? 0))'
}
index_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='index' AND name='$1'"; }
table_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='$1'"; }
plan() { query "EXPLAIN QUERY PLAN SELECT player_name, SUM(points) AS total FROM replay_player_games GROUP BY player_name ORDER BY total DESC LIMIT 2000"; }

echo "[0037] D1 locale : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0037] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0037] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f "$WRANGLER_CONFIG" ] || { echo "[0037] ERREUR : $WRANGLER_CONFIG absent (build requis)" >&2; exit 1; }
[ "$(table_ok "$TABLE")" = "1" ] || { echo "[0037] ERREUR : table $TABLE absente — base inattendue, arrêt" >&2; exit 1; }

ret_init "0037" "$STATE_DIR" "$STAMP"
LOG="$RET_BACKUP_DIR/apply-0037-$STAMP.log"

echo "[0037] 1/4 backup frais (lib-backup-retention)"
ret_backup "$TABLE" || exit $?
{ echo "apply-0037 $STAMP — index couvrant $INDEX + ANALYZE $TABLE (additif)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0037] 2/4 détection d'état"
BEFORE=$(scalar "SELECT COUNT(*) AS n FROM $TABLE")
echo "[0037]    $INDEX=$(index_ok "$INDEX") ; lignes $TABLE=$BEFORE" | tee -a "$LOG"
echo "[0037]    plan AVANT : $(plan)" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0037] DRY_RUN : arrêt avant application." | tee -a "$LOG"; ret_mark DRY_RUN; exit 0; fi

# Découpe sur les breakpoints drizzle ; une instruction par entrée NUL-séparée.
mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    // Commentaires SQL retirés (le texte passe par --command).
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")

echo "[0037] 3/4 application de $SQL_FILE"
APPLIED=0; SKIPPED=0
for stmt in "${STATEMENTS[@]}"; do
  if [[ "$stmt" =~ ^CREATE\ INDEX\ IF\ NOT\ EXISTS\ \`([a-z_]+)\`\ ON\ \`replay_player_games\` ]]; then
    if [ "$(index_ok "${BASH_REMATCH[1]}")" = "1" ]; then
      echo "[0037]    index ${BASH_REMATCH[1]} déjà présent — SAUTÉ (idempotence)" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
  elif [[ ! "$stmt" =~ ^ANALYZE\ \`replay_player_games\`\;?$ ]]; then
    echo "[0037] ERREUR : instruction inattendue (seuls CREATE INDEX IF NOT EXISTS et ANALYZE ciblé sont admis) : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
  echo "[0037]    → $stmt" | tee -a "$LOG"
  T0=$(date +%s%N)
  "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0037] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
  echo "[0037]      $(( ($(date +%s%N) - T0) / 1000000 )) ms (wrangler compris)" | tee -a "$LOG"
  APPLIED=$((APPLIED + 1))
done
echo "[0037]    $APPLIED instruction(s) exécutée(s), $SKIPPED sautée(s)" | tee -a "$LOG"

echo "[0037] 4/4 vérifications"
[ "$(index_ok "$INDEX")" = "1" ] || { echo "[0037] ERREUR : index $INDEX absent" | tee -a "$LOG"; exit 1; }
AFTER=$(scalar "SELECT COUNT(*) AS n FROM $TABLE")
[ "$AFTER" = "$BEFORE" ] || { echo "[0037] ERREUR : nombre de lignes changé ($BEFORE → $AFTER)" | tee -a "$LOG"; exit 1; }
PLAN_AFTER="$(plan)"
echo "[0037]    plan APRÈS : $PLAN_AFTER" | tee -a "$LOG"
case "$PLAN_AFTER" in
  *"COVERING INDEX $INDEX"*) ;;
  *) echo "[0037] ERREUR : le classement n'utilise pas l'index couvrant" | tee -a "$LOG"; exit 1 ;;
esac
echo "[0037] OK — index présent, $AFTER ligne(s) intactes, plan couvrant (journal : $LOG)." | tee -a "$LOG"
ret_mark APPLIED
