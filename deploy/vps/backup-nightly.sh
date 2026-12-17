#!/usr/bin/env bash
# ============================================================
# backup-nightly.sh — sauvegarde nocturne D1 + R2 de WS ATLAS
# (mission pp-durcissement, 17/12/2026). Patrons apply-00XX/ws-backup.
#
#   Sortie (~/backups, date Europe/Paris) :
#     ws-atlas-nightly-AAAA-MM-JJ.tar.gz          — tar du STATE_DIR
#                                                    (.wrangler/state : D1 + R2 + caches)
#     ws-atlas-nightly-AAAA-MM-JJ-d1-<hash>.gz    — copie SQLite COHÉRENTE (API
#     ws-atlas-nightly-AAAA-MM-JJ-r2-<hash>.gz      .backup, WAL intégré, integrity_check)
#                                                    de la base D1 et des métadonnées R2
#     ws-atlas-nightly-AAAA-MM-JJ.sha256           — empreintes de la famille + vérif
#
#   Pourquoi les copies cohérentes : le service ws-atlas tourne 24/7 et
#   écrit la D1 (steam-collect toutes les 10 min) ; le tar peut capturer un
#   état déchiré (tar rc=1 toléré et journalisé, patron apply-00XX). La
#   copie via l'API backup SQLite est le chemin de restauration garanti.
#
#   Gardes :
#     - flock -n (anti-chevauchement) ; LECTURE SEULE sur le STATE_DIR :
#       pas de ws-d1-ecriture.lock (le site écrit sans ce verrou ; la
#       cohérence vient de l'API backup SQLite, pas d'un gel d'écriture) ;
#     - idempotent : archive du jour présente ET sha256 valide → skip OK ;
#       présente mais invalide → ERREUR (jamais d'écrasement silencieux) ;
#     - fail-closed : tout échec (tar rc>=2, copie incohérente, sha256,
#       tar -tzf) supprime les fichiers du run et sort en erreur — la
#       rétention ne s'applique qu'après un succès complet ;
#     - garde disque : used% > DISK_MAX_PCT → skip journalisé (exit 1) ;
#     - rétention : KEEP_DATES dates les plus récentes de la famille
#       ws-atlas-nightly-* (après succès uniquement).
#
#   Journal JSONL : ~/ws-atlas-logs/backup-nightly.log (aucun secret).
#   Timer user : ws-atlas-backup.timer — 03:10 Europe/Paris, Persistent=true
#   (pas de crontab : watcher security_watch sur crontab:ubuntu).
#
#   Usage : backup-nightly.sh [--dry-run]   (ou DRY_RUN=1)
# ============================================================
set -uo pipefail
umask 077
export TZ=Europe/Paris LC_ALL=C

REPO="/home/ubuntu/war_selecion"
STATE_DIR="$REPO/.wrangler/state"
BACKUP_DIR="$HOME/backups"
LOG_DIR="$HOME/ws-atlas-logs"
LOCK="$LOG_DIR/.ws-atlas-backup.lock"
LOG="$LOG_DIR/backup-nightly.log"
KEEP_DATES=7
DISK_MAX_PCT=95

D1_DIR="$STATE_DIR/v3/d1/miniflare-D1DatabaseObject"
R2_DIR="$STATE_DIR/v3/r2/miniflare-R2BucketObject"

DRY_RUN="${DRY_RUN:-0}"
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

T0=$(date +%s)
FAM="ws-atlas-nightly-$(date +%F)"
ARCHIVE="$BACKUP_DIR/$FAM.tar.gz"
SHA="$BACKUP_DIR/$FAM.sha256"

mkdir -p "$BACKUP_DIR" "$LOG_DIR"

disk_pct() { df -P "$BACKUP_DIR" | awk 'NR==2{gsub("%","",$5); print $5}'; }

# log STATUS clé=valeur … — une ligne JSONL dans le journal (et stderr).
log() {
  local status=$1; shift
  local -a args=(--arg ts "$(date -Iseconds)" --arg status "$status" --arg fam "$FAM"
                 --argjson dry_run "$DRY_RUN" --argjson disk_pct "$(disk_pct)"
                 --argjson duration_s "$(( $(date +%s) - T0 ))")
  local filt='{ts:$ts,status:$status,fam:$fam,dry_run:($dry_run==1),disk_pct:$disk_pct,duration_s:$duration_s}'
  local kv k v
  for kv in "$@"; do
    k=${kv%%=*}; v=${kv#*=}
    if [[ $v =~ ^-?[0-9]+$ ]]; then args+=(--argjson "$k" "$v"); else args+=(--arg "$k" "$v"); fi
    filt="$filt + {$k:\$$k}"
  done
  jq -cn "$filt" "${args[@]}" | tee -a "$LOG" >&2
}

fail() { log ERROR "$@"; exit 1; }
# Échec après création de fichiers : purge du run PUIS fail-closed.
fail_clean() {
  rm -f "$BACKUP_DIR/$FAM"*
  log ERROR "$@" note="fichiers du run supprimés (fail-closed)"
  exit 1
}

# 0) verrou anti-chevauchement — une seule instance.
exec 9>"$LOCK"
if ! flock -n 9; then
  log SKIP raison="autre instance en cours (flock -n refusé)"
  exit 0
fi

# 1) préconditions.
[ -d "$STATE_DIR" ] || fail raison="STATE_DIR introuvable" state_dir="$STATE_DIR"
[ -d "$D1_DIR" ] || fail raison="répertoire D1 introuvable" d1_dir="$D1_DIR"
[ -d "$R2_DIR" ] || fail raison="répertoire R2 introuvable" r2_dir="$R2_DIR"
PCT=$(disk_pct)
[ "$PCT" -le "$DISK_MAX_PCT" ] || fail raison="disque trop plein — skip fail-closed" disk_pct="$PCT" max="$DISK_MAX_PCT"

# 2) idempotence : archive du jour déjà présente ?
if [ -f "$ARCHIVE" ]; then
  if [ -f "$SHA" ] && (cd "$BACKUP_DIR" && sha256sum -c "$FAM.sha256" >/dev/null 2>&1); then
    log OK raison="archive du jour déjà présente et vérifiée — idempotent"
    exit 0
  fi
  fail raison="archive du jour présente mais invalide (sha256 absent/échoué) — pas d'écrasement silencieux"
fi

if [ "$DRY_RUN" = "1" ]; then
  log DRY_RUN archive="$ARCHIVE" note="plan : tar STATE_DIR + copies cohérentes D1/R2 + sha256 + rétention 7 — RIEN n'est écrit"
  exit 0
fi

log START disk_pct="$PCT"

# 3) tar du STATE_DIR (patron apply-00XX : rc=1 = fichiers modifiés pendant
#    la lecture, service actif — toléré et journalisé ; rc>=2 → fail-closed).
TAR_RC=0
tar czf "$ARCHIVE" -C "$(dirname "$STATE_DIR")" "$(basename "$STATE_DIR")" || TAR_RC=$?
case "$TAR_RC" in
  0) log INFO etape="tar" rc=0 note="STATE_DIR lu sans modification pendant l'archivage" ;;
  1) log WARN etape="tar" rc=1 note="base modifiée pendant la lecture (service actif) — copie cohérente requise" ;;
  *) fail_clean etape="tar" rc="$TAR_RC" raison="tar a échoué" ;;
esac

# 4) copies SQLite cohérentes (API .backup : intègre le WAL) + integrity_check,
#    gzipées. SYSTÉMATIQUES : c'est le chemin de restauration garanti de la D1.
backup_one() { # $1=source $2=destination .gz
  local src=$1 dst=$2 tmp="${2%.gz}"
  sqlite3 -cmd ".timeout 30000" "$src" ".backup '$tmp'" || { rm -f "$tmp"; return 1; }
  local check
  check=$(sqlite3 "$tmp" "PRAGMA integrity_check" 2>&1)
  if [ "$check" != "ok" ]; then rm -f "$tmp"; return 1; fi
  gzip -f "$tmp" || { rm -f "$tmp" "$dst"; return 1; }
  return 0
}

declare -a COHERENT=()
for kind in d1 r2; do
  dir="$D1_DIR"; [ "$kind" = "r2" ] && dir="$R2_DIR"
  for db in "$dir"/*.sqlite; do
    [ -f "$db" ] || continue
    [ "$(basename "$db")" = "metadata.sqlite" ] && continue # captées par le tar (internes miniflare)
    dst="$BACKUP_DIR/$FAM-$kind-$(basename "$db").gz"
    if backup_one "$db" "$dst"; then
      COHERENT+=("$dst")
      log INFO etape="coherent" cible="$(basename "$dst")" bytes="$(stat -c%s "$dst")"
    else
      fail_clean etape="coherent" cible="$(basename "$dst")" raison="copie SQLite cohérente invalide (backup/integrity_check)"
    fi
  done
done
[ "${#COHERENT[@]}" -ge 1 ] || fail_clean etape="coherent" raison="aucune base D1/R2 trouvée à sauvegarder"

# 5) sha256 de la famille + vérifications (fail-closed).
( cd "$BACKUP_DIR" && sha256sum "$FAM.tar.gz" $(printf '%s\n' "${COHERENT[@]}" | xargs -r -n1 basename) > "$FAM.sha256" ) \
  || fail_clean etape="sha256" raison="calcul des empreintes impossible"
( cd "$BACKUP_DIR" && sha256sum -c "$FAM.sha256" >/dev/null ) \
  || fail_clean etape="sha256" raison="vérification sha256sum -c échouée"
tar -tzf "$ARCHIVE" >/dev/null 2>&1 \
  || fail_clean etape="tar-listing" raison="archive illisible (tar -tzf)"

# 6) rétention : KEEP_DATES dates les plus récentes de la famille
#    (après succès uniquement — jamais sous la sauvegarde du jour).
DATES=$(find "$BACKUP_DIR" -maxdepth 1 -name 'ws-atlas-nightly-*' -printf '%f\n' \
  | sed -E 's/^ws-atlas-nightly-([0-9]{4}-[0-9]{2}-[0-9]{2}).*/\1/' | sort -u)
KEEP=$(printf '%s\n' "$DATES" | tail -n "$KEEP_DATES")
DELETED=0
while IFS= read -r d; do
  [ -n "$d" ] || continue
  if printf '%s\n' "$KEEP" | grep -qx "$d"; then continue; fi
  for f in "$BACKUP_DIR/ws-atlas-nightly-$d"*; do
    [ -f "$f" ] && rm -f -- "$f" && DELETED=$((DELETED + 1))
  done
done <<< "$DATES"

ARCHIVE_BYTES=$(stat -c%s "$ARCHIVE")
FAMILY_BYTES=$(du -cb "$BACKUP_DIR/$FAM"* 2>/dev/null | tail -1 | cut -f1)
log OK archive="$FAM.tar.gz" archive_bytes="$ARCHIVE_BYTES" coherent_count="${#COHERENT[@]}" \
      sha256="$FAM.sha256" retention="kept=$KEEP_DATES deleted_files=$DELETED" \
      family_bytes="$FAMILY_BYTES" disk_pct="$(disk_pct)"
exit 0
