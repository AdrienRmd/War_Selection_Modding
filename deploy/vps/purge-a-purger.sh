#!/usr/bin/env bash
# ============================================================================
# purge-a-purger.sh — purge de ~/backups/a-purger-*/ (mission
# retention-pre-backups, 18/12/2026). SEUL endroit (avec le mode urgence)
# où les pre-backups écartés par lib-backup-retention.sh sont supprimés.
#
# Mode normal (timer user ws-atlas-purge-a-purger.timer, PAS de cron — L4) :
#   un élément de a-purger-*/ est supprimé si
#     (1) il y est arrivé depuis > 48 h (ctime : mv met à jour le ctime), ET
#     (2) un nightly ws-atlas-nightly-* VÉRIFIÉ (sha256sum -c + gzip -t +
#         restauration temporaire + PRAGMA integrity_check) s'est terminé
#         APRÈS la dernière modification de l'élément (couverture).
#   Nightly non vérifiable → rien supprimé, exit 1 (unité en échec, visible).
#
# Mode urgence (--emergency ; script manuel ws-backup-emergency-purge) :
#   anti-blocage circulaire (RECETTES §41) — uniquement si df > 92 % :
#   purge sans délai de 48 h, SEULEMENT si le dernier nightly vérifié a
#   moins de 36 h ; sinon REFUS + alerte (sms-gateway, validée par
#   l'orchestrateur). Toujours limité aux éléments couverts par ce nightly.
#
# Usage : purge-a-purger.sh [--emergency] [--dry-run]
# Journal JSONL : ~/ws-atlas-logs/purge-a-purger.log
# Tests : BACKUP_DIR, RET_PURGE_LOG, RET_DF_PCT_OVERRIDE, RET_NOW_OVERRIDE,
#         RET_ALERT_CMD, RET_MIN_AGE_H (48), RET_EMERG_PCT (92), RET_EMERG_MAX_H (36).
# ============================================================================
set -uo pipefail
umask 077
export TZ=Europe/Paris LC_ALL=C
HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
# shellcheck source=deploy/vps/lib-backup-retention.sh
. "$HERE/lib-backup-retention.sh"

MODE=normal; DRY_RUN="${DRY_RUN:-0}"
for a in "$@"; do
  case "$a" in
    --emergency) MODE=emergency ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help) sed -n '2,26p' "$0"; exit 0 ;;
    *) echo "argument inconnu : $a" >&2; exit 2 ;;
  esac
done
LOG="${RET_PURGE_LOG:-$HOME/ws-atlas-logs/purge-a-purger.log}"
MIN_AGE_S=$(( ${RET_MIN_AGE_H:-48} * 3600 ))
EMERG_PCT="${RET_EMERG_PCT:-92}"
EMERG_MAX_S=$(( ${RET_EMERG_MAX_H:-36} * 3600 ))
NOW="${RET_NOW_OVERRIDE:-$(date +%s)}"
ALERT_CMD="${RET_ALERT_CMD:-$HOME/bin/sms-gateway --source ws-backup-emergency-purge --severity ALERTE --dedup ws-backup-emergency-purge}"
mkdir -p "$(dirname "$LOG")"

disk_pct() { # pourcentage réel (df arrondit au supérieur, RECETTES §41)
  if [ -n "${RET_DF_PCT_OVERRIDE:-}" ]; then echo "$RET_DF_PCT_OVERRIDE"; return; fi
  df -P "$RET_BACKUP_DIR" | awk 'NR==2{printf "%.2f", 100*$3/($3+$4)}'
}
log() {
  local status=$1; shift
  local -a args=(--arg ts "$(date -Iseconds)" --arg status "$status" --arg mode "$MODE"
                 --argjson dry_run "$DRY_RUN" --arg disk_pct "$(disk_pct)")
  local filt='{ts:$ts,status:$status,mode:$mode,dry_run:($dry_run==1),disk_pct:$disk_pct}' kv
  for kv in "$@"; do args+=(--arg "${kv%%=*}" "${kv#*=}"); filt="$filt + {${kv%%=*}:\$${kv%%=*}}"; done
  jq -cn "$filt" "${args[@]}" | tee -a "$LOG" >&2
}
alert() {
  log ALERTE message="$1"
  # shellcheck disable=SC2086 # ALERT_CMD est une commande avec arguments
  $ALERT_CMD "$1" >/dev/null 2>&1 || log ERROR raison="alerte non transmise" cmd="${ALERT_CMD%% *}"
}
gt() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>b)}'; }

ret__lock || { log ERROR raison="verrou .retention.lock indisponible"; exit 1; }

PCT=$(disk_pct)
if [ "$MODE" = emergency ] && ! gt "$PCT" "$EMERG_PCT"; then
  log REFUS raison="pas d'urgence : disque ${PCT} % <= ${EMERG_PCT} % — utiliser le mode normal (timer)"
  exit 2
fi

if ! ret_verify_nightly; then
  log ERROR raison="aucun nightly ws-atlas vérifié — rien supprimé (fail-closed)"
  [ "$MODE" = emergency ] && alert "WS backups: disque ${PCT}% et AUCUN nightly ws-atlas verifie - purge d'urgence REFUSEE. Lancer backup-nightly puis ws-backup-emergency-purge (RECETTES 41)."
  exit 1
fi
AGE_S=$(( NOW - RET_NIGHTLY_EPOCH ))
if [ "$MODE" = emergency ] && [ "$AGE_S" -gt "$EMERG_MAX_S" ]; then
  alert "WS backups: disque ${PCT}% mais dernier nightly verifie ($RET_NIGHTLY_FAM) a $((AGE_S / 3600))h > $((EMERG_MAX_S / 3600))h - purge d'urgence REFUSEE. Lancer backup-nightly d'abord."
  exit 1
fi
log START nightly="$RET_NIGHTLY_FAM" nightly_age_h="$((AGE_S / 3600))"

DELETED=0; FREED=0; KEPT=0
for dir in "$RET_BACKUP_DIR"/a-purger-*/; do
  [ -d "$dir" ] || continue
  while IFS= read -r -d '' e; do
    [ "$(basename "$e")" = .moved.log ] && continue
    case "$e" in "$RET_BACKUP_DIR"/a-purger-*/*) ;; *) continue ;; esac
    arrival=$(stat -c%Z "$e")
    if [ -d "$e" ]; then newest=$(find "$e" -printf '%T@\n' | sort -n | tail -1); newest=${newest%.*}
    else newest=$(stat -c%Y "$e"); fi
    if [ "$newest" -ge "$RET_NIGHTLY_EPOCH" ]; then
      KEPT=$((KEPT + 1)); log GARDE element="${e#"$RET_BACKUP_DIR"/}" raison="plus récent que le nightly vérifié"; continue
    fi
    if [ "$MODE" = normal ] && [ $(( NOW - arrival )) -le "$MIN_AGE_S" ]; then
      KEPT=$((KEPT + 1)); continue
    fi
    bytes=$(du -sb "$e" | cut -f1)
    if [ "$DRY_RUN" = 1 ]; then
      log PLAN element="${e#"$RET_BACKUP_DIR"/}" bytes="$bytes"
    else
      rm -rf -- "$e" && log SUPPRIME element="${e#"$RET_BACKUP_DIR"/}" bytes="$bytes" || { log ERROR element="${e#"$RET_BACKUP_DIR"/}" raison="rm a échoué"; continue; }
    fi
    DELETED=$((DELETED + 1)); FREED=$((FREED + bytes))
  done < <(find "$dir" -mindepth 1 -maxdepth 1 -print0)
  # Dossier vidé : le journal des déplacements est archivé, puis le dossier retiré.
  if [ "$DRY_RUN" != 1 ] && [ -z "$(find "$dir" -mindepth 1 -maxdepth 1 ! -name .moved.log -print -quit)" ]; then
    [ -f "$dir/.moved.log" ] && sed "s|^|$(basename "$dir")\t|" "$dir/.moved.log" >> "$RET_DIR/moved-archive.log"
    rm -f -- "$dir/.moved.log"; rmdir -- "$dir"
  fi
done
ret__unlock

log OK supprimes="$DELETED" octets_liberes="$FREED" gardes="$KEPT" nightly="$RET_NIGHTLY_FAM"
if [ "$MODE" = emergency ] && [ "$DRY_RUN" != 1 ] && gt "$(disk_pct)" "$EMERG_PCT"; then
  alert "WS backups: purge d'urgence faite ($((FREED / 1048576)) Mo) mais disque encore $(disk_pct)% > ${EMERG_PCT}% - intervention humaine requise (RECETTES 41)."
  exit 1
fi
exit 0
