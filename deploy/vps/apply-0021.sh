#!/usr/bin/env bash
# apply-0021.sh — Migration 0021 (09/12/2026) : Discord SEUL, purge des anciens
# comptes email/mot de passe (users.discord_id IS NULL) et de leur contenu :
#   reviews/mod_reviews des maps/mods supprimés, maps, community_mods,
#   creator_links/creator_items/creators, replay_feedback (+ orphelins),
#   sessions, oauth_states mode≠login, compteurs auth_attempts « email:* »,
#   puis users. Schéma inchangé.
# JAMAIS touchés : maps local_seed* (owner hors users), community_mods sans
# propriétaire (owner_id NULL), comptes liés à Discord.
#
# Patron EXACT apply-0020 : backup frais du STATE_DIR ciblé AVANT toute écriture,
# détection d'état, DRY_RUN, SQL appliqué instruction par instruction. Les
# DELETE sont idempotents par construction (users supprimée en dernier, chaque
# instruction recalcule le même ensemble) : une ré-exécution supprime 0 ligne.
#
# Objets R2 (best-effort, NON bloquant) : les clés file_key/cover_key des maps,
# file_key des mods, photo_key des fiches créateur et avatar_key des comptes
# visés sont relevées AVANT le SQL, puis supprimées (wrangler r2 object delete
# --local, même persist-to) APRÈS succès du SQL. Échec = warning, jamais
# bloquant ; la liste est conservée dans le journal.
#
# Garde d'arrêt (aucune écriture) : base non migrée 0020, ou contenu lié que
# 0021 ne sait pas purger proprement (replays, map_captures, reviews rédigées
# par un compte visé, creator_items pointant vers un contenu supprimé…) → arbitrer.
#
# ORDRE DE DÉPLOIEMENT : build du code « Discord seul » (plus de signin/signup),
# PUIS apply-0021. Pas de restart ws-atlas nécessaire (même fichier SQLite).
#
# Usage : cd ~/war_selecion && bash deploy/vps/apply-0021.sh
#         DRY_RUN=1 bash deploy/vps/apply-0021.sh   (backup + état + inventaire)
set -euo pipefail
cd "$(dirname "$0")/../.."

STATE_DIR="${STATE_DIR:-.wrangler/state}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$BACKUP_DIR/pre-0021-$STAMP.tar.gz"
LOG="$BACKUP_DIR/apply-0021-$STAMP.log"
DRY_RUN="${DRY_RUN:-0}"
SQL_FILE="drizzle/0021_discord_only.sql"
CONFIG="dist/server/wrangler.json"

. deploy/vps/lib-d1-retry.sh  # d1_retry : backoff 5/15/60 s sur SQLITE_BUSY
W=(d1_retry node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config "$CONFIG" --persist-to "$STATE_DIR")
R2=(node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js r2 object delete --local --config "$CONFIG" --persist-to "$STATE_DIR")

mkdir -p "$BACKUP_DIR"

query() {
  "${W[@]}" --command "$1" --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(JSON.stringify(j[0].results));})'
}
scalar() {
  query "$1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0]?.n ?? 0))'
}
col_ok() { scalar "SELECT COUNT(*) AS n FROM pragma_table_info('$1') WHERE name = '$2'"; }
table_ok() { scalar "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='$1'"; }

IDS="SELECT id FROM users WHERE discord_id IS NULL"
MAPS="SELECT id FROM maps WHERE owner_id IN ($IDS)"
MODS="SELECT id FROM community_mods WHERE owner_id IN ($IDS)"
CREATORS="SELECT id FROM creators WHERE user_id IN ($IDS)"

# Compte des lignes que 0021 supprimerait (ordre = ordre du SQL).
inventory() {
  query "SELECT
    (SELECT COUNT(*) FROM users WHERE discord_id IS NULL) AS users,
    (SELECT COUNT(*) FROM reviews WHERE map_id IN ($MAPS)) AS reviews,
    (SELECT COUNT(*) FROM maps WHERE owner_id IN ($IDS)) AS maps,
    (SELECT COUNT(*) FROM mod_reviews WHERE mod_id IN ($MODS)) AS mod_reviews,
    (SELECT COUNT(*) FROM community_mods WHERE owner_id IN ($IDS)) AS community_mods,
    (SELECT COUNT(*) FROM creator_links WHERE creator_id IN ($CREATORS)) AS creator_links,
    (SELECT COUNT(*) FROM creator_items WHERE creator_id IN ($CREATORS)) AS creator_items,
    (SELECT COUNT(*) FROM creators WHERE user_id IN ($IDS)) AS creators,
    (SELECT COUNT(*) FROM replay_feedback WHERE user_id IN ($IDS) OR user_id NOT IN (SELECT id FROM users)) AS replay_feedback,
    (SELECT COUNT(*) FROM sessions WHERE user_id IN ($IDS)) AS sessions,
    (SELECT COUNT(*) FROM oauth_states WHERE mode != 'login') AS oauth_states,
    (SELECT COUNT(*) FROM auth_attempts WHERE attempt_key LIKE 'email:%') AS auth_attempts"
}
# Lignes intouchables : doivent être identiques avant/après.
preserved() {
  query "SELECT
    (SELECT COUNT(*) FROM maps WHERE owner_id NOT IN (SELECT id FROM users)) AS maps_hors_users,
    (SELECT COUNT(*) FROM community_mods WHERE owner_id IS NULL) AS mods_sans_owner,
    (SELECT COUNT(*) FROM users WHERE discord_id IS NOT NULL) AS users_discord"
}

echo "[0021] D1 locale de production : $STATE_DIR"
[ -d "$STATE_DIR" ] || { echo "[0021] ERREUR : $STATE_DIR introuvable" >&2; exit 1; }
[ -f "$SQL_FILE" ] || { echo "[0021] ERREUR : $SQL_FILE introuvable" >&2; exit 1; }
[ -f "$CONFIG" ] || { echo "[0021] ERREUR : $CONFIG absent (build requis)" >&2; exit 1; }
[ "$(table_ok users)" = "1" ] || { echo "[0021] ERREUR : table users absente — base inattendue, arrêt" >&2; exit 1; }
[ "$(col_ok users discord_id)" = "1" ] && [ "$(table_ok oauth_states)" = "1" ] \
  || { echo "[0021] ERREUR : 0020 non appliquée (users.discord_id / oauth_states) — lancer apply-0020.sh d'abord" >&2; exit 1; }

echo "[0021] 1/5 backup frais → $BACKUP"
tar czf "$BACKUP" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")"
echo "[0021]    $(du -h "$BACKUP" | cut -f1) — base sauvegardée AVANT toute écriture"
{ echo "apply-0021 $STAMP — Discord seul (purge comptes email)"; echo "backup: $BACKUP"; } > "$LOG"

echo "[0021] 2/5 détection d'état"
echo "[0021]   à supprimer : $(inventory)" | tee -a "$LOG"
PRESERVED_BEFORE="$(preserved)"
echo "[0021]   préservé    : $PRESERVED_BEFORE" | tee -a "$LOG"
# Garde : contenu lié que 0021 ne purge pas → arrêt sans écriture.
BLOCKERS=$(scalar "SELECT
  (SELECT COUNT(*) FROM replays WHERE owner_id IN ($IDS))
  + (SELECT COUNT(*) FROM map_captures WHERE owner_id IN ($IDS))
  + (SELECT COUNT(*) FROM reviews WHERE reviewer_id IN ($IDS) AND map_id NOT IN ($MAPS))
  + (SELECT COUNT(*) FROM mod_reviews WHERE reviewer_id IN ($IDS) AND mod_id NOT IN ($MODS))
  + (SELECT COUNT(*) FROM creator_items WHERE creator_id NOT IN ($CREATORS) AND (item_id IN ($MAPS) OR item_id IN ($MODS)))
  AS n")
[ "$BLOCKERS" = "0" ] || { echo "[0021] ERREUR : $BLOCKERS ligne(s) liée(s) hors périmètre 0021 (replays, captures, revues rédigées, creator_items) — arbitrer. Aucune écriture." | tee -a "$LOG"; exit 1; }

echo "[0021] 3/5 inventaire R2 (avant SQL)"
R2_KEYS=$(query "SELECT file_key AS k FROM maps WHERE owner_id IN ($IDS) AND file_key IS NOT NULL
  UNION ALL SELECT cover_key FROM maps WHERE owner_id IN ($IDS) AND cover_key IS NOT NULL
  UNION ALL SELECT file_key FROM community_mods WHERE owner_id IN ($IDS) AND file_key IS NOT NULL
  UNION ALL SELECT photo_key FROM creators WHERE user_id IN ($IDS) AND photo_key IS NOT NULL
  UNION ALL SELECT avatar_key FROM users WHERE discord_id IS NULL AND avatar_key IS NOT NULL" \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const r of JSON.parse(s))if(r.k)console.log(r.k)})')
N_KEYS=$(printf '%s' "$R2_KEYS" | grep -c . || true)
echo "[0021]    $N_KEYS objet(s) R2 à purger" | tee -a "$LOG"
printf '%s\n' "$R2_KEYS" | sed '/^$/d; s/^/[0021]    r2: /' >> "$LOG"

if [ "$DRY_RUN" = "1" ]; then echo "[0021] DRY_RUN : arrêt avant application." | tee -a "$LOG"; exit 0; fi

echo "[0021] 4/5 application de $SQL_FILE (instruction par instruction)"
# Découpe sur les breakpoints drizzle, commentaires « -- » de tête retirés ;
# une instruction par élément NUL-séparé.
mapfile -d '' STATEMENTS < <(node -e '
  const sql = require("fs").readFileSync(process.argv[1], "utf8");
  for (const s of sql.split("--> statement-breakpoint")) {
    const t = s.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    if (t) process.stdout.write(t + "\0");
  }
' "$SQL_FILE")
APPLIED=0
for stmt in "${STATEMENTS[@]}"; do
  # 0021 ne contient QUE des DELETE (idempotents) : tout autre verbe = arrêt.
  [[ "$stmt" =~ ^DELETE\ FROM\  ]] || { echo "[0021] ERREUR : instruction inattendue : ${stmt:0:80}" | tee -a "$LOG"; exit 1; }
  echo "[0021]    → ${stmt:0:90}" | tee -a "$LOG"
  "${W[@]}" --command "$stmt" >> "$LOG" 2>&1 || { echo "[0021] ERREUR à l'application (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
  APPLIED=$((APPLIED + 1))
done
echo "[0021]    $APPLIED instruction(s) exécutée(s)" | tee -a "$LOG"

echo "[0021] 5/5 vérifications"
LEFT=$(inventory)
echo "[0021]   restant : $LEFT" | tee -a "$LOG"
echo "$LEFT" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s)[0];const bad=Object.entries(r).filter(([,v])=>v!==0);if(bad.length){console.error("[0021] ERREUR : lignes restantes "+JSON.stringify(bad));process.exit(1)}})' \
  || { echo "[0021] ERREUR : purge incomplète (journal : $LOG ; restauration : $BACKUP)" | tee -a "$LOG"; exit 1; }
PRESERVED_AFTER="$(preserved)"
[ "$PRESERVED_AFTER" = "$PRESERVED_BEFORE" ] \
  || { echo "[0021] ERREUR : contenu préservé modifié ($PRESERVED_BEFORE → $PRESERVED_AFTER) — restauration : $BACKUP" | tee -a "$LOG"; exit 1; }
query "SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM sessions) AS sessions" | tee -a "$LOG"

# Purge R2 best-effort : chaque échec est un warning, jamais bloquant.
R2_OK=0; R2_FAIL=0
BUCKET=$(node -e 'console.log(require("./'"$CONFIG"'").r2_buckets[0].bucket_name)')
while IFS= read -r key; do
  [ -n "$key" ] || continue
  if "${R2[@]}" "$BUCKET/$key" >> "$LOG" 2>&1; then R2_OK=$((R2_OK + 1));
  else R2_FAIL=$((R2_FAIL + 1)); echo "[0021]    WARNING : objet R2 non supprimé : $key" | tee -a "$LOG"; fi
done <<< "$R2_KEYS"
echo "[0021]    R2 : $R2_OK supprimé(s), $R2_FAIL échec(s) (non bloquant)" | tee -a "$LOG"
echo "[0021] OK — comptes email purgés ; seuls les comptes Discord subsistent." | tee -a "$LOG"
