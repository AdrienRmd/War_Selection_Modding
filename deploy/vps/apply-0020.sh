#!/usr/bin/env bash
# apply-0020.sh — Migration 0020 (09/12/2026) : connexion Discord.
# Purement ADDITIVE :
#   - users : + discord_id, + gotrue_id, + discord_username (TEXT nullable),
#     + has_password (INTEGER NOT NULL DEFAULT 1 : comptes existants = 1)
#     + index unique partiel idx_users_discord_id (WHERE discord_id IS NOT NULL) ;
#   - CREATE TABLE oauth_states (état PKCE éphémère) + idx_oauth_states_expires.
# Aucune donnée copiée, aucune ligne existante modifiée.
#
# Patron apply-0019 (backup frais du STATE_DIR ciblé AVANT toute écriture,
# détection d'état, idempotence, DRY_RUN) + leçon apply-0015 : un ALTER TABLE
# ADD n'est PAS idempotent en SQLite (« duplicate column ») → le SQL est
# appliqué instruction par instruction, chaque ADD n'étant exécuté que si la
# colonne manque (pragma_table_info) ; les CREATE portent IF NOT EXISTS. Une
# base partiellement migrée est donc complétée sans erreur.
#
# ORDRE DE DÉPLOIEMENT : appliquer 0020 AVANT le build qui embarque le code
# Discord (le code est tolérant — endpoint me en repli « email » — mais le
# callback exige les colonnes). Sans effet sur le code actuellement servi.
#
# Usage : cd ~/war_selecion && bash deploy/vps/apply-0020.sh
#         DRY_RUN=1 bash deploy/vps/apply-0020.sh   (backup + état seulement)
# Pas de restart ws-atlas nécessaire pour la migration (même fichier SQLite).
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0020-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0020-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0020_discord_auth.sql"
USER_COLS="discord_id gotrue_id discord_username has_password"
STATE_COLS="state_hash verifier return_to mode expires_at created_at"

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

echo "[0020] D1 locale de production : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0020] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0020] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0020] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
[ "$(table_ok users)" = "1" ] || { echo "[0020] ERREUR : table users absente — base inattendue, arrêt" >&2; exit 1; }

echo "[0020] 1/4 backup frais → $BACKUP"
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")"
echo "[0020]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0020 $STAMP — connexion Discord (additif)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0020] 2/4 détection d'état"
STATE=""
for c in $USER_COLS; do STATE="$STATE users.$c=$(col_ok users "$c")"; done
STATE="$STATE oauth_states=$(table_ok oauth_states) idx_users_discord_id=$(index_ok idx_users_discord_id) idx_oauth_states_expires=$(index_ok idx_oauth_states_expires)"
echo "[0020]   $STATE" | tee -a "$LOG"
# Garde : aucun discord_id en double ne peut exister avant l'index (colonne
# neuve), mais une reprise sur base partielle est vérifiée quand même.
if [ "$(col_ok users discord_id)" = "1" ]; then
  DUP=$(scalar "SELECT COUNT(*) AS n FROM (SELECT discord_id FROM users WHERE discord_id IS NOT NULL GROUP BY discord_id HAVING COUNT(*) > 1)")
  [ "$DUP" = "0" ] || { echo "[0020] ERREUR : $DUP discord_id en double — arbitrer avant l'index unique. Aucune écriture." | tee -a "$LOG"; exit 1; }
fi
if [ "$DRY_RUN" = "1" ]; then echo "[0020] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

echo "[0020] 3/4 application de $SQL_FILE (instruction par instruction)"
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
      echo "[0020]    $tbl.$col déjà présente — SAUTÉE" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
  elif ! [[ "$stmt" =~ IF\ NOT\ EXISTS ]]; then
    echo "[0020] ERREUR : instruction non idempotente inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
  echo "[0020]    → ${stmt:0:90}" | tee -a "$LOG"
  "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0020] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
  APPLIED=$((APPLIED + 1))
done
echo "[0020]    $APPLIED instruction(s) exécutée(s), $SKIPPED sautée(s)" | tee -a "$LOG"

echo "[0020] 4/4 vérifications"
for c in $USER_COLS; do
  [ "$(col_ok users "$c")" = "1" ] || { echo "[0020] ERREUR : users.$c absente" | tee -a "$LOG"; exit 1; }
done
[ "$(table_ok oauth_states)" = "1" ] || { echo "[0020] ERREUR : table oauth_states absente" | tee -a "$LOG"; exit 1; }
N=$(scalar "SELECT COUNT(*) AS n FROM pragma_table_info('oauth_states')"); EXPECT=$(echo $STATE_COLS | wc -w)
[ "$N" = "$EXPECT" ] || { echo "[0020] ERREUR : oauth_states a $N colonnes (attendu $EXPECT)" | tee -a "$LOG"; exit 1; }
for idx in idx_users_discord_id idx_oauth_states_expires; do
  [ "$(index_ok "$idx")" = "1" ] || { echo "[0020] ERREUR : index $idx absent" | tee -a "$LOG"; exit 1; }
done
query "SELECT COUNT(*) AS users, SUM(discord_id IS NOT NULL) AS discord_linked FROM users" | tee -a "$LOG"
echo "[0020] OK — colonnes Discord + oauth_states présentes (index unique partiel discord_id)." | tee -a "$LOG"
