#!/usr/bin/env bash
# apply-0038.sh — Migration 0038 (19/12/2026, mission dernière-connexion-admin) :
# « Dernière connexion » de la table admin /admin/joueurs.
# STRICTEMENT ADDITIVE :
#   - users : + last_login_at INTEGER NULL, + last_seen_at INTEGER NULL
#   - backfill : last_login_at / last_seen_at = MAX(sessions.created_at) par
#     compte, UNIQUEMENT là où la valeur est NULL et où une session existe.
# Aucun DROP / DELETE / INSERT : aucune ligne créée ni supprimée (vérifié en
# 4/4 : nombre de comptes identique avant/après ; aucune valeur non NULL
# écrasée — les UPDATE filtrent « IS NULL »).
#
# Patron lib-backup-retention (en-tête d'apply-0035/0037.sh) : backup frais
# compressé AVANT toute écriture, d1_retry, détection d'état, idempotence
# (colonne présente → ALTER sauté ; backfill exécuté seulement s'il reste des
# lignes à remplir), DRY_RUN. Toute instruction autre que ces ALTER ADD et
# UPDATE de backfill ⇒ arrêt ; tout DROP ⇒ refus explicite.
#
# ORDRE DE DÉPLOIEMENT : appliquer 0038 AVANT le redémarrage sur le build qui
# lit/écrit les colonnes (recommandé). Le code tolère l'absence des colonnes
# (lecture de session et liste admin replient sans elles, écritures
# best-effort ignorées) : un build en avance ne casse ni connexion ni page.
# Écritures D1 : sous verrou partagé ws-d1-ecriture.lock.
#
# Usage : cd ~/war_selecion && flock -w 600 /run/user/1000/ws-d1-ecriture.lock bash deploy/vps/apply-0038.sh
#         DRY_RUN=1 bash deploy/vps/apply-0038.sh   (backup + état seulement)
#         STATE_DIR=/tmp/copie/.wrangler/state DRY_RUN=1 bash deploy/vps/apply-0038.sh
# Variable : WRANGLER_CONFIG (défaut dist/server/wrangler.json).
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
STAMP="$(date +%Y%m%d-%H%M%S)"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0038_user_last_login.sql"
WRANGLER_CONFIG="${WRANGLER_CONFIG:-dist/server/wrangler.json}"
export RET_MISSION="${RET_MISSION:-derniere-connexion-admin}"

. deploy/vps/lib-d1-retry.sh  # d1_retry : backoff 5/15/60 s sur SQLITE_BUSY
. deploy/vps/lib-backup-retention.sh
W=(d1_retry node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config "$WRANGLER_CONFIG" --persist-to "$STATE_DIR")

query() {
  "${W[@]}" --command "$1" --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(JSON.stringify(j[0].results));})'
}
scalar() {
  query "$1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0]?.n ?? 0))'
}
col_ok() { scalar "SELECT COUNT(*) AS n FROM pragma_table_info('$1') WHERE name = '$2'"; }
table_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='$1'"; }
# Lignes encore à remplir pour une colonne (0 si la colonne n'existe pas encore).
pending() {
  [ "$(col_ok users "$1")" = "1" ] || { echo "-"; return; }
  scalar "SELECT COUNT(*) AS n FROM users WHERE $1 IS NULL AND EXISTS (SELECT 1 FROM sessions WHERE sessions.user_id = users.id)"
}

echo "[0038] D1 locale : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0038] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0038] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f "$WRANGLER_CONFIG" ] || { echo "[0038] ERREUR : $WRANGLER_CONFIG absent (build requis)" >&2; exit 1; }
for t in users sessions; do
  [ "$(table_ok "$t")" = "1" ] || { echo "[0038] ERREUR : table $t absente — base inattendue, arrêt" >&2; exit 1; }
done
# Garde fichier : aucune instruction destructive, quelle que soit sa place.
if grep -v '^[[:space:]]*--' "$SQL_FILE" | grep -qiE '\b(DROP|DELETE|INSERT|REPLACE|RENAME)\b'; then
  echo "[0038] ERREUR : $SQL_FILE contient une instruction destructive (DROP/DELETE/…) — REFUS" >&2; exit 1
fi

ret_init "0038" "$STATE_DIR" "$STAMP"
# DRY_RUN : la sauvegarde ne sert qu'à prouver qu'elle se fait (tar + copies
# lisibles) ; ce n'est pas un point de retour. Archive et copies .sqlite(.gz)
# vont dans un répertoire jetable supprimé en sortie, sinon chaque essai laisse
# ≈180 Mo (+ copies compressées) dans ~/backups (patron 0031, RECETTES §37).
# KEEP_DRY_BACKUP=1 pour la garder. Le journal apply-0038-*.log et le manifeste
# .retention restent dans ~/backups.
if [ "$DRY_RUN" = "1" ] && [ "${KEEP_DRY_BACKUP:-0}" != "1" ]; then
  RET_DRY_DIR="$(mktemp -d "$RET_BACKUP_DIR/.dry-0038-XXXXXX")"
  RET_PREFIX="$RET_DRY_DIR/pre-$RET_ID-$RET_STAMP"
  trap 'rc=$?; rm -rf -- "$RET_DRY_DIR"; ret__on_exit $rc' EXIT
fi
LOG="$RET_BACKUP_DIR/apply-0038-$STAMP.log"

echo "[0038] 1/4 backup frais (lib-backup-retention)"
ret_backup users || exit $?
{ echo "apply-0038 $STAMP — users.last_login_at/last_seen_at + backfill (additif)"; echo "backup: $BACKUP$([ "$DRY_RUN" = 1 ] && [ "${KEEP_DRY_BACKUP:-0}" != 1 ] && echo " (dry-run, supprimé en sortie)")"; } > "$LOG"

echo "[0038] 2/4 détection d'état"
BEFORE=$(scalar "SELECT COUNT(*) AS n FROM users")
echo "[0038]    users.last_login_at=$(col_ok users last_login_at) ; users.last_seen_at=$(col_ok users last_seen_at) ; comptes=$BEFORE" | tee -a "$LOG"
echo "[0038]    à remplir : last_login_at=$(pending last_login_at) ; last_seen_at=$(pending last_seen_at)" | tee -a "$LOG"
if [ "$DRY_RUN" = "1" ]; then echo "[0038] DRY_RUN : arrêt avant application." | tee -a "$LOG"; ret_mark DRY_RUN; exit 0; fi

# Découpe sur les breakpoints drizzle ; une instruction par entrée NUL-séparée.
mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    // Commentaires SQL retirés (le texte passe par --command).
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")

echo "[0038] 3/4 application de $SQL_FILE"
APPLIED=0; SKIPPED=0
for stmt in "${STATEMENTS[@]}"; do
  if [[ "$stmt" =~ ^ALTER\ TABLE\ \`users\`\ ADD\ \`(last_login_at|last_seen_at)\`\ integer\;?$ ]]; then
    col="${BASH_REMATCH[1]}"
    if [ "$(col_ok users "$col")" = "1" ]; then
      echo "[0038]    users.$col déjà présente — SAUTÉE (idempotence)" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
  elif [[ "$stmt" =~ ^UPDATE\ \`users\`\ SET\ \`(last_login_at|last_seen_at)\`\ =\ \(SELECT\ MAX\(\`created_at\`\)\ FROM\ \`sessions\`\ .*\ WHERE\ \`(last_login_at|last_seen_at)\`\ IS\ NULL\ AND\ EXISTS\ .*\;?$ ]] \
       && [ "${BASH_REMATCH[1]}" = "${BASH_REMATCH[2]}" ]; then
    col="${BASH_REMATCH[1]}"
    n=$(pending "$col")
    if [ "$n" = "0" ]; then
      echo "[0038]    backfill users.$col : rien à remplir — SAUTÉ (idempotence)" | tee -a "$LOG"; SKIPPED=$((SKIPPED + 1)); continue
    fi
    echo "[0038]    backfill users.$col : $n compte(s) à remplir" | tee -a "$LOG"
  else
    echo "[0038] ERREUR : instruction non idempotente inattendue (seuls ALTER ADD et UPDATE de backfill sont admis) : ${stmt:0:80}" | tee -a "$LOG"; exit 1
  fi
  echo "[0038]    → ${stmt:0:120}" | tee -a "$LOG"
  "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0038] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
  APPLIED=$((APPLIED + 1))
done
echo "[0038]    $APPLIED instruction(s) exécutée(s), $SKIPPED sautée(s)" | tee -a "$LOG"

echo "[0038] 4/4 vérifications"
for col in last_login_at last_seen_at; do
  [ "$(col_ok users "$col")" = "1" ] || { echo "[0038] ERREUR : colonne users.$col absente" | tee -a "$LOG"; exit 1; }
  [ "$(pending "$col")" = "0" ] || { echo "[0038] ERREUR : backfill users.$col incomplet" | tee -a "$LOG"; exit 1; }
done
AFTER=$(scalar "SELECT COUNT(*) AS n FROM users")
[ "$AFTER" = "$BEFORE" ] || { echo "[0038] ERREUR : nombre de comptes changé ($BEFORE → $AFTER)" | tee -a "$LOG"; exit 1; }
query "SELECT COUNT(*) AS comptes, SUM(CASE WHEN last_login_at IS NOT NULL THEN 1 ELSE 0 END) AS avec_login, SUM(CASE WHEN last_seen_at IS NOT NULL THEN 1 ELSE 0 END) AS avec_activite FROM users" | tee -a "$LOG"
echo "[0038] OK — colonnes présentes, backfill complet, $AFTER compte(s) intacts (journal : $LOG)." | tee -a "$LOG"
ret_mark APPLIED
