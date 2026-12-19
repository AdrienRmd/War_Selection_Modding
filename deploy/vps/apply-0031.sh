#!/usr/bin/env bash
# apply-0031.sh — Migration 0031 (12/12/2026) : rôles des comptes.
# ADDITIF :
#   - users : + role TEXT NOT NULL DEFAULT 'member' (lignes existantes ⇒
#     'member' par le DEFAULT ; AUCUN UPDATE : le rang fondateur vient de
#     ADMIN_EMAILS, cf. lib/roles.ts) ;
#   - CREATE TABLE user_role_events (+ idx_user_role_events_user).
#
# Patron apply-0030 (backup frais du STATE_DIR AVANT toute écriture, détection
# d'état, ALTER sauté si la colonne existe déjà, DRY_RUN, d1_retry) + patron
# apply-0029 (CREATE … IF NOT EXISTS). Toute autre instruction ⇒ arrêt.
#
# ORDRE : le code déployé tolère l'absence de la colonne (session ⇒ member,
# ADMIN_EMAILS prime ; /admin/joueurs affiche « migration requise »,
# PATCH rôle ⇒ 503) — appliquer 0031 avant OU après le restart.
# Écritures D1 : sous verrou partagé ws-d1-ecriture.lock.
#
# Usage : cd ~/war_selecion && flock -w 600 /run/user/1000/ws-d1-ecriture.lock bash deploy/vps/apply-0031.sh
#         DRY_RUN=1 bash deploy/vps/apply-0031.sh   (backup + état seulement)
#         STATE_DIR=/tmp/copie/.wrangler/state DRY_RUN=1 bash deploy/vps/apply-0031.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0031-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0031-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0031_user_roles.sql"

. deploy/vps/lib-d1-retry.sh  # d1_retry : backoff 5/15/60 s sur SQLITE_BUSY
W=(d1_retry node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to "$STATE_DIR")

mkdir -p "$BACKUP_DIR"
# DRY_RUN : la sauvegarde ne sert qu'à prouver qu'elle se fait (tar lisible) ; ce n'est pas un point
# de retour. Elle va dans un répertoire jetable supprimé en sortie, sinon chaque essai laisse
# ≈ 146 Mo (+ 700 Mo de .sqlite si tar rc=1) dans ~/backups (12/12 : pre-0031 ×3). RECETTES §37.
# KEEP_DRY_BACKUP=1 pour la garder. Le journal apply-0031-<stamp>.log reste dans ~/backups.
if [ "$DRY_RUN" = "1" ] && [ "${KEEP_DRY_BACKUP:-0}" != "1" ]; then
  BACKUP_DIR="$(mktemp -d "$BACKUP_DIR/.dry-0031-XXXXXX")"
  trap 'rm -rf -- "$BACKUP_DIR"' EXIT
  BACKUP="$BACKUP_DIR/pre-0031-$STAMP.tar.gz"
fi

query() {
  "${W[@]}" --command "$1" --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(JSON.stringify(j[0].results));})'
}
scalar() {
  query "$1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0]?.n ?? 0))'
}
col_ok() { scalar "SELECT COUNT(*) AS n FROM pragma_table_info('$1') WHERE name = '$2'"; }
table_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='$1'"; }
index_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='index' AND name='$1'"; }

echo "[0031] D1 locale : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0031] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0031] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0031] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
[ "$(table_ok users)" = "1" ] || { echo "[0031] ERREUR : table users absente — base inattendue, arrêt" >&2; exit 1; }

echo "[0031] 1/4 backup frais → $BACKUP"
TAR_RC=0
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")" || TAR_RC=$?
if [ "$TAR_RC" -eq 1 ]; then
  echo "[0031]    tar : fichier modifié pendant la copie — ajout de copies SQLite cohérentes"
  for db in "$STATE_DIR"/v3/d1/miniflare-D1DatabaseObject/*.sqlite; do
    [ "$(basename "$db")" = "metadata.sqlite" ] && continue
    sqlite3 "$db" ".backup '$BACKUP_DIR/pre-0031-$STAMP-$(basename "$db")'"
    echo "[0031]    copie cohérente : $BACKUP_DIR/pre-0031-$STAMP-$(basename "$db")"
  done
elif [ "$TAR_RC" -ne 0 ]; then
  echo "[0031] ERREUR : backup impossible (tar rc=$TAR_RC) — arrêt avant toute écriture" >&2; exit 1
fi
echo "[0031]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0031 $STAMP — rôles des comptes (additif)"; echo "backup: $BACKUP$([ "$DRY_RUN" = 1 ] && [ "${KEEP_DRY_BACKUP:-0}" != 1 ] && echo " (dry-run, supprimé en sortie)")"; } > "$LOG"

echo "[0031] 2/4 détection d'état"
STATE="users.role=$(col_ok users role) user_role_events=$(table_ok user_role_events) idx_user_role_events_user=$(index_ok idx_user_role_events_user)"
echo "[0031]    $STATE" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0031] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")

echo "[0031] 3/4 application de $SQL_FILE"
APPLIED=0; SKIPPED=0
for stmt in "${STATEMENTS[@]}"; do
  if [[ "$stmt" =~ ^ALTER\ TABLE\ \`([a-z_]+)\`\ ADD\ \`([a-z_0-9]+)\` ]]; then
    tbl="${BASH_REMATCH[1]}"; col="${BASH_REMATCH[2]}"
    if [ "$(col_ok "$tbl" "$col")" = "1" ]; then
      echo "[0031]    $tbl.$col déjà présente — SAUTÉE" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
    echo "[0031]    → $stmt" | tee -a "$LOG"
  elif [[ "$stmt" == "CREATE TABLE IF NOT EXISTS"* || "$stmt" == "CREATE INDEX IF NOT EXISTS"* ]]; then
    echo "[0031]    → ${stmt%%(*}" | tee -a "$LOG"
  else
    echo "[0031] ERREUR : instruction non idempotente inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
  "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0031] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
  APPLIED=$((APPLIED + 1))
done
echo "[0031]    $APPLIED instruction(s) exécutée(s), $SKIPPED sautée(s)" | tee -a "$LOG"

echo "[0031] 4/4 vérifications"
[ "$(col_ok users role)" = "1" ] || { echo "[0031] ERREUR : colonne users.role absente" | tee -a "$LOG"; exit 1; }
[ "$(table_ok user_role_events)" = "1" ] || { echo "[0031] ERREUR : table user_role_events absente" | tee -a "$LOG"; exit 1; }
[ "$(index_ok idx_user_role_events_user)" = "1" ] || { echo "[0031] ERREUR : index idx_user_role_events_user absent" | tee -a "$LOG"; exit 1; }
query "SELECT role, COUNT(*) AS n FROM users GROUP BY role" | tee -a "$LOG"
echo "[0031] OK — users.role présente, user_role_events présente (journal : $LOG)." | tee -a "$LOG"
