#!/usr/bin/env bash
# apply-0033.sh — Migration 0033 (16/12/2026) : liaison compte ↔ joueur + favoris.
# ADDITIF :
#   - CREATE TABLE user_player_links (PK user_id : un joueur lié par compte) ;
#   - CREATE TABLE user_player_favorites (PK user_id + player_name)
#     (+ idx_user_player_favorites_user_created).
# Aucun ALTER, aucun UPDATE, aucun DROP.
#
# Patron apply-0031 (backup frais du STATE_DIR AVANT toute écriture, détection
# d'état, DRY_RUN, d1_retry, CREATE … IF NOT EXISTS). Toute autre instruction ⇒ arrêt.
#
# ORDRE : le code déployé tolère l'absence des tables (lectures ⇒ vide,
# écritures ⇒ 503 « migration requise ») — appliquer 0033 avant OU après le restart.
# Écritures D1 : sous verrou partagé ws-d1-ecriture.lock.
#
# Usage : cd ~/war_selecion && flock -w 600 /run/user/1000/ws-d1-ecriture.lock bash deploy/vps/apply-0033.sh
#         DRY_RUN=1 bash deploy/vps/apply-0033.sh   (backup + état seulement)
#         STATE_DIR=/tmp/copie/.wrangler/state DRY_RUN=1 bash deploy/vps/apply-0033.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0033-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0033-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0033_player_links_favorites.sql"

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

echo "[0033] D1 locale : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0033] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0033] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0033] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
[ "$(table_ok users)" = "1" ] || { echo "[0033] ERREUR : table users absente — base inattendue, arrêt" >&2; exit 1; }

echo "[0033] 1/4 backup frais → $BACKUP"
TAR_RC=0
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")" || TAR_RC=$?
if [ "$TAR_RC" -eq 1 ]; then
  echo "[0033]    tar : fichier modifié pendant la copie — ajout de copies SQLite cohérentes"
  for db in "$STATE_DIR"/v3/d1/miniflare-D1DatabaseObject/*.sqlite; do
    [ "$(basename "$db")" = "metadata.sqlite" ] && continue
    sqlite3 "$db" ".backup '$BACKUP_DIR/pre-0033-$STAMP-$(basename "$db")'"
    echo "[0033]    copie cohérente : $BACKUP_DIR/pre-0033-$STAMP-$(basename "$db")"
  done
elif [ "$TAR_RC" -ne 0 ]; then
  echo "[0033] ERREUR : backup impossible (tar rc=$TAR_RC) — arrêt avant toute écriture" >&2; exit 1
fi
echo "[0033]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0033 $STAMP — liaison compte-joueur + favoris (additif)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0033] 2/4 détection d'état"
STATE="user_player_links=$(table_ok user_player_links) user_player_favorites=$(table_ok user_player_favorites) idx_user_player_favorites_user_created=$(index_ok idx_user_player_favorites_user_created)"
echo "[0033]    $STATE" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0033] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")

echo "[0033] 3/4 application de $SQL_FILE"
APPLIED=0; SKIPPED=0
for stmt in "${STATEMENTS[@]}"; do
  if [[ "$stmt" =~ ^ALTER\ TABLE\ \`([a-z_]+)\`\ ADD\ \`([a-z_0-9]+)\` ]]; then
    tbl="${BASH_REMATCH[1]}"; col="${BASH_REMATCH[2]}"
    if [ "$(col_ok "$tbl" "$col")" = "1" ]; then
      echo "[0033]    $tbl.$col déjà présente — SAUTÉE" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
    echo "[0033]    → $stmt" | tee -a "$LOG"
  elif [[ "$stmt" == "CREATE TABLE IF NOT EXISTS"* || "$stmt" == "CREATE INDEX IF NOT EXISTS"* ]]; then
    echo "[0033]    → ${stmt%%(*}" | tee -a "$LOG"
  else
    echo "[0033] ERREUR : instruction non idempotente inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
  "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0033] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
  APPLIED=$((APPLIED + 1))
done
echo "[0033]    $APPLIED instruction(s) exécutée(s), $SKIPPED sautée(s)" | tee -a "$LOG"

echo "[0033] 4/4 vérifications"
[ "$(table_ok user_player_links)" = "1" ] || { echo "[0033] ERREUR : table user_player_links absente" | tee -a "$LOG"; exit 1; }
[ "$(table_ok user_player_favorites)" = "1" ] || { echo "[0033] ERREUR : table user_player_favorites absente" | tee -a "$LOG"; exit 1; }
[ "$(index_ok idx_user_player_favorites_user_created)" = "1" ] || { echo "[0033] ERREUR : index idx_user_player_favorites_user_created absent" | tee -a "$LOG"; exit 1; }
query "SELECT (SELECT COUNT(*) FROM user_player_links) AS links, (SELECT COUNT(*) FROM user_player_favorites) AS favorites" | tee -a "$LOG"
echo "[0033] OK — user_player_links et user_player_favorites présentes (journal : $LOG)." | tee -a "$LOG"
