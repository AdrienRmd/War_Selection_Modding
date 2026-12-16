# shellcheck shell=bash
# release-lib.sh — déploiement sans coupure de ws-atlas (dette « dist/ surveillé »).
#
# PROBLÈME (incidents 16/12, ×3) : `wrangler dev` (service ws-atlas) lit et
# SURVEILLE dist/ : config dist/server/wrangler.json (watcher de config), le
# dossier des modules dist/server (no_bundle : watcher « change ») et les assets
# dist/client (watcher « all », chaque rafale = un « Reloading local
# server... »). Écrire dist/ pendant que le service tourne (npm run build,
# preserve-static restore-previous) déclenche une rafale de rechargements sur
# un arbre à moitié écrit, puis le restart final repart à froid
# (17 à 35 s d'indisponibilité constatées).
#
# SOLUTION : la build reste dans dist/ (zone de préparation, encore utilisée par
# l'outillage d1/xp en --config dist/server/wrangler.json), mais le service ne
# la lit plus. Il lit :
#   .releases/wrangler.json   config STABLE (chemin fixe, hors release) dont
#                             main/assets pointent vers UNE release concrète ;
#   .releases/.dev.vars       variables locales (lues à côté de la config) ;
#   .releases/<nom>/          release IMMUABLE (copie de dist/ après build).
# La bascule réécrit .releases/wrangler.json EN PLACE (même inode, 1 write <4 Ko ;
# banc 16/12 : un rename fait perdre le watcher chokidar dès la 2e bascule). Le watcher
# de config de wrangler voit UN changement et recharge UNE fois un arbre
# complet. Pendant ce rechargement le ProxyWorker met les requêtes en attente
# (pause/play) : elles sont retardées, pas perdues. Les anciennes releases
# sont immuables, donc leurs watchers ne se déclenchent plus jamais.
#
# Fonctions (toutes prennent la racine du dépôt en 1er argument ; aucune ne
# touche dist/ ni le service, sauf mention) :
#   release_stage ROOT DIST              → crée .releases/<nom> (stdout : nom)
#   release_activate ROOT NOM            → bascule atomique config + current
#   release_wait URL BUILD_ID TIMEOUT_S  → attend que le WORKER serve BUILD_ID
#   release_service_uses_releases ROOT   → 0 si le wrangler en cours lit .releases
#   release_prune ROOT KEEP              → purge des vieilles releases
#
# Disposition sur disque :
#   .releases/current -> <nom>   (symlink informatif + base de --link-dest)
#   .releases/history            (journal « date nom buildId action »)

release_dir() { printf '%s/.releases' "$1"; }

release_log() { echo "[release] $*"; }

# Nom de release : <UTC>-<8 premiers caractères du buildId>, trié par date.
release_name_for() {
  local build_id=$1
  printf '%s-%s' "$(date -u +%Y%m%dT%H%M%SZ)" "${build_id:0:8}"
}

release_valid_name() {
  case "$1" in
    "" | "." | ".." | current | history | *[!A-Za-z0-9._-]*) return 1 ;;
    *) return 0 ;;
  esac
}

# release_stage ROOT DIST : copie DIST (build fini et post-traité) vers une
# release immuable. Les fichiers identiques à la release courante sont des
# liens durs (rsync --link-dest) : coût disque ≈ seulement ce qui a changé.
# Les liens durs ne pointent JAMAIS vers dist/ (que la build suivante
# réécrit), seulement vers une release elle-même immuable.
release_stage() {
  local root=$1 dist=$2 rel build_id name staging link_dest=()
  rel=$(release_dir "$root")
  mkdir -p "$rel"
  [ -f "$dist/server/BUILD_ID" ] || { echo "[release] ERREUR : $dist/server/BUILD_ID absent" >&2; return 1; }
  build_id=$(tr -d '[:space:]' <"$dist/server/BUILD_ID")
  case "$build_id" in "" | *[!A-Za-z0-9._-]*) echo "[release] ERREUR : BUILD_ID invalide" >&2; return 1 ;; esac
  name=$(release_name_for "$build_id")
  staging="$rel/.staging-$name"
  rm -rf -- "$staging"
  if [ -L "$rel/current" ] && [ -d "$rel/current/" ]; then
    link_dest=(--link-dest="$(readlink -f "$rel/current")")
  fi
  # .wrangler (tmp de wrangler), .vite, .openai : artefacts locaux, pas la release.
  rsync -a --delete "${link_dest[@]}" \
    --exclude=/server/.wrangler --exclude=/server/.vite --exclude=/.openai \
    "$dist/" "$staging/" >&2
  local f
  for f in server/index.js server/wrangler.json server/BUILD_ID client/version.json; do
    [ -s "$staging/$f" ] || { echo "[release] ERREUR : release incomplète ($f absent)" >&2; rm -rf -- "$staging"; return 1; }
  done
  grep -q "\"buildId\": *\"$build_id\"" "$staging/client/version.json" \
    || { echo "[release] ERREUR : version.json ne porte pas le buildId $build_id" >&2; rm -rf -- "$staging"; return 1; }
  # Publication du dossier sous son nom définitif : rename atomique, la
  # release n'est jamais visible à moitié copiée.
  # Release immuable : lecture seule (un outil qui écrirait en place ne peut
  # pas corrompre la release servie ni ses liens durs).
  chmod -R a-w -- "$staging"
  chmod u+w -- "$staging"
  mv -T -- "$staging" "$rel/$name"
  chmod u-w -- "$rel/$name"
  printf '%s %s %s staged\n' "$(date -Is)" "$name" "$build_id" >>"$rel/history"
  release_log "release $name préparée ($(du -sh "$rel/$name" | cut -f1) apparents, buildId $build_id)" >&2
  printf '%s' "$name"
}

# Config stable : copie de <release>/server/wrangler.json dont les chemins
# relatifs (main, assets.directory, build.watch_dir, base_dir) sont réécrits
# pour être relatifs à .releases/ et désigner la release concrète.
release_write_config() {
  local root=$1 name=$2 out=$3 rel
  rel=$(release_dir "$root")
  node - "$rel/$name/server/wrangler.json" "$out" "$name/server" <<'NODE'
const fs = require("node:fs");
const { posix } = require("node:path");
const [src, out, prefix] = process.argv.slice(2);
const c = JSON.parse(fs.readFileSync(src, "utf8"));
const re = (p) => (typeof p === "string" && !posix.isAbsolute(p) ? posix.join(prefix, p) : p);
if (!c.main) throw new Error("wrangler.json sans main");
c.main = re(c.main);
if (c.base_dir) c.base_dir = re(c.base_dir);
if (c.assets?.directory) c.assets.directory = re(c.assets.directory);
if (c.build?.watch_dir) c.build.watch_dir = Array.isArray(c.build.watch_dir) ? c.build.watch_dir.map(re) : re(c.build.watch_dir);
fs.writeFileSync(out, JSON.stringify(c) + "\n");
NODE
}

# release_activate ROOT NOM : bascule atomique. Ordre :
#   1. .dev.vars (tmp + rename) — lu au rechargement, jamais surveillé ;
#   2. wrangler.json (tmp + rename) — C'EST la bascule : un seul événement ;
#   3. current (symlink tmp + rename -T) — informatif / rollback / link-dest.
release_activate() {
  local root=$1 name=$2 rel vars_src
  rel=$(release_dir "$root")
  release_valid_name "$name" && [ -d "$rel/$name/server" ] \
    || { echo "[release] ERREUR : release '$name' introuvable" >&2; return 1; }
  vars_src="$rel/$name/server/.dev.vars"
  [ -f "$vars_src" ] || vars_src="$root/.dev.vars"
  if [ -f "$vars_src" ]; then
    (umask 077 && cp -- "$vars_src" "$rel/.dev.vars.next") && mv -f -- "$rel/.dev.vars.next" "$rel/.dev.vars"
  fi
  release_write_config "$root" "$name" "$rel/.wrangler.json.next" || return 1
  if [ "${RELEASE_CONFIG_SWAP:-inplace}" = inplace ] && [ -f "$rel/wrangler.json" ]; then
    # Même inode (le watcher chokidar du fichier survit) ; contenu < 4 Ko
    # écrit en un seul write(2).
    cat -- "$rel/.wrangler.json.next" >"$rel/wrangler.json" && rm -f -- "$rel/.wrangler.json.next"
  else
    mv -f -- "$rel/.wrangler.json.next" "$rel/wrangler.json"
  fi
  ln -sfn -- "$name" "$rel/.current.next" && mv -T -- "$rel/.current.next" "$rel/current"
  printf '%s %s %s activated\n' "$(date -Is)" "$name" "$(tr -d '[:space:]' <"$rel/$name/server/BUILD_ID")" >>"$rel/history"
  release_log "release $name active (config .releases/wrangler.json basculée)"
}

# release_wait URL BUILD_ID TIMEOUT_S : succès quand une page rendue PAR LE
# WORKER (pas un asset statique) répond 200 et embarque BUILD_ID : preuve que
# le nouveau code tourne, pas seulement que les fichiers ont bougé.
release_wait() {
  local url=$1 build_id=$2 timeout=${3:-60} t0 body code
  t0=$(date +%s)
  while :; do
    body=$(curl -sS --max-time 10 -w '\n%{http_code}' "$url" 2>/dev/null || true)
    code=${body##*$'\n'}
    if [ "$code" = 200 ] && grep -qF -- "$build_id" <<<"$body"; then
      release_log "worker sur buildId $build_id après $(($(date +%s) - t0)) s"
      return 0
    fi
    [ $(($(date +%s) - t0)) -ge "$timeout" ] && { release_log "délai ${timeout}s dépassé (dernier code HTTP : ${code:-?})"; return 1; }
    sleep 0.5
  done
}

# Le wrangler en cours (cwd = ROOT) a-t-il été démarré sur .releases/wrangler.json ?
# Lecture de /proc (pas de pgrep -f, qui se détecte lui-même).
release_service_uses_releases() {
  local root=$1 p cwd
  root=$(readlink -f "$root")
  for p in /proc/[0-9]*; do
    [ -r "$p/cmdline" ] || continue
    tr '\0' ' ' <"$p/cmdline" 2>/dev/null | grep -q 'wrangler.* dev --config \.releases/wrangler\.json' || continue
    cwd=$(readlink -f "$p/cwd" 2>/dev/null) || continue
    [ "$cwd" = "$root" ] && return 0
  done
  return 1
}

# release_prune ROOT KEEP : garde les KEEP releases les plus récentes, et
# toujours la courante. Les noms commencent par la date UTC : tri lexical.
release_prune() {
  local root=$1 keep=${2:-5} rel cur n
  rel=$(release_dir "$root")
  cur=$(readlink "$rel/current" 2>/dev/null || true)
  chmod -R u+w -- "$rel"/.staging-* 2>/dev/null || true
  rm -rf -- "$rel"/.staging-* 2>/dev/null || true
  while IFS= read -r n; do
    [ "$n" = "$cur" ] && continue
    release_valid_name "$n" || continue
    chmod -R u+w -- "${rel:?}/$n" && rm -rf -- "${rel:?}/$n"
    release_log "release $n purgée (au-delà des $keep dernières)"
  done < <(find "$rel" -mindepth 1 -maxdepth 1 -type d -name '2*' -printf '%f\n' | sort -r | tail -n +"$((keep + 1))")
}
