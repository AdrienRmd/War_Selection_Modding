#!/usr/bin/env bash
# rollback-release.sh — retour arrière de ws-atlas (layout .releases/, cf. release-lib.sh).
#
#   rollback-release.sh                 → revient à la release activée AVANT la courante
#   rollback-release.sh <nom>           → active la release <nom> (ls ~/war_selecion/.releases)
#   rollback-release.sh --list          → liste les releases (courante marquée *)
#   rollback-release.sh --legacy        → ABANDON du layout : le service repart sur
#                                         dist/server/wrangler.json (ancien comportement)
#                                         → restart obligatoire (cold start)
# Options : --root DIR (défaut ~/war_selecion), --health URL (défaut http://127.0.0.1:8787),
#           --no-restart (banc : jamais de systemctl, échec si le rechargement à chaud échoue).
#
# Bascule à chaud (rename de .releases/wrangler.json → un seul rechargement
# wrangler, requêtes mises en attente) ; restart systemd seulement en secours.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=deploy/vps/release-lib.sh
source "$here/release-lib.sh"

ROOT="$HOME/war_selecion"
HEALTH="http://127.0.0.1:8787"
RESTART=1
MODE=activate
TARGET=""
while [ $# -gt 0 ]; do
  case "$1" in
    --root) ROOT=$2; shift 2 ;;
    --health) HEALTH=$2; shift 2 ;;
    --no-restart) RESTART=0; shift ;;
    --list) MODE=list; shift ;;
    --legacy) MODE=legacy; shift ;;
    -h | --help) sed -n 2,14p "$0"; exit 0 ;;
    *) TARGET=$1; shift ;;
  esac
done
REL="$(release_dir "$ROOT")"
exec 9>>"$ROOT/.deploy.lock"
flock -n 9 || { echo "[rollback] déploiement en cours (.deploy.lock)" >&2; exit 75; }
restart_service() {
  if [ "$RESTART" = 1 ]; then
    echo "[rollback] restart ws-atlas (secours, cold start)"
    sudo systemctl restart ws-atlas
  else
    echo "[rollback] --no-restart : pas de restart" >&2
    return 1
  fi
}

case "$MODE" in
  list)
    cur=$(readlink "$REL/current" 2>/dev/null || true)
    find "$REL" -mindepth 1 -maxdepth 1 -type d -name '2*' -printf '%f\n' | sort -r | while read -r n; do
      [ "$n" = "$cur" ] && m='*' || m=' '
      echo "$m $n  buildId=$(tr -d '[:space:]' <"$REL/$n/server/BUILD_ID")"
    done
    exit 0
    ;;
  legacy)
    [ -f "$REL/wrangler.json" ] && mv -f -- "$REL/wrangler.json" "$REL/wrangler.json.disabled-$(date +%s)"
    echo "[rollback] .releases/wrangler.json désactivé → npm start reprendra dist/server/wrangler.json"
    [ -f "$ROOT/dist/server/wrangler.json" ] || { echo "[rollback] ERREUR : dist/server/wrangler.json absent — reconstruire dist d'abord" >&2; exit 1; }
    restart_service
    exit 0
    ;;
esac

cur=$(readlink "$REL/current" 2>/dev/null || true)
if [ -z "$TARGET" ]; then
  # Dernière release activée différente de la courante, encore présente sur disque.
  TARGET=$(awk '$4=="activated"{print $2}' "$REL/history" 2>/dev/null | tac | while read -r n; do
    [ "$n" != "$cur" ] && [ -d "$REL/$n/server" ] && { echo "$n"; break; }
  done || true)
  [ -n "$TARGET" ] || { echo "[rollback] ERREUR : aucune release précédente disponible (voir --list)" >&2; exit 1; }
fi
[ "$TARGET" != "$cur" ] || { echo "[rollback] $TARGET est déjà la release courante — rien à faire"; exit 0; }
release_valid_name "$TARGET" && [ -d "$REL/$TARGET/server" ] || { echo "[rollback] ERREUR : release '$TARGET' introuvable" >&2; exit 1; }
bid=$(tr -d '[:space:]' <"$REL/$TARGET/server/BUILD_ID")
echo "[rollback] $cur → $TARGET (buildId $bid)"

hot=0
release_service_uses_releases "$ROOT" && hot=1
release_activate "$ROOT" "$TARGET"
if [ "$hot" = 1 ] && release_wait "$HEALTH/" "$bid" 60; then
  echo "[rollback] OK (bascule à chaud)"
  exit 0
fi
echo "[rollback] bascule à chaud non confirmée (service hors layout .releases ou délai) → secours"
restart_service
release_wait "$HEALTH/" "$bid" 120
echo "[rollback] OK (après restart)"
