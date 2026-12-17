#!/usr/bin/env bash
# ws-backup-emergency-purge — sortie d'urgence anti-blocage circulaire (RECETTES §41).
# Si df > 92 % : purge ~/backups/a-purger-*/ SEULEMENT si le dernier nightly
# ws-atlas vérifié a < 36 h (éléments couverts par ce nightly), sinon REFUS +
# alerte sms-gateway. Manuel uniquement. Voir purge-a-purger.sh --help.
# Usage : ws-backup-emergency-purge [--dry-run]
exec "$(dirname "$(readlink -f "$0")")/purge-a-purger.sh" --emergency "$@"
