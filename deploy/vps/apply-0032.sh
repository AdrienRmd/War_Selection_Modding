#!/usr/bin/env bash
# apply-0032.sh — Migration 0032 (12/12/2026) : les 7 âges du jeu dans
# « Unités par âge » (/stats, profils joueurs).
#   - replay_player_games : + units_by_age_v INTEGER NULL — version du digest
#     (≥ 6) quand units_by_age tient un top-3 PAR âge sur les 7 âges ;
#     NULL = format historique (top-3 commun bronze+fer / Moyen Âge+tardif).
#   - AUCUNE réécriture de lignes : les participations existantes restent
#     NULL (format historique) et sont reclassées unité par unité À LA
#     LECTURE (lib/units-by-age-communities.ts, règle R3 : âge absent d'un
#     top-3 historique plein = non mesuré, jamais 0). Recalcul exact = reprise
#     des digests (scripts/backfill-digest-v4.mjs, cible v < 6), soumise à
#     arbitrage (cf. points du ladder).
#
# Patron apply-0030 (backup frais du STATE_DIR AVANT toute écriture, détection
# d'état, ALTER sauté si la colonne existe déjà, DRY_RUN, d1_retry).
#
# ORDRE DE DÉPLOIEMENT : appliquer 0032 AVANT de redémarrer sur le build qui
# écrit la colonne (lib/replay-stats : INSERT/UPDATE units_by_age_v) — sinon
# toute soumission de replay échoue (colonne inconnue → 500) et la lecture
# /stats « Unités par âge » tombe en repli (colonne lue par la requête).
# Écritures D1 : sous verrou partagé ws-d1-ecriture.lock.
#
# Usage : cd ~/war_selecion && flock -w 600 /run/user/1000/ws-d1-ecriture.lock bash deploy/vps/apply-0032.sh
#         DRY_RUN=1 bash deploy/vps/apply-0032.sh   (backup + état seulement)
#         STATE_DIR=/tmp/copie/.wrangler/state DRY_RUN=1 bash deploy/vps/apply-0032.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0032-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0032-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0032_units_by_age_v.sql"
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

echo "[0032] D1 locale : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0032] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0032] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f dist/server/wrangler.json ] || { echo "[0032] ERREUR : dist/server/wrangler.json absent (build requis)" >&2; exit 1; }
for t in $TABLES; do
  [ "$(table_ok "$t")" = "1" ] || { echo "[0032] ERREUR : table $t absente — base inattendue, arrêt" >&2; exit 1; }
done

echo "[0032] 1/5 backup frais → $BACKUP"
TAR_RC=0
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")" || TAR_RC=$?
if [ "$TAR_RC" -eq 1 ]; then
  echo "[0032]    tar : fichier modifié pendant la copie — ajout de copies SQLite cohérentes"
  for db in "$STATE_DIR"/v3/d1/miniflare-D1DatabaseObject/*.sqlite; do
    [ "$(basename "$db")" = "metadata.sqlite" ] && continue
    sqlite3 "$db" ".backup '$BACKUP_DIR/pre-0032-$STAMP-$(basename "$db")'"
    echo "[0032]    copie cohérente : $BACKUP_DIR/pre-0032-$STAMP-$(basename "$db")"
  done
elif [ "$TAR_RC" -ne 0 ]; then
  echo "[0032] ERREUR : backup impossible (tar rc=$TAR_RC) — arrêt avant toute écriture" >&2; exit 1
fi
echo "[0032]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0032 $STAMP — units_by_age_v (additif, sans réécriture)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0032] 2/5 détection d'état"
STATE=""
for t in $TABLES; do STATE="$STATE $t.units_by_age_v=$(col_ok "$t" units_by_age_v)"; done
echo "[0032]  $STATE" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0032] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

# Découpe sur les breakpoints drizzle ; une instruction par entrée NUL-séparée.
mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    // Commentaires SQL retirés (le texte passe par --command).
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")

echo "[0032] 3/5 application de $SQL_FILE"
APPLIED=0; SKIPPED=0
for stmt in "${STATEMENTS[@]}"; do
  if [[ "$stmt" =~ ^ALTER\ TABLE\ \`([a-z_]+)\`\ ADD\ \`([a-z_0-9]+)\` ]]; then
    tbl="${BASH_REMATCH[1]}"; col="${BASH_REMATCH[2]}"
    if [ "$(col_ok "$tbl" "$col")" = "1" ]; then
      echo "[0032]    $tbl.$col déjà présente — SAUTÉE" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
    echo "[0032]    → $stmt" | tee -a "$LOG"
    "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0032] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
    APPLIED=$((APPLIED + 1))
  else
    echo "[0032] ERREUR : instruction non idempotente inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
done
echo "[0032]    $APPLIED ALTER exécuté(s), $SKIPPED sauté(s)" | tee -a "$LOG"

echo "[0032] 4/5 rattrapage : aucun (lignes existantes = format historique, NULL ; reclassement à la lecture)" | tee -a "$LOG"

echo "[0032] 5/5 vérifications"
[ "$(col_ok replay_player_games units_by_age_v)" = "1" ] || { echo "[0032] ERREUR : colonne replay_player_games.units_by_age_v absente" | tee -a "$LOG"; exit 1; }
query "SELECT (SELECT COUNT(*) FROM replay_player_games) AS participations, (SELECT COUNT(*) FROM replay_player_games WHERE units_by_age_v IS NOT NULL) AS format_7_ages" | tee -a "$LOG"
echo "[0032] OK — colonne présente (journal : $LOG)." | tee -a "$LOG"
