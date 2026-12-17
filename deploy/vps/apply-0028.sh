#!/usr/bin/env bash
# apply-0028.sh — Migration 0028 (10/12/2026) : type de mod libre (« Autre »).
# ADDITIVE, sans backfill :
#   - community_mods : + kind_custom TEXT NOT NULL DEFAULT ''
# Les lignes existantes prennent '' (aucun type libre : affichage inchangé).
#
# Patron apply-0024 (backup frais du STATE_DIR AVANT toute écriture, détection
# d'état, ALTER sauté si la colonne existe déjà, DRY_RUN, d1_retry).
#
# ORDRE DE DÉPLOIEMENT : appliquer 0028 AVANT de redémarrer sur le build qui
# écrit la colonne (app/api/mods : INSERT/UPDATE kind_custom) — sinon toute
# soumission/édition de mod échoue (colonne inconnue → 500). La lecture
# (SELECT *) tolère l'absence de la colonne.
# Écritures D1 : sous verrou partagé ws-d1-ecriture.lock.
#
# Usage : cd ~/war_selecion && flock -w 600 /run/user/1000/ws-d1-ecriture.lock bash deploy/vps/apply-0028.sh
#         DRY_RUN=1 bash deploy/vps/apply-0028.sh   (backup + état seulement)
#         STATE_DIR=/tmp/copie/.wrangler/state DRY_RUN=1 bash deploy/vps/apply-0028.sh
#
# 18/12/2026 : le bloc « 1/4 backup frais » de ce patron est REMPLACÉ pour les
# futurs apply par deploy/vps/lib-backup-retention.sh — voir l'en-tête
# d'apply-0035.sh (patron à jour). Ce script reste rejouable tel quel.
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0028-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0028-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0028_mod_kind_custom.sql"
TABLES="community_mods"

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

echo "[0028] D1 locale : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0028] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0028] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0028] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
for t in $TABLES; do
  [ "$(table_ok "$t")" = "1" ] || { echo "[0028] ERREUR : table $t absente — base inattendue, arrêt" >&2; exit 1; }
done

echo "[0028] 1/4 backup frais → $BACKUP"
TAR_RC=0
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")" || TAR_RC=$?
if [ "$TAR_RC" -eq 1 ]; then
  # Service en marche : la base a changé pendant l'archivage (tar rc=1). On
  # complète par une copie SQLite COHÉRENTE (API backup en ligne) de chaque base.
  echo "[0028]    tar : fichier modifié pendant la copie — ajout de copies SQLite cohérentes"
  for db in "$STATE_DIR"/v3/d1/miniflare-D1DatabaseObject/*.sqlite; do
    [ "$(basename "$db")" = "metadata.sqlite" ] && continue
    sqlite3 "$db" ".backup '$BACKUP_DIR/pre-0028-$STAMP-$(basename "$db")'"
    echo "[0028]    copie cohérente : $BACKUP_DIR/pre-0028-$STAMP-$(basename "$db")"
  done
elif [ "$TAR_RC" -ne 0 ]; then
  echo "[0028] ERREUR : backup impossible (tar rc=$TAR_RC) — arrêt avant toute écriture" >&2; exit 1
fi
echo "[0028]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0028 $STAMP — type de mod libre kind_custom (additif)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0028] 2/4 détection d'état"
STATE=""
for t in $TABLES; do STATE="$STATE $t.kind_custom=$(col_ok "$t" kind_custom)"; done
echo "[0028]  $STATE" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0028] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

# Découpe sur les breakpoints drizzle ; une instruction par entrée NUL-séparée.
mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    // Commentaires SQL retirés (le texte passe par --command).
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")

echo "[0028] 3/4 application de $SQL_FILE"
APPLIED=0; SKIPPED=0
for stmt in "${STATEMENTS[@]}"; do
  if [[ "$stmt" =~ ^ALTER\ TABLE\ \`([a-z_]+)\`\ ADD\ \`([a-z_0-9]+)\` ]]; then
    tbl="${BASH_REMATCH[1]}"; col="${BASH_REMATCH[2]}"
    if [ "$(col_ok "$tbl" "$col")" = "1" ]; then
      echo "[0028]    $tbl.$col déjà présente — SAUTÉE" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
    echo "[0028]    → $stmt" | tee -a "$LOG"
    "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0028] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
    APPLIED=$((APPLIED + 1))
  else
    echo "[0028] ERREUR : instruction non idempotente inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
done
echo "[0028]    $APPLIED ALTER exécuté(s), $SKIPPED sauté(s)" | tee -a "$LOG"

echo "[0028] 4/4 vérifications"
[ "$(col_ok community_mods kind_custom)" = "1" ] || { echo "[0028] ERREUR : colonne community_mods.kind_custom absente" | tee -a "$LOG"; exit 1; }
query "SELECT (SELECT COUNT(*) FROM community_mods) AS mods, (SELECT COUNT(*) FROM community_mods WHERE kind_custom = '') AS sans_type_libre" | tee -a "$LOG"
echo "[0028] OK — colonne présente, lignes existantes sans type libre (journal : $LOG)." | tee -a "$LOG"
