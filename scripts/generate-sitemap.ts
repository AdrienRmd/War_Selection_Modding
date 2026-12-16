// generate-sitemap.ts — régénère la PARTIE STATIQUE du sitemap depuis des
// sources RÉELLES (audit sitemap 02/12/2026). Aucune date fantoche : chaque
// <lastmod> vient d'une donnée vérifiable, sinon l'entrée n'en porte pas.
//
// Sorties : public/sitemap-static.xml (urlset) + lib/sitemap-static.json
// ({ lastmod, urls } : lastmod de ce fichier dans l'index /sitemap.xml).
// /sitemap.xml lui-même est un <sitemapindex> servi par route (statique +
// /sitemap-content.xml + /sitemap-replays-<n>.xml + /sitemap-players-<n>.xml
// depuis D1, cf. lib/player-sitemap.ts et lib/content-sitemap.ts).
// Appelé à CHAQUE build (`npm run build` → `npm run sitemap`, juste après
// scripts/guard-build.mjs et avant vinext build) : le sitemap servi est donc
// toujours celui de la branche buildée, avec les données D1 du moment. Aussi
// appelé par scripts/site-refresh-on-data.sh (instantané committé). Sur le VPS,
// deploy/vps/update-vps.sh restaure ensuite l'instantané git (clone propre pour
// le prochain `git pull --ff-only`) — dist/ garde la version fraîche.
//
// USAGE : npx tsx scripts/generate-sitemap.ts [--check]
//   --check : n'écrit rien, sort en 1 si l'une des deux sorties diffère.
//
// SOURCES de lastmod (par ordre de priorité, cf. table PAGES) :
//   - "dataset"  : generatedAt des index embarqués (lib/units-index.json,
//                  lib/researches-index.json, lib/modding-meta.json) = la
//                  version de données réellement rendue côté serveur (badge).
//   - "replays"  : MAX(created_at) des replays publiés (D1 local, lecture seule).
//   - "steam"    : dernier échantillon steam_samples / steam_player_samples.
//   - "git"      : date du dernier commit touchant les fichiers de CONTENU de
//                  la page (texte éditorial vivant dans le code).
//   - cartes/mods détaillés (graines du code) : updated_at de la graine, ou de
//     la surcharge D1.
// La D1 est lue via le CLI sqlite3 en mode=ro (jamais d'écriture). Si elle est
// illisible, les entrées dépendantes n'ont pas de <lastmod> (pas d'invention).
//
// Hors partie statique (documenté) : /player/<nom> (/sitemap-players-<n>.xml),
// /replay/<code> (/sitemap-replays-<n>.xml), fiches D1 /createurs/<id>,
// /maps/<id> et /mods/<id> des créations communautaires (/sitemap-content.xml
// — ZÉRO doublon : elles servent ici au seul lastmod de /maps, /mods,
// /createurs), routes privées (/account, /admin, /submit,
// /submissions, /maps/collection/manage, */edit), auth (/signin, /signup,
// /signout), API, variantes ?query.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { collectedSeeds } from "../lib/collection";
import { seedMods } from "../lib/mod-seeds";
import {
  COLLECTED_MAPS_PUBLIC,
  SEED_MODS_PUBLIC,
  STALINGRAD_FEATURE_PUBLIC,
} from "../lib/catalog-exposure";

const ROOT = new URL("..", import.meta.url).pathname;
const ORIGIN = "https://stats.warselection.fr";
const OUT = join(ROOT, "public/sitemap-static.xml");
const META = join(ROOT, "lib/sitemap-static.json");

const day = (iso: string | null | undefined): string | undefined =>
  iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : undefined;
const maxDay = (...d: (string | undefined)[]): string | undefined =>
  d.filter(Boolean).sort().at(-1);

function gitDay(paths: string[]): string | undefined {
  const out = execFileSync("git", ["log", "-1", "--format=%cs", "--", ...paths], {
    cwd: ROOT,
    encoding: "utf8",
  }).trim();
  return day(out);
}

function d1Path(): string | undefined {
  // Worktree de lane (pas de .wrangler/state) : SITEMAP_D1_PATH désigne une
  // base existante, ouverte en lecture seule (mode=ro) comme la locale.
  const override = process.env.SITEMAP_D1_PATH;
  if (override) return existsSync(override) ? override : undefined;
  const dir = join(ROOT, ".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
  if (!existsSync(dir)) return undefined;
  const f = readdirSync(dir).find((n) => n.endsWith(".sqlite") && n !== "metadata.sqlite");
  return f ? join(dir, f) : undefined;
}
const DB = d1Path();
function d1(sql: string): string[][] {
  if (!DB) return [];
  try {
    const out = execFileSync(
      "sqlite3",
      ["-readonly", "-separator", "\t", `file:${DB}?mode=ro`, sql],
      {
        encoding: "utf8",
      },
    );
    return out
      .split("\n")
      .filter(Boolean)
      .map((l) => l.split("\t"));
  } catch {
    return [];
  }
}
const d1Day = (sql: string) => day(d1(sql)[0]?.[0]);

const indexDay = (file: string) =>
  day((JSON.parse(readFileSync(join(ROOT, file), "utf8")) as { generatedAt?: string }).generatedAt);

const dataset = maxDay(
  indexDay("lib/units-index.json"),
  indexDay("lib/researches-index.json"),
  indexDay("lib/modding-meta.json"),
);
const replays = d1Day("SELECT MAX(created_at) FROM replays WHERE status = 'published'");
const steam = maxDay(
  d1Day("SELECT MAX(captured_at) FROM steam_player_samples"),
  d1Day("SELECT datetime(MAX(ts), 'unixepoch') FROM steam_samples"),
);

// Surcharges D1 des cartes collectées (visibilité / date d'édition admin).
const mapOverrides = new Map<string, { updated: string | undefined; hidden: boolean }>();
for (const [id, body, updated] of d1(
  "SELECT id, body, updated_at FROM featured_maps WHERE id LIKE 'map-%'",
)) {
  let hidden = false;
  try {
    hidden = (JSON.parse(body) as { visibility?: string }).visibility === "hidden";
  } catch {
    /* corps illisible : on garde la graine */
  }
  mapOverrides.set(id, { updated: day(updated), hidden });
}
// Archive crawlée retirée du site (16/12/2026, lib/catalog-exposure.ts) :
// plus aucune fiche /maps/map-… listée (elles répondent 404).
const maps = (COLLECTED_MAPS_PUBLIC ? collectedSeeds : [])
  .filter((m) => !(mapOverrides.get(m.id)?.hidden ?? m.visibility !== "listed"))
  .map((m) => ({ id: m.id, lastmod: maxDay(day(m.updated_at), mapOverrides.get(m.id)?.updated) }));
// Cartes communautaires approuvées ET publiques (D1 `maps`, 0024 — même
// filtre que lib/visibility.ts PUBLIC_SQL ; base sans la colonne → requête en
// échec → [] : on échoue FERMÉ). Leurs fiches sont déclarées par
// /sitemap-content.xml (lib/content-sitemap.ts) : ici, seul leur lastmod
// alimente celui de /maps.
const communityMaps = d1(
  "SELECT id, created_at, reviewed_at FROM maps WHERE status = 'approved' AND visibility = 'public' ORDER BY created_at",
).map(([id, created, reviewed]) => ({ id, lastmod: maxDay(day(created), day(reviewed)) }));
const mapsDay = maxDay(...maps.map((m) => m.lastmod), ...communityMaps.map((m) => m.lastmod));
// Même règle que lib/mod-server.ts listMods() : une ligne D1 `community_mods`
// masque la graine de même id ; seules les entrées 'approved' ET publiques
// (0024) le sont — une ligne privée masque aussi sa graine.
const modRows = d1("SELECT id, status, created_at, updated_at, visibility FROM community_mods");
const overriddenMods = new Set(modRows.map(([id]) => id));
const mods = (SEED_MODS_PUBLIC ? seedMods : [])
  .filter((m) => !overriddenMods.has(m.id) && m.status === "approved")
  .map((m) => ({ id: m.id, lastmod: day(m.updated_at) }));
// Mods communautaires publics : fiches dans /sitemap-content.xml (pas ici).
const communityMods = modRows
  .filter(([, status, , , visibility]) => status === "approved" && visibility === "public")
  .map(([id, , created, updated]) => ({ id, lastmod: maxDay(day(created), day(updated)) }));
const modsDay = maxDay(...mods.map((m) => m.lastmod), ...communityMods.map((m) => m.lastmod));

type Freq = "daily" | "weekly" | "monthly" | "yearly";
type Entry = { path: string; lastmod: string | undefined; changefreq: Freq; priority: string };
const g = gitDay;
const PAGES: Entry[] = [
  { path: "/", lastmod: maxDay(dataset, replays, steam), changefreq: "daily", priority: "1.0" },
  { path: "/maps", lastmod: mapsDay, changefreq: "weekly", priority: "0.9" },
  ...(STALINGRAD_FEATURE_PUBLIC
    ? [
        {
          path: "/maps/stalingrad",
          lastmod: g(["lib/stalingrad.ts", "lib/map-content.ts", "app/maps/stalingrad/page.tsx"]),
          changefreq: "monthly" as const,
          priority: "0.8",
        },
      ]
    : []),
  { path: "/units", lastmod: dataset, changefreq: "weekly", priority: "0.8" },
  { path: "/researches", lastmod: dataset, changefreq: "weekly", priority: "0.8" },
  { path: "/modding", lastmod: dataset, changefreq: "weekly", priority: "0.7" },
  {
    path: "/workbench",
    lastmod: maxDay(dataset, g(["public/unit-catalog.json"])),
    changefreq: "weekly",
    priority: "0.7",
  },
  { path: "/workbench/simple", lastmod: dataset, changefreq: "weekly", priority: "0.7" },
  { path: "/replay", lastmod: replays, changefreq: "daily", priority: "0.8" },
  { path: "/players", lastmod: replays, changefreq: "daily", priority: "0.8" },
  {
    path: "/players/xp",
    lastmod: g(["app/players/xp/page.tsx", "app/players/xp/xp-view.tsx", "lib/replay/xp.ts"]),
    changefreq: "monthly",
    priority: "0.6",
  },
  { path: "/season-statistics", lastmod: replays, changefreq: "daily", priority: "0.7" },
  { path: "/stats", lastmod: replays, changefreq: "daily", priority: "0.7" },
  { path: "/steam", lastmod: steam, changefreq: "daily", priority: "0.7" },
  // /mods vide (aucun mod exposé) : joignable en direct mais hors sitemap.
  ...(mods.length + communityMods.length
    ? [{ path: "/mods", lastmod: modsDay, changefreq: "weekly" as const, priority: "0.8" }]
    : []),
  {
    path: "/reference",
    lastmod: g(["lib/reference.ts", "app/reference/page.tsx"]),
    changefreq: "monthly",
    priority: "0.6",
  },
  {
    path: "/methodologie",
    lastmod: g(["app/methodologie/page.tsx"]),
    changefreq: "monthly",
    priority: "0.5",
  },
  {
    path: "/createurs",
    lastmod: maxDay(
      g(["app/createurs/page.tsx"]),
      d1Day(
        "SELECT MAX(COALESCE(updated_at, moderated_at, created_at)) FROM creators WHERE status = 'published'",
      ),
    ),
    changefreq: "weekly",
    priority: "0.5",
  },
  {
    path: "/createurs/candidature",
    lastmod: g(["app/createurs/candidature/page.tsx"]),
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/guidelines",
    lastmod: g(["app/guidelines/page.tsx"]),
    changefreq: "yearly",
    priority: "0.4",
  },
  // Laboratoire de bataille BÊTA : HTML statique autonome
  // (public/lab/battle-table.html, servi sous /lab/battle-table ; « .html »
  // redirige en 307). Contenu = le fichier généré, committé.
  {
    path: "/lab/battle-table",
    lastmod: g(["public/lab/battle-table.html"]),
    changefreq: "weekly",
    priority: "0.6",
  },
  { path: "/contact", lastmod: g(["app/contact/page.tsx"]), changefreq: "yearly", priority: "0.3" },
  {
    path: "/feedback",
    lastmod: g(["app/feedback/page.tsx", "components/feedback-form.tsx", "lib/feedback-server.ts"]),
    changefreq: "yearly",
    priority: "0.3",
  },
  {
    path: "/legal",
    lastmod: g(["lib/legal.ts", "app/legal/page.tsx"]),
    changefreq: "yearly",
    priority: "0.2",
  },
  {
    path: "/privacy",
    lastmod: g(["lib/legal.ts", "app/privacy/page.tsx"]),
    changefreq: "yearly",
    priority: "0.2",
  },
  {
    path: "/terms",
    lastmod: g(["lib/legal.ts", "app/terms/page.tsx"]),
    changefreq: "yearly",
    priority: "0.2",
  },
  ...maps.map((m): Entry => ({
    path: `/maps/${m.id}`,
    lastmod: m.lastmod,
    changefreq: "monthly",
    priority: "0.5",
  })),
  ...mods.map((m): Entry => ({
    path: `/mods/${m.id}`,
    lastmod: m.lastmod,
    changefreq: "monthly",
    priority: "0.5",
  })),
];

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  "<!-- Généré par scripts/generate-sitemap.ts — ne pas éditer à la main. -->",
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...PAGES.map((e) =>
    [
      "  <url>",
      `    <loc>${ORIGIN}${e.path}</loc>`,
      ...(e.lastmod ? [`    <lastmod>${e.lastmod}</lastmod>`] : []),
      `    <changefreq>${e.changefreq}</changefreq>`,
      `    <priority>${e.priority}</priority>`,
      "  </url>",
    ].join("\n"),
  ),
  "</urlset>",
  "",
].join("\n");

const meta =
  JSON.stringify({ lastmod: maxDay(...PAGES.map((e) => e.lastmod)), urls: PAGES.length }, null, 2) +
  "\n";

const missing = PAGES.filter((e) => !e.lastmod).map((e) => e.path);
if (process.argv.includes("--check")) {
  const same =
    existsSync(OUT) &&
    readFileSync(OUT, "utf8") === xml &&
    existsSync(META) &&
    readFileSync(META, "utf8") === meta;
  console.log(same ? "sitemap à jour" : "sitemap obsolète");
  process.exit(same ? 0 : 1);
}
writeFileSync(OUT, xml);
writeFileSync(META, meta);
console.log(
  `sitemap: ${PAGES.length} URL (${maps.length} cartes, ${mods.length} mods du code ; ` +
    `${communityMaps.length} cartes + ${communityMods.length} mods D1 → sitemap-content) ; ` +
    `dataset=${dataset} replays=${replays} steam=${steam} D1=${DB ? "ok" : "absente"}` +
    (missing.length ? ` ; sans lastmod: ${missing.join(", ")}` : ""),
);
