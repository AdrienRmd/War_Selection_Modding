#!/usr/bin/env bash
# apply-0030.sh — Migration 0030 (11/12/2026) : départs volontaires avant
# la fin (mission B, dictée « Éliminations 0,5 — beaucoup d'abandons ? »).
#   - replay_player_games : + left_game INTEGER NULL (NULL = non mesuré)
#   - RATTRAPAGE des lignes existantes DEPUIS les médailles stockées (aucun
#     refetch, aucun re-parse) :
#       1) left_game = 1 où le joueur a deserter ou ghost (médailles
#          construites sur les MÊMES événements elimination.leftGame) ;
#       2) left_game = 0 pour les autres joueurs des parties où les
#          éliminations ont été mesurées (eliminations_x100 non NULL chez
#          au moins un joueur ⇒ timeline de survie présente ⇒ mesurable).
#     Les joueurs des parties sans éliminations mesurées restent NULL
#     (non mesuré — jamais de 0 inventé). Part mesurée : ≈ 15 %.
#
# Patron apply-0028 (backup frais du STATE_DIR AVANT toute écriture, détection
# d'état, ALTER sauté si la colonne existe déjà, DRY_RUN, d1_retry) ; les
# UPDATE de rattrapage sont idempotents par construction (WHERE left_game
# IS NULL) et exécutés seulement après l'ALTER.
#
# ORDRE DE DÉPLOIEMENT : appliquer 0030 AVANT de redémarrer sur le build qui
# écrit la colonne (lib/replay-stats : INSERT/UPDATE left_game) — sinon toute
# soumission de replay échoue (colonne inconnue → 500). La lecture (SELECT
# AVG(left_game) de /stats) tolère l'absence de la colonne (NULL).
# Écritures D1 : sous verrou partagé ws-d1-ecriture.lock.
#
# Usage : cd ~/war_selecion && flock -w 600 /run/user/1000/ws-d1-ecriture.lock bash deploy/vps/apply-0030.sh
#         DRY_RUN=1 bash deploy/vps/apply-0030.sh   (backup + état seulement)
#         STATE_DIR=/tmp/copie/.wrangler/state DRY_RUN=1 bash deploy/vps/apply-0030.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0030-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0030-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0030_left_game.sql"
TABLES="replay_player_games"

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

echo "[0030] D1 locale : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0030] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0030] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0030] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
for t in $TABLES; do
  [ "$(table_ok "$t")" = "1" ] || { echo "[0030] ERREUR : table $t absente — base inattendue, arrêt" >&2; exit 1; }
done

echo "[0030] 1/5 backup frais → $BACKUP"
TAR_RC=0
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")" || TAR_RC=$?
if [ "$TAR_RC" -eq 1 ]; then
  echo "[0030]    tar : fichier modifié pendant la copie — ajout de copies SQLite cohérentes"
  for db in "$STATE_DIR"/v3/d1/miniflare-D1DatabaseObject/*.sqlite; do
    [ "$(basename "$db")" = "metadata.sqlite" ] && continue
    sqlite3 "$db" ".backup '$BACKUP_DIR/pre-0030-$STAMP-$(basename "$db")'"
    echo "[0030]    copie cohérente : $BACKUP_DIR/pre-0030-$STAMP-$(basename "$db")"
  done
elif [ "$TAR_RC" -ne 0 ]; then
  echo "[0030] ERREUR : backup impossible (tar rc=$TAR_RC) — arrêt avant toute écriture" >&2; exit 1
fi
echo "[0030]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0030 $STAMP — départs volontaires left_game (additif + rattrapage medals)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0030] 2/5 détection d'état"
STATE=""
for t in $TABLES; do STATE="$STATE $t.left_game=$(col_ok "$t" left_game)"; done
echo "[0030]  $STATE" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0030] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

# Découpe sur les breakpoints drizzle ; une instruction par entrée NUL-séparée.
mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    // Commentaires SQL retirés (le texte passe par --command).
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")

echo "[0030] 3/5 application de $SQL_FILE"
APPLIED=0; SKIPPED=0
for stmt in "${STATEMENTS[@]}"; do
  if [[ "$stmt" =~ ^ALTER\ TABLE\ \`([a-z_]+)\`\ ADD\ \`([a-z_0-9]+)\` ]]; then
    tbl="${BASH_REMATCH[1]}"; col="${BASH_REMATCH[2]}"
    if [ "$(col_ok "$tbl" "$col")" = "1" ]; then
      echo "[0030]    $tbl.$col déjà présente — SAUTÉE" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
    echo "[0030]    → $stmt" | tee -a "$LOG"
    "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0030] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
    APPLIED=$((APPLIED + 1))
  else
    echo "[0030] ERREUR : instruction non idempotente inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
done
echo "[0030]    $APPLIED ALTER exécuté(s), $SKIPPED sauté(s)" | tee -a "$LOG"

echo "[0030] 4/5 rattrapage depuis les médailles (idempotent, aucun refetch)"
UPDATE1="UPDATE replay_player_games SET left_game = 1 WHERE left_game IS NULL AND (medals LIKE '%\"deserter\"%' OR medals LIKE '%\"ghost\"%')"
UPDATE2="UPDATE replay_player_games SET left_game = 0 WHERE left_game IS NULL AND code IN (SELECT code FROM replay_player_games WHERE eliminations_x100 IS NOT NULL)"
for upd in "$UPDATE1" "$UPDATE2"; do
  before="$(scalar "SELECT COUNT(*) AS n FROM replay_player_games WHERE left_game IS NULL")"
  echo "[0030]    → ${upd:0:96}…" | tee -a "$LOG"
  "${W[@]}" --command "$upd" >> "$LOG" 2>&1 || { echo "[0030] ERREUR au rattrapage (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
  after="$(scalar "SELECT COUNT(*) AS n FROM replay_player_games WHERE left_game IS NULL")"
  echo "[0030]    NULL restants : $before → $after" | tee -a "$LOG"
done

echo "[0030] 5/5 vérifications"
[ "$(col_ok replay_player_games left_game)" = "1" ] || { echo "[0030] ERREUR : colonne replay_player_games.left_game absente" | tee -a "$LOG"; exit 1; }
query "SELECT (SELECT COUNT(*) FROM replay_player_games) AS participations, (SELECT COUNT(*) FROM replay_player_games WHERE left_game IS NOT NULL) AS mesured, (SELECT COUNT(*) FROM replay_player_games WHERE left_game = 1) AS departs" | tee -a "$LOG"
echo "[0030] OK — colonne présente, rattrapage appliqué (journal : $LOG)." | tee -a "$LOG"
