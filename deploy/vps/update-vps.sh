#!/usr/bin/env bash
set -euo pipefail
cd ~/war_selecion

# 1. Déps npm UNIQUEMENT si package-lock.json a changé depuis le pull précédent.
#    Premier run : ORIG_HEAD absent -> on regarde si node_modules existe.
if git rev-parse -q --verify ORIG_HEAD >/dev/null; then
  if git diff --name-only ORIG_HEAD HEAD | grep -q '^package-lock\.json$'; then
    echo '[update-vps] package-lock.json a change -> npm run install:ci'
    npm run install:ci
  else
    echo '[update-vps] package-lock.json inchange -> skip install:ci'
  fi
else
  echo '[update-vps] premier run (pas de ORIG_HEAD) -> npm run install:ci'
  npm run install:ci
fi

# 2. HOTFIX 31/10 (onglets Safari périmés) : archiver l'arborescence
#    _next/static du build ACTUELLEMENT déployé AVANT que `npm run build`
#    ne réécrive dist (les chunks des builds précédents devaient rester
#    servis aux onglets déjà ouverts — cf. deploy/vps/preserve-static-assets.sh).
echo '[update-vps] archivage du static du build courant...'
bash "$(pwd)/deploy/vps/preserve-static-assets.sh" "$(pwd)" archive-current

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

# 5. Redemarrage du service (sudo NOPASSWD).
echo '[update-vps] restart ws-atlas...'
sudo systemctl restart ws-atlas

# 6. Health check.
sleep 10
code=$(curl -fsS -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/)
echo "[update-vps] health check 127.0.0.1:8787 -> $code"
if [ "$code" != "200" ]; then
  echo '[update-vps] ECHEC health check' >&2
  exit 1
fi
echo '[update-vps] OK'
