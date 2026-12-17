#!/usr/bin/env bash
# ============================================================================
# lib-backup-retention.sh — pre-backups des apply-NNNN.sh WS ATLAS avec garde
# disque et rétention par manifeste (mission retention-pre-backups, 18/12/2026).
#
# Pourquoi : chaque apply du patron 0028 écrivait pre-<id>-<stamp>.tar.gz
# (~180 Mo, base D1 BRUTE incluse dans le tar, cf. tar -tzvf) + une copie
# sqlite brute (~950 Mo), sans rétention → disque à 99 % le 17/12/2026.
#
# Ce que fait la lib (sourcée par les futurs apply-*.sh, patron apply-0035) :
#   1. tar du STATE_DIR SANS les bases (*.sqlite, -wal, -shm des objets D1/R2
#      non metadata) : quelques Mo ;
#   2. copie COHÉRENTE et COMPRESSÉE de chaque base, selon la place libre :
#        palier a : libre ≥ taille×1,5 + 5 Go → sqlite .backup + integrity_check
#                   + gzip (brut temporaire supprimé, jamais conservé)
#                   → pre-<id>-<stamp>-<base>.sqlite.gz
#        palier b : libre ≥ taille×0,3 → .dump en flux vers gzip (aucun brut
#                   sur disque) → pre-<id>-<stamp>-<base>.sql.gz
#        palier c : sinon REFUS (exit 3), sauf BACKUP_OVERRIDE="<motif>"
#                   journalisé → dumps de table calibrés OBLIGATOIRES
#                   (pre-<id>-<stamp>-<table>.restore.sql) avant l'apply ;
#   3. manifeste JSONL ~/backups/.retention/applied.log (BACKUP, APPLIED,
#      FAILED, DRY_RUN, REFUSED, MOVED) — les apply ÉCHOUÉS y figurent
#      (trap EXIT) ;
#   4. après un apply RÉUSSI (ret_mark APPLIED) : rétention DÉCLENCHÉE PAR LE
#      MANIFESTE (jamais par glob) — garde les runs APPLIED/FAILED des
#      RET_KEEP_IDS (2) derniers ids réussis, la mission en cours, et TOUJOURS
#      les *.restore.sql ; DÉPLACE le reste vers ~/backups/a-purger-<date>/
#      (jamais de suppression directe) ;
#   5. flock ~/backups/.retention.lock sur chaque opération.
# La suppression effective n'a lieu que dans purge-a-purger.sh (timer user,
# > 48 h ET nightly vérifié) ou ws-backup-emergency-purge.sh (df > 92 %).
#
# API (patron, voir l'en-tête d'apply-0035.sh) :
#   . deploy/vps/lib-backup-retention.sh
#   ret_init "<id>" "$STATE_DIR" "$STAMP"     # pose le trap EXIT → FAILED
#   ret_backup $TABLES                         # fail-closed ; exporte BACKUP
#   ...  DRY_RUN → ret_mark DRY_RUN ; exit 0
#   ...  apply ... vérifications ...
#   ret_mark APPLIED                           # + rétention
#
# Usage direct : lib-backup-retention.sh locate <fichier>   (cherche ~/backups
#                  PUIS a-purger-*/ — rollback rétrocompatible)
#                lib-backup-retention.sh retention-plan      (lecture seule)
#                lib-backup-retention.sh verify-nightly
#
# Variables : BACKUP_DIR (déf. ~/backups), RET_KEEP_IDS=2, RET_MISSION,
#   BACKUP_OVERRIDE, RET_FREE_BYTES_OVERRIDE (tests : place libre simulée),
#   RET_RESERVE_BYTES (déf. 5 Gio), RET_LOCK_WAIT (déf. 600 s).
# ============================================================================

RET_BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
RET_DIR="$RET_BACKUP_DIR/.retention"
RET_MANIFEST="$RET_DIR/applied.log"
RET_LOCK="$RET_BACKUP_DIR/.retention.lock"
RET_KEEP_IDS="${RET_KEEP_IDS:-2}"
RET_RESERVE_BYTES="${RET_RESERVE_BYTES:-5368709120}"
RET_LOCK_WAIT="${RET_LOCK_WAIT:-600}"
RET_MISSION="${RET_MISSION:-}"
RET_GZIP="gzip"; command -v pigz >/dev/null 2>&1 && RET_GZIP="pigz"

RET_ID=""; RET_STAMP=""; RET_STATE_DIR=""; RET_PREFIX=""
RET_PALIER=""; RET_MARKED=""; RET_FILES=()

ret_log() { echo "[ret${RET_ID:+ $RET_ID}] $*" >&2; }

ret__lock() {
  mkdir -p "$RET_DIR"
  exec 8>"$RET_LOCK"
  flock -w "$RET_LOCK_WAIT" 8 || { ret_log "ERREUR : verrou $RET_LOCK indisponible (${RET_LOCK_WAIT}s)"; { exec 8>&-; } 2>/dev/null; return 1; }
}
ret__unlock() { { flock -u 8; } 2>/dev/null; { exec 8>&-; } 2>/dev/null; return 0; }

# ret__journal STATUS [clé=valeur …] — une ligne JSONL ; files= liste séparée par ':'.
ret__journal() {
  local status=$1; shift
  local -a args=(--arg ts "$(date -Iseconds)" --argjson epoch "$(date +%s)" --arg id "$RET_ID"
                 --arg stamp "$RET_STAMP" --arg status "$status" --arg mission "$RET_MISSION")
  local filt='{ts:$ts,epoch:$epoch,id:$id,stamp:$stamp,status:$status,mission:$mission}'
  local kv k v
  for kv in "$@"; do
    k=${kv%%=*}; v=${kv#*=}
    if [ "$k" = files ]; then
      args+=(--arg files "$v"); filt="$filt + {files:(\$files | split(\":\") | map(select(length>0)))}"
    else
      args+=(--arg "$k" "$v"); filt="$filt + {$k:\$$k}"
    fi
  done
  mkdir -p "$RET_DIR"
  jq -cn "$filt" "${args[@]}" >> "$RET_MANIFEST"
}

ret__free_bytes() {
  if [ -n "${RET_FREE_BYTES_OVERRIDE:-}" ]; then echo "$RET_FREE_BYTES_OVERRIDE"; return; fi
  df -B1 --output=avail "$RET_BACKUP_DIR" | tail -1 | tr -d ' '
}

# Bases à copier : objets D1/R2 non metadata, non vides.
ret__dbs() {
  find "$RET_STATE_DIR/v3/d1/miniflare-D1DatabaseObject" "$RET_STATE_DIR/v3/r2/miniflare-R2BucketObject" \
    -maxdepth 1 -type f -name '*.sqlite' ! -name metadata.sqlite -size +0 2>/dev/null | sort
}

ret_init() {
  RET_ID=$1; RET_STATE_DIR=$2; RET_STAMP=${3:-$(date +%Y%m%d-%H%M%S)}
  [ -n "$RET_ID" ] && [ -d "$RET_STATE_DIR" ] || { ret_log "ERREUR : ret_init <id> <STATE_DIR> [stamp]"; return 1; }
  command -v jq >/dev/null && command -v sqlite3 >/dev/null || { ret_log "ERREUR : jq et sqlite3 requis"; return 1; }
  mkdir -p "$RET_BACKUP_DIR" "$RET_DIR"
  RET_PREFIX="$RET_BACKUP_DIR/pre-$RET_ID-$RET_STAMP"
  RET_MARKED=""; RET_FILES=(); RET_PALIER=""
  trap 'ret__on_exit $?' EXIT
}

# Sortie sans ret_mark : apply ÉCHOUÉ (ou refus) → journalisé FAILED.
ret__on_exit() {
  local rc=$1
  [ -n "$RET_MARKED" ] && return 0
  [ -n "$RET_ID" ] || return 0
  RET_MARKED=FAILED
  ret__journal FAILED rc="$rc" files="$(IFS=:; echo "${RET_FILES[*]:-}")" || true
  ret_log "apply terminé sans succès (rc=$rc) — journalisé FAILED dans $RET_MANIFEST"
}

# Copie cohérente palier a : .backup → integrity_check → gzip ; le brut temporaire est supprimé.
ret__copy_a() { # $1 base $2 destination .sqlite.gz
  local src=$1 dst=$2 tmp="${2%.gz}.tmp" check
  sqlite3 -cmd ".timeout 30000" "$src" ".backup '$tmp'" || { rm -f "$tmp"; return 1; }
  check=$(sqlite3 "$tmp" "PRAGMA integrity_check" 2>&1)
  [ "$check" = ok ] || { ret_log "integrity_check KO sur la copie : ${check:0:200}"; rm -f "$tmp"; return 1; }
  "$RET_GZIP" -c "$tmp" > "$dst.part" && rm -f "$tmp" && "$RET_GZIP" -t "$dst.part" && mv "$dst.part" "$dst" \
    || { rm -f "$tmp" "$dst.part"; return 1; }
}

# Copie cohérente palier b : .dump (une transaction de lecture) en flux vers gzip, aucun brut.
ret__copy_b() { # $1 base $2 destination .sql.gz
  local src=$1 dst=$2 tail
  sqlite3 -readonly -cmd ".timeout 30000" "$src" .dump | "$RET_GZIP" -c > "$dst.part" || { rm -f "$dst.part"; return 1; }
  "$RET_GZIP" -t "$dst.part" || { rm -f "$dst.part"; return 1; }
  tail=$("$RET_GZIP" -dc "$dst.part" | tail -c 64)
  case "$tail" in *COMMIT\;*) ;; *) ret_log "dump tronqué (pas de COMMIT final)"; rm -f "$dst.part"; return 1 ;; esac
  mv "$dst.part" "$dst"
}

# Dump de table calibré (RECETTES §37 piège 3) : un seul instantané de lecture, nombre d'INSERT = count(*).
ret_table_dump() { # $1 table
  local t=$1 db out n_rows n_ins raw
  [[ "$t" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || { ret_log "ERREUR : nom de table invalide « $t »"; return 1; }
  db=$(find "$RET_STATE_DIR/v3/d1/miniflare-D1DatabaseObject" -maxdepth 1 -type f -name '*.sqlite' ! -name metadata.sqlite -size +0)
  [ "$(printf '%s\n' "$db" | grep -c .)" = 1 ] || { ret_log "ERREUR : base D1 unique introuvable (dump de table)"; return 1; }
  out="$RET_PREFIX-$t.restore.sql"
  raw=$(sqlite3 -readonly -cmd ".timeout 30000" "$db" "BEGIN;" ".mode insert $t" "SELECT * FROM \"$t\";" \
        ".mode list" "SELECT '#ROWS=' || count(*) FROM \"$t\";" "COMMIT;") || { ret_log "ERREUR : dump de $t impossible"; return 1; }
  n_rows=$(printf '%s\n' "$raw" | sed -n 's/^#ROWS=//p')
  { echo "BEGIN;"; echo "DELETE FROM \"$t\";"; printf '%s\n' "$raw" | grep -v '^#ROWS='; echo "COMMIT;"; } > "$out"
  n_ins=$(grep -c '^INSERT INTO' "$out" || true)
  [ -n "$n_rows" ] && [ "$n_ins" = "$n_rows" ] || { ret_log "ERREUR : dump $t incohérent (INSERT=$n_ins, count=$n_rows)"; rm -f "$out"; return 1; }
  RET_FILES+=("$(basename "$out")")
  ret_log "dump calibré $t : $n_rows ligne(s) → $out"
}

# ret_backup [TABLES…] — sauvegarde AVANT toute écriture ; exporte BACKUP (tar).
# Codes : 0 OK ; 1 échec ; 3 refus palier c (place insuffisante, pas d'override).
ret_backup() {
  local tables=("$@") db b size=0 free need_a need_b tar_rc=0 dst ex=()
  ret__lock || return 1
  while IFS= read -r db; do
    [ -n "$db" ] || continue
    size=$((size + $(stat -c%s "$db") + $(stat -c%s "$db-wal" 2>/dev/null || echo 0)))
    b=$(basename "$db"); ex+=(--exclude="$b" --exclude="$b-wal" --exclude="$b-shm")
  done < <(ret__dbs)
  free=$(ret__free_bytes)
  need_a=$((size * 3 / 2 + RET_RESERVE_BYTES)); need_b=$((size * 3 / 10))
  if [ "$free" -ge "$need_a" ]; then RET_PALIER=a
  elif [ "$free" -ge "$need_b" ]; then RET_PALIER=b
  else RET_PALIER=c; fi
  ret_log "bases=$(numfmt --to=iec "$size") libre=$(numfmt --to=iec "$free") seuils a=$(numfmt --to=iec "$need_a") b=$(numfmt --to=iec "$need_b") → palier $RET_PALIER"

  if [ "$RET_PALIER" = c ]; then
    if [ -z "${BACKUP_OVERRIDE:-}" ]; then
      ret__journal REFUSED palier=c free="$free" size="$size" raison="place insuffisante pour une copie compressée"
      RET_MARKED=REFUSED; ret__unlock
      ret_log "REFUS (fail-closed) : place insuffisante. Libérer de la place (purge-a-purger / ws-backup-emergency-purge)"
      ret_log "ou relancer avec BACKUP_OVERRIDE=\"<motif>\" — dumps de table calibrés alors obligatoires."
      return 3
    fi
    [ "${#tables[@]}" -ge 1 ] || { ret__journal REFUSED palier=c motif="$BACKUP_OVERRIDE" raison="override sans table à dumper"; RET_MARKED=REFUSED; ret__unlock; ret_log "REFUS : BACKUP_OVERRIDE exige des tables (dump calibré obligatoire)"; return 3; }
    ret__journal OVERRIDE palier=c motif="$BACKUP_OVERRIDE" free="$free" size="$size"
    ret_log "OVERRIDE journalisé : « $BACKUP_OVERRIDE » — dumps de table calibrés seulement"
  fi

  # tar sans les bases (vérifié 18/12 : le tar historique contenait la base brute).
  BACKUP="$RET_PREFIX.tar.gz"
  tar czf "$BACKUP" "${ex[@]}" -C "$(dirname "$RET_STATE_DIR")" "$(basename "$RET_STATE_DIR")" || tar_rc=$?
  if [ "$tar_rc" -ge 2 ]; then rm -f "$BACKUP"; ret__unlock; ret_log "ERREUR : tar rc=$tar_rc — arrêt avant toute écriture"; return 1; fi
  [ "$tar_rc" = 1 ] && ret_log "tar rc=1 (fichier modifié pendant la lecture, hors bases) — toléré"
  RET_FILES+=("$(basename "$BACKUP")")

  if [ "$RET_PALIER" != c ]; then
    while IFS= read -r db; do
      [ -n "$db" ] || continue
      b=$(basename "$db" .sqlite)
      if [ "$RET_PALIER" = a ]; then dst="$RET_PREFIX-$b.sqlite.gz"; ret__copy_a "$db" "$dst"
      else dst="$RET_PREFIX-$b.sql.gz"; ret__copy_b "$db" "$dst"; fi \
        || { ret__unlock; ret_log "ERREUR : copie cohérente de $b impossible — arrêt avant toute écriture"; return 1; }
      RET_FILES+=("$(basename "$dst")")
      ret_log "copie cohérente ($RET_PALIER) : $dst ($(du -h "$dst" | cut -f1))"
    done < <(ret__dbs)
  fi
  local t
  for t in "${tables[@]}"; do
    if [ "$RET_PALIER" = c ] || [ "${RET_TABLE_DUMPS:-0}" = 1 ]; then
      ret_table_dump "$t" || { ret__unlock; ret_log "ERREUR : dump calibré obligatoire en échec — arrêt avant toute écriture"; return 1; }
    fi
  done
  ret__journal BACKUP palier="$RET_PALIER" free="$free" size="$size" motif="${BACKUP_OVERRIDE:-}" files="$(IFS=:; echo "${RET_FILES[*]}")"
  ret__unlock
  export BACKUP
}

# ret_mark APPLIED|DRY_RUN|FAILED — APPLIED déclenche la rétention.
ret_mark() {
  local st=$1
  ret__lock || return 1
  ret__journal "$st" files="$(IFS=:; echo "${RET_FILES[*]:-}")"
  RET_MARKED=$st
  if [ "$st" = APPLIED ]; then
    ret__retention_locked || { ret__journal RETENTION_ERROR || true; ret_log "AVERTISSEMENT : rétention en échec (rien supprimé ; apply OK)"; }
  fi
  ret__unlock
}

# Plan de rétention (TSV id, stamp, fichier) calculé UNIQUEMENT depuis le manifeste.
ret_retention_plan() {
  [ -s "$RET_MANIFEST" ] || return 0
  jq -rs --arg cur "$RET_ID|$RET_STAMP" --arg mission "$RET_MISSION" --argjson keep "$RET_KEEP_IDS" '
    map(select(.status != "MOVED" and .status != "OVERRIDE")) as $e
    | ($e | group_by(.id + "|" + .stamp) | map({
        key: (.[0].id + "|" + .[0].stamp), id: .[0].id, stamp: .[0].stamp,
        epoch: (map(.epoch) | max), files: (map(.files // []) | add | unique),
        mission: (map(.mission // "") | max),
        status: (map(.status) as $s
          | if ($s | index("APPLIED")) then "APPLIED" elif ($s | index("FAILED")) then "FAILED"
            elif ($s | index("DRY_RUN")) then "DRY_RUN" elif ($s | index("REFUSED")) then "REFUSED"
            else "INCOMPLETE" end) })) as $runs
    | ($runs | map(select(.status == "APPLIED")) | group_by(.id)
        | map({id: .[0].id, last: (map(.epoch) | max)}) | sort_by(.last) | reverse | .[:$keep] | map(.id)) as $kept
    | $runs[]
    | select(.key != $cur)
    | select(((.id as $i | $kept | index($i)) != null and (.status | IN("APPLIED", "FAILED", "INCOMPLETE"))) | not)
    | select($mission == "" or .mission != $mission)
    | . as $r | .files[] | select(endswith(".restore.sql") | not)
    | [$r.id, $r.stamp, .] | @tsv' "$RET_MANIFEST"
}

# Déplacement vers a-purger-<date>/ (jamais de rm). Appelée sous verrou.
ret__retention_locked() {
  local dest id stamp f moved=() n=0
  dest="$RET_BACKUP_DIR/a-purger-$(date +%Y%m%d)"
  while IFS=$'\t' read -r id stamp f; do
    [ -n "$f" ] || continue
    case "$f" in */*|.*|'') ret_log "nom ignoré (hors liste blanche) : $f"; continue ;; esac
    case "$f" in pre-*) ;; *) ret_log "nom ignoré (hors liste blanche) : $f"; continue ;; esac
    [ -e "$RET_BACKUP_DIR/$f" ] || continue
    mkdir -p "$dest"
    if [ -e "$dest/$f" ]; then ret_log "déjà présent dans $dest : $f — laissé en place"; continue; fi
    mv -n -- "$RET_BACKUP_DIR/$f" "$dest/$f" && [ -e "$dest/$f" ] || { ret_log "ERREUR : déplacement de $f"; return 1; }
    printf '%s\t%s\t%s\t%s\n' "$(date -Iseconds)" "$id" "$stamp" "$f" >> "$dest/.moved.log"
    moved+=("$f"); n=$((n + 1))
  done < <(ret_retention_plan)
  if [ "$n" -gt 0 ]; then
    ret__journal MOVED dest="$(basename "$dest")" files="$(IFS=:; echo "${moved[*]}")"
    ret_log "rétention : $n fichier(s) déplacé(s) vers $dest (rien supprimé)"
  else
    ret_log "rétention : rien à déplacer"
  fi
}

# Rollback rétrocompatible : cherche ~/backups PUIS a-purger-*/ (les plus récents d'abord).
ret_locate() {
  local n d
  n=$(basename "$1")
  [ -e "$RET_BACKUP_DIR/$n" ] && { echo "$RET_BACKUP_DIR/$n"; return 0; }
  for d in $(ls -1d "$RET_BACKUP_DIR"/a-purger-*/ 2>/dev/null | sort -r); do
    [ -e "$d$n" ] && { echo "$d$n"; return 0; }
  done
  return 1
}

# ---------------------------------------------------------------------------
# Nightly vérifié : sha256sum -c + gzip -t + restauration temporaire + PRAGMA
# integrity_check. Résultat mis en cache (.retention/nightly-verified.log) par
# empreinte du .sha256. Exporte RET_NIGHTLY_EPOCH (fin du nightly) et
# RET_NIGHTLY_FAM. Essaie du plus récent au plus ancien.
# ---------------------------------------------------------------------------
ret__verify_tmpdir() { # $1 octets nécessaires → répertoire temporaire (même disque si possible, sinon /dev/shm)
  local need=$1 avail mem
  avail=$(df -B1 --output=avail "$RET_DIR" | tail -1 | tr -d ' ')
  if [ "$avail" -ge $((need + 1073741824)) ]; then mktemp -d "$RET_DIR/verify-XXXXXX"; return; fi
  mem=$(awk '/MemAvailable/{print $2*1024}' /proc/meminfo)
  if [ -d /dev/shm ] && [ "$mem" -ge $((need + 2147483648)) ]; then mktemp -d /dev/shm/ret-verify-XXXXXX; return; fi
  return 1
}

ret__verify_family() { # $1 chemin du .sha256
  local sha=$1 fam dir gz raw tmp check ok=0
  dir=$(dirname "$sha"); fam=$(basename "$sha" .sha256)
  (cd "$dir" && sha256sum -c --quiet "$fam.sha256") >/dev/null 2>&1 || { ret_log "nightly $fam : sha256sum -c KO"; return 1; }
  grep -q -- "-d1-.*\.sqlite\.gz$" "$sha" || { ret_log "nightly $fam : pas de copie D1 dans le .sha256"; return 1; }
  for gz in "$dir/$fam"-*.sqlite.gz; do
    [ -f "$gz" ] || continue
    "$RET_GZIP" -t "$gz" || { ret_log "nightly $fam : gzip -t KO sur $(basename "$gz")"; return 1; }
    raw=$(gzip -l "$gz" | awk 'NR==2{print $2}')
    [ "$raw" -gt "$(stat -c%s "$gz")" ] 2>/dev/null || raw=$(( $(stat -c%s "$gz") * 8 ))
    tmp=$(ret__verify_tmpdir "$raw") || { ret_log "nightly $fam : pas de place pour la restauration temporaire"; return 1; }
    "$RET_GZIP" -dc "$gz" > "$tmp/r.sqlite" && check=$(sqlite3 -readonly "$tmp/r.sqlite" "PRAGMA integrity_check" 2>&1) || check="restauration KO"
    rm -rf -- "$tmp"
    [ "$check" = ok ] || { ret_log "nightly $fam : integrity_check KO sur $(basename "$gz") (${check:0:120})"; return 1; }
    ok=$((ok + 1))
  done
  [ "$ok" -ge 1 ]
}

ret_verify_nightly() {
  local sha h cache="$RET_DIR/nightly-verified.log" line
  mkdir -p "$RET_DIR"
  RET_NIGHTLY_EPOCH=""; RET_NIGHTLY_FAM=""
  for sha in $(ls -1 "$RET_BACKUP_DIR"/ws-atlas-nightly-????-??-??.sha256 2>/dev/null | sort -r); do
    h=$(sha256sum "$sha" | cut -c1-64)
    line=$(grep -F "$(basename "$sha" .sha256)"$'\t'"$h"$'\t' "$cache" 2>/dev/null | tail -1 || true)
    if [ -z "$line" ]; then
      if ret__verify_family "$sha"; then
        printf '%s\t%s\t%s\t%s\n' "$(basename "$sha" .sha256)" "$h" "$(stat -c%Y "$sha")" "$(date -Iseconds)" >> "$cache"
      else
        ret_log "nightly $(basename "$sha") NON vérifié — essai du précédent"; continue
      fi
    fi
    # Le .sha256 peut avoir été vérifié mais l'archive retouchée depuis : re-contrôle léger.
    (cd "$(dirname "$sha")" && sha256sum -c --quiet "$(basename "$sha")") >/dev/null 2>&1 || { ret_log "nightly $(basename "$sha") : sha256 KO (après cache)"; continue; }
    RET_NIGHTLY_FAM=$(basename "$sha" .sha256); RET_NIGHTLY_EPOCH=$(stat -c%Y "$sha")
    export RET_NIGHTLY_FAM RET_NIGHTLY_EPOCH
    return 0
  done
  return 1
}

# Usage direct.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  set -euo pipefail
  case "${1:-}" in
    locate) ret_locate "${2:?fichier}" ;;
    retention-plan) ret_retention_plan ;;
    verify-nightly) ret_verify_nightly && echo "OK $RET_NIGHTLY_FAM fin=$(date -d "@$RET_NIGHTLY_EPOCH" -Iseconds)" ;;
    *) sed -n '2,50p' "$0"; exit 2 ;;
  esac
fi
