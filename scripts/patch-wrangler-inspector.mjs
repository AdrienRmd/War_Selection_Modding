// Désactive l'inspecteur de `wrangler dev` (inspector: false) — ticket 15/12/2026.
//
// Pourquoi : en prod, ws-atlas tourne sous `wrangler dev` 4.92. Le workerd d'entrée
// (127.0.0.1:8787) héberge InspectorProxyWorker, qui met en tampon TOUS les messages
// inspecteur tant qu'aucune DevTools n'est connectée (≈ 110–165 Ko par requête HTTP) :
// le tas V8 atteint ≈ 1,4 Go → « Reached heap limit » → SIGABRT, port 8787 mort
// (≈ 1 crash/h sous crawl, cf. ~/RECETTES.md §44). wrangler n'expose aucune option
// CLI/config pour couper l'inspecteur (seul `dev.inspector === false` de l'API
// interne le fait) : on patche donc le cli.js de wrangler, de façon idempotente.
//
// Effet du patch : startDev() passe `inspector: false` → ni InspectorProxyWorker, ni
// port inspecteur ; les console.* du worker continuent d'arriver sur stdout
// (handleStructuredLogs, indépendant de l'inspecteur).
// Ré-activer ponctuellement (débogage DevTools) : WS_WRANGLER_INSPECTOR=1 npm start.
//
// Appelé par `postinstall` (strict : échec = installation en échec) et par `prestart`
// (--warn-only : ne bloque jamais le démarrage du service, signale la dérive dans
// journald). Version de wrangler FIGÉE (package.json "wrangler": "4.92.0") : toute
// montée de version doit revalider ce patch (le script refuse une autre version).
//
// Usage : node scripts/patch-wrangler-inspector.mjs [--check] [--warn-only] [--cli <cli.js>]
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const EXPECTED_WRANGLER_VERSION = "4.92.0";
export const MARKER = "/* ws-atlas: inspector-off */";

export const NEEDLE = [
  "        inspector: {",
  "          hostname: args.inspectorIp,",
  "          port: args.inspectorPort",
  "        },",
].join("\n");

export const REPLACEMENT = [
  `        inspector: process.env.WS_WRANGLER_INSPECTOR === "1" ? {`,
  "          hostname: args.inspectorIp,",
  "          port: args.inspectorPort",
  `        } : false ${MARKER},`,
].join("\n");

function count(haystack, needle) {
  let n = 0;
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + 1)) n++;
  return n;
}

/** Pur : renvoie { status: "already" | "patched", source } ou lève une Error. */
export function patchWranglerCli(source) {
  const markers = count(source, MARKER);
  if (markers === 1 && count(source, NEEDLE) === 0) return { status: "already", source };
  if (markers > 0)
    throw new Error(`état incohérent : ${markers} marqueur(s) et bloc d'origine présent`);
  const needles = count(source, NEEDLE);
  if (needles !== 1) {
    throw new Error(
      `bloc « inspector: { hostname: args.inspectorIp … } » trouvé ${needles} fois (1 attendu)`,
    );
  }
  return { status: "patched", source: source.replace(NEEDLE, REPLACEMENT) };
}

function main(argv) {
  const check = argv.includes("--check");
  const warnOnly = argv.includes("--warn-only");
  const cliIdx = argv.indexOf("--cli");
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const wranglerDir =
    cliIdx !== -1
      ? path.resolve(argv[cliIdx + 1], "..", "..")
      : path.join(root, "node_modules", "wrangler");
  const cli = path.join(wranglerDir, "wrangler-dist", "cli.js");
  const tag = "[patch-wrangler-inspector]";
  try {
    const { version } = JSON.parse(readFileSync(path.join(wranglerDir, "package.json"), "utf8"));
    if (version !== EXPECTED_WRANGLER_VERSION) {
      throw new Error(
        `wrangler ${version} ≠ ${EXPECTED_WRANGLER_VERSION} : revalider le patch avant de changer de version`,
      );
    }
    const source = readFileSync(cli, "utf8");
    const res = patchWranglerCli(source);
    if (res.status === "already") {
      console.log(`${tag} OK : inspecteur déjà désactivé (${cli})`);
      return 0;
    }
    if (check) throw new Error(`patch ABSENT de ${cli}`);
    const tmp = `${cli}.ws-tmp-${process.pid}`;
    writeFileSync(tmp, res.source);
    renameSync(tmp, cli);
    if (patchWranglerCli(readFileSync(cli, "utf8")).status !== "already") {
      throw new Error("vérification après écriture en échec");
    }
    console.log(`${tag} APPLIQUÉ : inspector:false posé dans ${cli}`);
    return 0;
  } catch (err) {
    const msg = `${tag} ÉCHEC : ${err instanceof Error ? err.message : String(err)}`;
    if (warnOnly) {
      console.error(`${msg} — démarrage NON bloqué, la fuite InspectorProxyWorker reste active`);
      return 0;
    }
    console.error(msg);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
