#!/usr/bin/env bash
# apply-0036.sh — Migration 0036 (17/12/2026, m25-population) : population
# d'une carte (« 185% »), saisie à l'étape 04 « Partage et fichiers ».
# ADDITIVE, sans backfill :
#   - maps : + population TEXT NULL (pas de défaut — lignes existantes NULL)
# Aucun UPDATE, aucun DROP, zéro perte : les lignes existantes gardent toutes
# leurs valeurs et n'affichent simplement aucune population.
#
# Patron apply-0018/0024 (backup frais du STATE_DIR AVANT toute écriture,
# d1_retry, détection d'état, idempotence, DRY_RUN). Toute instruction autre
# qu'un ALTER TABLE … ADD ⇒ arrêt.
#
# ORDRE DE DÉPLOIEMENT : appliquer 0036 AVANT de redémarrer sur le build qui
# écrit la colonne (INSERT /api/atlas/submissions, UPDATE /api/editor/[id]) —
# sinon soumissions et éditions échouent (colonne inconnue → 503). Les
# lectures (SELECT *) tolèrent l'absence de la colonne (population absente).
# Écritures D1 : sous verrou partagé ws-d1-ecriture.lock.
#
# Usage : cd ~/war_selecion && flock -w 600 /run/user/1000/ws-d1-ecriture.lock bash deploy/vps/apply-0036.sh
#         DRY_RUN=1 bash deploy/vps/apply-0036.sh   (backup + état seulement)
#         STATE_DIR=/tmp/copie/.wrangler/state DRY_RUN=1 bash deploy/vps/apply-0036.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0036-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0036-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0036_map_population.sql"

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

echo "[0036] D1 locale : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0036] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0036] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0036] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
[ "$(table_ok maps)" = "1" ] || { echo "[0036] ERREUR : table maps absente — base inattendue, arrêt" >&2; exit 1; }

echo "[0036] 1/4 backup frais → $BACKUP"
TAR_RC=0
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")" || TAR_RC=$?
if [ "$TAR_RC" -eq 1 ]; then
  # Service en marche : la base a changé pendant l'archivage (tar rc=1). On
  # complète par une copie SQLite COHÉRENTE (API backup en ligne) de chaque base.
  echo "[0036]    tar : fichier modifié pendant la copie — ajout de copies SQLite cohérentes"
  for db in "$STATE_DIR"/v3/d1/miniflare-D1DatabaseObject/*.sqlite; do
    [ "$(basename "$db")" = "metadata.sqlite" ] && continue
    sqlite3 "$db" ".backup '$BACKUP_DIR/pre-0036-$STAMP-$(basename "$db")'"
    echo "[0036]    copie cohérente : $BACKUP_DIR/pre-0036-$STAMP-$(basename "$db")"
  done
elif [ "$TAR_RC" -ne 0 ]; then
  echo "[0036] ERREUR : backup impossible (tar rc=$TAR_RC) — arrêt avant toute écriture" >&2; exit 1
fi
echo "[0036]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0036 $STAMP — maps.population (additif)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0036] 2/4 détection d'état"
BEFORE=$(scalar "SELECT COUNT(*) AS n FROM maps")
echo "[0036]    maps.population=$(col_ok maps population) ; cartes=$BEFORE" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0036] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

# Découpe sur les breakpoints drizzle ; une instruction par entrée NUL-séparée.
mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    // Commentaires SQL retirés (le texte passe par --command).
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")

echo "[0036] 3/4 application de $SQL_FILE"
APPLIED=0; SKIPPED=0
for stmt in "${STATEMENTS[@]}"; do
  if [[ "$stmt" =~ ^ALTER\ TABLE\ \`([a-z_]+)\`\ ADD\ \`([a-z_0-9]+)\` ]]; then
    tbl="${BASH_REMATCH[1]}"; col="${BASH_REMATCH[2]}"
    if [ "$(col_ok "$tbl" "$col")" = "1" ]; then
      echo "[0036]    $tbl.$col déjà présente — SAUTÉE (idempotence)" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
    echo "[0036]    → $stmt" | tee -a "$LOG"
    "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0036] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
    APPLIED=$((APPLIED + 1))
  else
    echo "[0036] ERREUR : instruction non idempotente inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
done
echo "[0036]    $APPLIED ALTER exécuté(s), $SKIPPED sauté(s)" | tee -a "$LOG"

echo "[0036] 4/4 vérifications"
[ "$(col_ok maps population)" = "1" ] || { echo "[0036] ERREUR : colonne maps.population absente" | tee -a "$LOG"; exit 1; }
AFTER=$(scalar "SELECT COUNT(*) AS n FROM maps")
[ "$AFTER" = "$BEFORE" ] || { echo "[0036] ERREUR : nombre de cartes changé ($BEFORE → $AFTER)" | tee -a "$LOG"; exit 1; }
query "SELECT COUNT(*) AS cartes, SUM(CASE WHEN population IS NULL THEN 1 ELSE 0 END) AS sans_population FROM maps" | tee -a "$LOG"
echo "[0036] OK — colonne présente, $AFTER carte(s) intactes (journal : $LOG)." | tee -a "$LOG"
