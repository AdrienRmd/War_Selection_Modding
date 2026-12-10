# lib-d1-retry.sh — retry/backoff des écritures wrangler sur la D1 locale
# quand la base est occupée (SQLITE_BUSY / « database is locked »), pendant
# que ws-atlas (ou la récolte) écrit la même base. Sourcé par apply-NNNN.sh :
#
#   . "$(dirname "$0")/lib-d1-retry.sh"     (avant le `cd` vers la racine)
#   W=(d1_retry node … wrangler.js d1 execute DB --local …)
#
# Comportement : la commande est exécutée, sorties bufferisées (un essai
# raté ne pollue ni le JSON de `query` ni le journal) ; si elle échoue ET que
# sa sortie mentionne la contention, nouvel essai après 5, 15 puis 60 s
# (D1_RETRY_DELAYS="5 15 60"). Toute autre erreur est rendue immédiatement
# (code de sortie et sorties d'origine). Une instruction refusée pour BUSY
# n'a rien écrit (transaction annulée) : la rejouer est sans risque.

D1_RETRY_DELAYS="${D1_RETRY_DELAYS:-5 15 60}"
D1_BUSY_PATTERN='SQLITE_BUSY|database is locked'

d1_retry() {
  local out err rc delay
  local -a delays
  read -r -a delays <<<"$D1_RETRY_DELAYS"
  out="$(mktemp)"; err="$(mktemp)"
  for delay in "${delays[@]}" ""; do
    rc=0
    "$@" >"$out" 2>"$err" || rc=$?
    if [ "$rc" -eq 0 ] || [ -z "$delay" ] || ! grep -qE "$D1_BUSY_PATTERN" "$out" "$err"; then
      break
    fi
    echo "[d1-retry] base occupée (SQLITE_BUSY) — nouvel essai dans ${delay} s" >&2
    sleep "$delay"
  done
  cat "$out"; cat "$err" >&2
  rm -f "$out" "$err"
  return "$rc"
}
