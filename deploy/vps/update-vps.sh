#!/usr/bin/env bash
set -euo pipefail
# ZERO-DOWNTIME (16/12, dette « dist/ surveillé ») : la build se fait toujours
# dans dist/, mais ws-atlas ne lit plus dist/ : il sert une release immuable
# (.releases/<nom>/) via la config stable .releases/wrangler.json. Bascule =
# rename atomique de cette config → UN rechargement à chaud de wrangler
# (requêtes mises en attente, pas de cold start). Détails : release-lib.sh.
# Retour arrière : deploy/vps/rollback-release.sh (--list, <nom>, --legacy).
#
# Variables (banc/secours uniquement) :
#   UPDATE_VPS_ROOT        racine du dépôt (défaut ~/war_selecion)
#   UPDATE_VPS_HEALTH      base URL du service (défaut http://127.0.0.1:8787)
#   UPDATE_VPS_RESTART     commande de restart (défaut « sudo systemctl restart ws-atlas »)
#   UPDATE_VPS_KEEP        releases conservées (défaut 5)
#   UPDATE_VPS_FORCE_RESTART=1  bascule + restart à froid même si le rechargement à chaud est possible
#   UPDATE_VPS_HOT_RELOAD=1     bascule à chaud (sinon : restart sur release complète)
cd "${UPDATE_VPS_ROOT:-$HOME/war_selecion}"
# Un seul déploiement à la fois (hook post-merge, rollback, manuel).
exec 9>>"$(pwd)/.deploy.lock"
flock -n 9 || { echo '[update-vps] déploiement déjà en cours (.deploy.lock)' >&2; exit 75; }
HEALTH="${UPDATE_VPS_HEALTH:-http://127.0.0.1:8787}"
RESTART_CMD="${UPDATE_VPS_RESTART:-sudo systemctl restart ws-atlas}"
# shellcheck source=deploy/vps/release-lib.sh
source "$(pwd)/deploy/vps/release-lib.sh"

# 1. Déps npm UNIQUEMENT si package-lock.json a changé depuis le pull précédent.
#    Premier run : ORIG_HEAD absent -> on regarde si node_modules existe.
if git rev-parse -q --verify ORIG_HEAD >/dev/null; then
  if git diff --name-only ORIG_HEAD HEAD | grep -q '^package-lock\.json$'; then
    echo '[update-vps] package-lock.json a change -> npm run install:ci'
    npm run install:ci
    # node_modules (dont wrangler) remplacé sous le service : jamais de
    # rechargement à chaud sur un wrangler incohérent → restart forcé.
    export UPDATE_VPS_FORCE_RESTART=1
  else
    echo '[update-vps] package-lock.json inchange -> skip install:ci'
  fi
else
  echo '[update-vps] premier run (pas de ORIG_HEAD) -> npm run install:ci'
  npm run install:ci
  export UPDATE_VPS_FORCE_RESTART=1
fi

# 2. HOTFIX 31/10 (onglets Safari périmés) : archiver l'arborescence
#    _next/static du build ACTUELLEMENT déployé AVANT que `npm run build`
#    ne réécrive dist (les chunks des builds précédents devaient rester
#    servis aux onglets déjà ouverts — cf. deploy/vps/preserve-static-assets.sh).
#    Build courant = la release servie (.releases/current) si le layout
#    releases est en place, sinon dist/ (premier passage / layout legacy).
echo '[update-vps] archivage du static du build courant...'
if [ -d .releases/current/client ]; then
  PRESERVE_DIST_DIR="$(pwd)/.releases/current" \
    bash "$(pwd)/deploy/vps/preserve-static-assets.sh" "$(pwd)" archive-current
else
  bash "$(pwd)/deploy/vps/preserve-static-assets.sh" "$(pwd)" archive-current
fi

# 3. Build production.
#    CHANTIER 9 (post-mortem incident 01/11) : le build racine est verrouillé
#    par scripts/guard-build.mjs — il ne s'exécute QUE si WS_ATLAS_DEPLOY=1,
#    posé ici par le déploiement (jamais à la main pour de la validation).
#    GARDE RAM (L27, alerte 02/12 : creux MemAvailable 1158 Mo pendant le
#    build v4026) : refuser de lancer le build si MemAvailable < seuil.
#    Seuil par défaut 1500 Mo ; surcharge exceptionnelle :
#      UPDATE_VPS_MIN_MEM_MB=<Mo> ./deploy/vps/update-vps.sh   (0 = garde désactivée)
#    UPDATE_VPS_MEMINFO ne sert qu'aux tests (défaut /proc/meminfo).
check_mem_available() {
  local min_mb="${UPDATE_VPS_MIN_MEM_MB:-1500}"
  local meminfo="${UPDATE_VPS_MEMINFO:-/proc/meminfo}"
  local avail_kb avail_mb
  if ! [[ "$min_mb" =~ ^[0-9]+$ ]]; then
    echo "[update-vps] ERREUR : UPDATE_VPS_MIN_MEM_MB invalide ('$min_mb') — entier en Mo attendu" >&2
    return 1
  fi
  [ "$min_mb" -eq 0 ] && { echo '[update-vps] garde RAM désactivée (UPDATE_VPS_MIN_MEM_MB=0)'; return 0; }
  avail_kb="$(awk '/^MemAvailable:/ {print $2; exit}' "$meminfo" 2>/dev/null || true)"
  if ! [[ "$avail_kb" =~ ^[0-9]+$ ]]; then
    echo "[update-vps] ERREUR : MemAvailable illisible dans $meminfo — build refusé (fail-closed)" >&2
    return 1
  fi
  avail_mb=$((avail_kb / 1024))
  if [ "$avail_mb" -lt "$min_mb" ]; then
    echo "[update-vps] ERREUR : MemAvailable ${avail_mb} Mo < seuil ${min_mb} Mo — build REFUSÉ (rien n'a été modifié : dist et service intacts)." >&2
    echo "[update-vps] Libérer de la RAM puis relancer, ou forcer exceptionnellement : UPDATE_VPS_MIN_MEM_MB=<Mo> $0" >&2
    return 1
  fi
  echo "[update-vps] garde RAM OK : MemAvailable ${avail_mb} Mo >= ${min_mb} Mo"
}
check_mem_available || exit 1

echo '[update-vps] build...'
export WS_ATLAS_DEPLOY=1
# Le build régénère le sitemap statique (scripts/generate-sitemap.ts, lastmod
# réels depuis git + D1 locale) dans deux fichiers SUIVIS par git. dist/ en
# embarque la version fraîche ; on restaure ensuite l'instantané committé —
# même si le build échoue — pour garder le clone propre : sinon le prochain
# `git pull --ff-only` (et site-refresh-on-data.sh, qui exige un arbre propre)
# échouerait dès qu'un commit amont touche ces fichiers.
SITEMAP_ARTIFACTS=(public/sitemap-static.xml lib/sitemap-static.json)
restore_sitemap() { git checkout -q -- "${SITEMAP_ARTIFACTS[@]}" 2>/dev/null || true; }
trap restore_sitemap EXIT
npm run build
restore_sitemap

# 4. HOTFIX 31/10 : refusionner les chunks des builds précédents dans le
#    nouveau dist (rotation : 5 derniers buildIds). Idempotent + journalisé.
echo '[update-vps] préservation des chunks des builds précédents...'
bash "$(pwd)/deploy/vps/preserve-static-assets.sh" "$(pwd)" restore-previous

# 5. Publication de la release + bascule.
#    Si le service tourne ENCORE sur dist/ (layout legacy, premier passage),
#    il faut un restart unique pour qu'`npm start` prenne .releases/wrangler.json.
#    Note : en layout legacy, les étapes 3-4 ont réécrit dist/ sous le service
#    (comportement d'avant, une dernière fois).
NEW_BUILD_ID=$(tr -d '[:space:]' <dist/server/BUILD_ID)
HOT=0
release_service_uses_releases "$(pwd)" && HOT=1
[ "${UPDATE_VPS_FORCE_RESTART:-0}" = 1 ] && HOT=0
# Verdict débat 16/12 : rechargement à chaud NO-GO en prod tant que le banc
# D1 réelle (948 Mo, isolate ~1,7 Go, 10 bascules) n'est pas vert → opt-in.
[ "${UPDATE_VPS_HOT_RELOAD:-0}" = 1 ] || HOT=0
echo "[update-vps] publication de la release (buildId $NEW_BUILD_ID)..."
RELEASE=$(release_stage "$(pwd)" "$(pwd)/dist")
release_activate "$(pwd)" "$RELEASE"

if [ "$HOT" = 1 ]; then
  echo '[update-vps] bascule à chaud (rechargement wrangler, sans restart)...'
  if ! release_wait "$HEALTH/" "$NEW_BUILD_ID" 60; then
    echo '[update-vps] rechargement à chaud non confirmé → restart de secours' >&2
    $RESTART_CMD
    HOT=0
  fi
else
  echo "[update-vps] restart ws-atlas (layout legacy → releases, ou forcé)..."
  $RESTART_CMD
fi

# 6. Health check : le worker sert le nouveau buildId (pas un sleep fixe).
if ! release_wait "$HEALTH/" "$NEW_BUILD_ID" 120; then
  echo '[update-vps] ECHEC health check (buildId attendu non servi)' >&2
  echo "[update-vps] retour arrière : bash deploy/vps/rollback-release.sh" >&2
  exit 1
fi
code=$(curl -fsS -o /dev/null -w '%{http_code}' "$HEALTH/version.json" || true)
echo "[update-vps] health check $HEALTH -> 200 (worker) / version.json $code"
release_prune "$(pwd)" "${UPDATE_VPS_KEEP:-5}"
echo '[update-vps] OK'
