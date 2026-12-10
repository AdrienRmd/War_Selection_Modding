#!/usr/bin/env bash
# apply-0023.sh — Migration 0023 (09/12/2026) : totaux de carrière du profil.
# ADDITIVE + backfill rétroactif idempotent :
#   - replay_player_games : + res_food, res_wood, res_iron, researches,
#     units_built, buildings_built, enemy_units_killed, buildings_destroyed,
#     eliminations_x100 (INTEGER NULL — NULL = non mesuré par le replay) ;
#   - backfill : recalcul PUR depuis les digests stockés (replay_results.data)
#     — aucune requête réseau, aucune ligne supprimée. Rejouable à volonté.
#
# Patron apply-0022 (backup frais du STATE_DIR AVANT toute écriture, détection
# d'état, idempotence, DRY_RUN). Le backfill est découpé en lots de
# replay_results (BATCH, défaut 1000 replays ≈ < 1 s de verrou par lot) pour
# ne jamais bloquer l'ingest du service plus d'une seconde.
#
# ORDRE DE DÉPLOIEMENT : appliquer 0023 AVANT de redémarrer sur le build qui
# écrit ces colonnes (ledgerStatements de lib/replay-stats.ts).
#
# Usage : cd ~/war_selecion && bash deploy/vps/apply-0023.sh
#         DRY_RUN=1 bash deploy/vps/apply-0023.sh       (backup + état seulement)
#         BACKFILL_ONLY=1 bash deploy/vps/apply-0023.sh (re-backfill, sans ALTER)
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0023-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0023-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
BACKFILL_ONLY="${BACKFILL_ONLY:-0}"
BATCH="${BATCH:-1000}"
SQL_FILE="drizzle/0023_career_totals.sql"
COLS="res_food res_wood res_iron researches units_built buildings_built enemy_units_killed buildings_destroyed eliminations_x100"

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

echo "[0023] D1 locale de production : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0023] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0023] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0023] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
[ "$(table_ok replay_player_games)" = "1" ] || { echo "[0023] ERREUR : table replay_player_games absente — base inattendue, arrêt" >&2; exit 1; }

echo "[0023] 1/4 backup frais → $BACKUP"
TAR_RC=0
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")" || TAR_RC=$?
if [ "$TAR_RC" -eq 1 ]; then
  # Service en marche : la base a changé pendant l'archivage (tar rc=1). On
  # complète par une copie SQLite COHÉRENTE (API backup en ligne) de chaque base.
  echo "[0023]    tar : fichier modifié pendant la copie — ajout de copies SQLite cohérentes"
  for db in "$STATE_DIR"/v3/d1/miniflare-D1DatabaseObject/*.sqlite; do
    [ "$(basename "$db")" = "metadata.sqlite" ] && continue
    sqlite3 "$db" ".backup '$BACKUP_DIR/pre-0023-$STAMP-$(basename "$db")'"
    echo "[0023]    copie cohérente : $BACKUP_DIR/pre-0023-$STAMP-$(basename "$db")"
  done
elif [ "$TAR_RC" -ne 0 ]; then
  echo "[0023] ERREUR : backup impossible (tar rc=$TAR_RC) — arrêt avant toute écriture" >&2; exit 1
fi
echo "[0023]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0023 $STAMP — totaux de carrière (additif + backfill)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0023] 2/4 détection d'état"
STATE=""
for c in $COLS; do STATE="$STATE $c=$(col_ok replay_player_games "$c")"; done
echo "[0023]  $STATE" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0023] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

# Découpe sur les breakpoints drizzle ; une instruction par entrée NUL-séparée.
mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    // Commentaires SQL retirés (le texte passe par --command).
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")

echo "[0023] 3/4 application de $SQL_FILE"
APPLIED=0; SKIPPED=0; BACKFILL_SQL=""
for stmt in "${STATEMENTS[@]}"; do
  if [[ "$stmt" =~ ^ALTER\ TABLE\ \`([a-z_]+)\`\ ADD\ \`([a-z_0-9]+)\` ]]; then
    tbl="${BASH_REMATCH[1]}"; col="${BASH_REMATCH[2]}"
    if [ "$BACKFILL_ONLY" = "1" ] || [ "$(col_ok "$tbl" "$col")" = "1" ]; then
      echo "[0023]    $tbl.$col déjà présente — SAUTÉE" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
    echo "[0023]    → $stmt" | tee -a "$LOG"
    "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0023] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
    APPLIED=$((APPLIED + 1))
  elif [[ "$stmt" == *"UPDATE \`replay_player_games\`"* && "$stmt" == *"WHERE json_valid(r.data)"* ]]; then
    BACKFILL_SQL="$stmt"
  else
    echo "[0023] ERREUR : instruction non idempotente inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
done
echo "[0023]    $APPLIED ALTER exécuté(s), $SKIPPED sauté(s)" | tee -a "$LOG"
for c in $COLS; do
  [ "$(col_ok replay_player_games "$c")" = "1" ] || { echo "[0023] ERREUR : colonne $c absente" | tee -a "$LOG"; exit 1; }
done

[ -n "$BACKFILL_SQL" ] || { echo "[0023] ERREUR : instruction de backfill introuvable dans $SQL_FILE" | tee -a "$LOG"; exit 1; }
MAX=$(scalar "SELECT COALESCE(MAX(rowid), 0) AS n FROM replay_results")
echo "[0023]    backfill par lots de $BATCH replays (rowid max $MAX)" | tee -a "$LOG"
for ((lo = 0; lo < MAX; lo += BATCH)); do
  hi=$((lo + BATCH))
  chunk="${BACKFILL_SQL/WHERE json_valid(r.data)/WHERE json_valid(r.data) AND r.rowid > $lo AND r.rowid <= $hi}"
  "${W[@]}" --command "$chunk" >> "$LOG" 2>&1 || { echo "[0023] ERREUR backfill lot $lo..$hi (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
  echo "[0023]      lot $lo..$hi OK" >> "$LOG"
done

echo "[0023] 4/4 vérifications (couverture par colonne)"
query "SELECT COUNT(*) AS lignes, COUNT(res_food) AS ressources, COUNT(researches) AS recherches, COUNT(units_built) AS troupes_creees, COUNT(enemy_units_killed) AS tues_ennemis, COUNT(buildings_destroyed) AS batiments_detruits, COUNT(eliminations_x100) AS eliminations FROM replay_player_games" | tee -a "$LOG"
echo "[0023] OK — colonnes présentes, backfill appliqué (journal : $LOG)." | tee -a "$LOG"
