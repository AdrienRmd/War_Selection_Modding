import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, cpSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// m25-population (17/12/2026) — « Population » d'une carte (« 185% ») :
// validation souple (texte libre court), persistance serveur (soumission +
// éditeur), exposition publicMap, fiche publique, brouillon local, rendu SSR
// du champ (étape 04, après le code de partage), i18n ×4, migration 0036.

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));

import {
  checkPopulation,
  displayPopulation,
  populationProblemFromCode,
  populationServerMessages,
  POPULATION_MAX_LENGTH,
} from "@/lib/map-population";
import { POST as atlasPost } from "@/app/api/atlas/[[...path]]/route";
import { PATCH as editorPatch, GET as editorGet } from "@/app/api/editor/[id]/route";
import { publicMap, type MapRecord } from "@/lib/atlas-server";
import { LocaleProvider } from "@/components/i18n";
import { SubmissionForm } from "@/components/submission-form";
import { PopulationField } from "@/components/population-field";
import { catalogs } from "@/lib/i18n/catalog";
import type { Locale } from "@/lib/i18n";
import {
  cleanMapDraftFields,
  emptyMapDraft,
  isMapDraftEmpty,
  parseMapDraft,
  serializeMapDraft,
} from "@/lib/map-draft";
import { validCoverFile } from "./fixtures/map-cover";

const ORIGIN = "http://localhost:8787";
const AUTHOR_ID = "22222222-2222-4222-8222-222222222222";
const MAP_ID = "11111111-1111-4111-8111-111111111111";
const LOCALES = ["fr", "en", "zh", "ru"] as const;

// ---------------------------------------------------------------- pur

describe("checkPopulation — validation souple", () => {
  it("accepte les écritures libres de l'auteur (185%, 200 %, default, 1,5×)", () => {
    for (const v of [
      "185%",
      "200 %",
      "default",
      "1,5×",
      "人口 150%",
      "x".repeat(POPULATION_MAX_LENGTH),
    ])
      expect(checkPopulation(v), v).toEqual({ ok: true, value: v });
  });
  it("normalise : bords retirés, blancs internes réduits", () => {
    expect(checkPopulation("  185%  ")).toEqual({ ok: true, value: "185%" });
    expect(checkPopulation("200    %")).toEqual({ ok: true, value: "200 %" });
  });
  it("vide / espaces / absent ⇒ null (facultatif)", () => {
    for (const v of ["", "   ", undefined, null])
      expect(checkPopulation(v)).toEqual({ ok: true, value: null });
  });
  it(`plus de ${POPULATION_MAX_LENGTH} caractères ⇒ length`, () => {
    expect(checkPopulation("x".repeat(POPULATION_MAX_LENGTH + 1))).toEqual({
      ok: false,
      problem: "length",
    });
    // espaces de bord non comptés
    expect(checkPopulation(`  ${"x".repeat(POPULATION_MAX_LENGTH)}  `).ok).toBe(true);
  });
  it("saut de ligne / caractère de contrôle interne ⇒ chars", () => {
    expect(checkPopulation("185%\n200%")).toEqual({ ok: false, problem: "chars" });
    expect(checkPopulation("185\u0000%")).toEqual({ ok: false, problem: "chars" });
  });
  it("displayPopulation assainit une valeur lue en base", () => {
    expect(displayPopulation("185%")).toBe("185%");
    expect(displayPopulation(null)).toBeNull();
    expect(displayPopulation(undefined)).toBeNull();
    expect(displayPopulation("x".repeat(40))).toBeNull();
    expect(displayPopulation(185)).toBeNull();
  });
  it("codes API ↔ problèmes ; messages serveur bilingues", () => {
    expect(populationProblemFromCode("population_length")).toBe("length");
    expect(populationProblemFromCode("population_chars")).toBe("chars");
    expect(populationProblemFromCode("team_format_pattern")).toBeNull();
    expect(populationServerMessages.length).toContain(String(POPULATION_MAX_LENGTH));
  });
});

// ---------------------------------------------------------------- mocks D1/R2

function mapRow(over: Partial<MapRecord> = {}): MapRecord {
  return {
    id: MAP_ID,
    owner_id: AUTHOR_ID,
    author: "Ada Code",
    title: "Carte QA",
    summary: "résumé de test",
    description: "description de test suffisamment longue pour la validation.",
    game_version: "v42",
    players: 8,
    category: "历史战役",
    mods: "无",
    map_code: "map-1c54042c",
    status: "approved",
    file_name: "carte.zip",
    file_key: "submissions/x/map.zip",
    file_size: 1024,
    sha256: "a".repeat(64),
    cover_key: null,
    cover_type: null,
    created_at: "2026-10-01T00:00:00Z",
    reviewed_at: "2026-10-02T00:00:00Z",
    feedback: "",
    revision: 3,
    test_status: "untested",
    test_updated_at: null,
    test_set_by: null,
    test_notes: "",
    author_verified: 1,
    ...over,
  };
}

let row: MapRecord | null;
let writes: { sql: string; args: unknown[] }[];

function makeDb() {
  return {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            first: async () => {
              if (sql.includes("SELECT id, owner_id FROM maps")) return null;
              if (sql.includes("SUM(CASE WHEN status = 'pending'")) return { pending: 0, daily: 0 };
              return row;
            },
            all: async () => ({ results: [] }),
            run: async () => {
              writes.push({ sql, args });
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
    batch: async (stmts: unknown[]) => stmts.map(() => ({ meta: { changes: 1 } })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  getChatGPTUser.mockResolvedValue({
    userId: AUTHOR_ID,
    displayName: "Ada Code",
    email: "ada@example.test",
  });
  row = mapRow();
  writes = [];
  envStub.DB = makeDb();
  envStub.BUCKET = { put: async () => {}, delete: async () => {}, get: async () => null };
});

const submit = (extra: Record<string, string>) => {
  const f = new FormData();
  const fields: Record<string, string> = {
    title: "Carte population",
    author: "Ada Code",
    summary: "Une carte soumise par code de partage uniquement.",
    description:
      "Description suffisamment longue (30+ caractères) pour passer la validation du formulaire.",
    players: "12",
    category: "团队对抗",
    mods: "",
    map_code: "map-1c54042c",
    rights: "true",
    ...extra,
  };
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  f.set("cover", validCoverFile());
  return atlasPost(
    new Request(`${ORIGIN}/api/atlas/submissions`, {
      method: "POST",
      headers: { origin: ORIGIN, "x-submission-id": crypto.randomUUID() },
      body: f,
    }),
    { params: Promise.resolve({ path: ["submissions"] }) },
  );
};
const inserted = () => {
  const w = writes.find((x) => x.sql.startsWith("INSERT INTO maps"));
  if (!w) return undefined;
  const cols = w.sql
    .slice(w.sql.indexOf("(") + 1, w.sql.indexOf(")"))
    .split(",")
    .map((c) => c.trim());
  const bound = cols.filter((c) => c !== "status");
  return Object.fromEntries(bound.map((c, i) => [c, w.args[i]]));
};

describe("serveur — POST /api/atlas/submissions", () => {
  it("« 185% » → 201, stocké tel quel (colonnes et ? alignés)", async () => {
    const r = await submit({ population: " 185% " });
    expect(r.status).toBe(201);
    const ins = inserted()!;
    expect(ins.population).toBe("185%");
    expect(ins.team_format).toBeNull();
    // garde-fou d'alignement : le compteur de propriétaire suit population
    const w = writes.find((x) => x.sql.startsWith("INSERT INTO maps"))!;
    expect(w.sql.match(/\?/g)!.length).toBe(w.args.length);
  });
  it("absent ou vide → 201, NULL", async () => {
    expect((await submit({})).status).toBe(201);
    expect(inserted()?.population).toBeNull();
    writes = [];
    expect((await submit({ population: "   " })).status).toBe(201);
    expect(inserted()?.population).toBeNull();
  });
  it(`${POPULATION_MAX_LENGTH + 1} caractères → 400 population_length, rien écrit`, async () => {
    const r = await submit({ population: "x".repeat(POPULATION_MAX_LENGTH + 1) });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { code?: string }).code).toBe("population_length");
    expect(inserted()).toBeUndefined();
  });
  it("multiligne → 400 population_chars", async () => {
    const r = await submit({ population: "185%\n200%" });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { code?: string }).code).toBe("population_chars");
    expect(inserted()).toBeUndefined();
  });
  it("entrée brute énorme → 400 (zod), rien écrit", async () => {
    const r = await submit({ population: "x".repeat(POPULATION_MAX_LENGTH * 5 + 1) });
    expect(r.status).toBe(400);
    expect(inserted()).toBeUndefined();
  });
});

const patch = (fields: Record<string, string | undefined>) => {
  const f = new FormData();
  const base: Record<string, string | undefined> = {
    title: "Carte QA",
    author: "Ada Code",
    summary: "résumé de test",
    description: "description de test suffisamment longue pour la validation.",
    players: "8",
    category: "历史战役",
    mods: "无",
    map_code: "map-1c54042c",
    revision: "3",
    ...fields,
  };
  for (const [k, v] of Object.entries(base)) if (v !== undefined) f.set(k, v);
  return editorPatch(
    new Request(`${ORIGIN}/api/editor/${MAP_ID}`, {
      method: "PATCH",
      headers: { origin: ORIGIN },
      body: f,
    }),
    { params: Promise.resolve({ id: MAP_ID }) },
  );
};
const updated = (col: string) => {
  const w = writes.find((x) => x.sql.startsWith("UPDATE maps SET title="));
  if (!w) return "not-written";
  const sets = w.sql
    .slice("UPDATE maps SET ".length, w.sql.indexOf(" WHERE"))
    .split(",")
    .filter((s) => s.endsWith("=?"))
    .map((s) => s.slice(0, -2));
  return w.args[sets.indexOf(col)];
};

describe("serveur — PATCH /api/editor/[id]", () => {
  it("valeur valide → 200, écrite normalisée", async () => {
    const r = await patch({ population: "200   %" });
    expect(r.status).toBe(200);
    expect(updated("population")).toBe("200 %");
  });
  it("vide → efface (NULL)", async () => {
    row = mapRow({ population: "185%" });
    expect((await patch({ population: "" })).status).toBe(200);
    expect(updated("population")).toBeNull();
  });
  it("trop longue → 400 population_length, rien écrit", async () => {
    const r = await patch({ population: "y".repeat(POPULATION_MAX_LENGTH + 1) });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { code?: string }).code).toBe("population_length");
    expect(updated("population")).toBe("not-written");
  });
  it("champ absent (client antérieur) → valeur existante conservée", async () => {
    row = mapRow({ population: "185%" });
    expect((await patch({})).status).toBe(200);
    expect(updated("population")).toBe("185%");
    // team_format reste à sa place (ordre des ? intact)
    expect(updated("team_format")).toBeNull();
  });
  it("GET : l'éditeur reçoit population (pré-remplissage)", async () => {
    row = mapRow({ population: "185%" });
    const r = await editorGet(new Request(`${ORIGIN}/api/editor/${MAP_ID}`), {
      params: Promise.resolve({ id: MAP_ID }),
    });
    expect(((await r.json()) as { population?: string }).population).toBe("185%");
  });
});

describe("publicMap — exposition assainie", () => {
  it("expose la population, null si absente (avant apply-0036) ou invalide", () => {
    expect(publicMap(mapRow({ population: "185%" })).population).toBe("185%");
    expect(publicMap(mapRow()).population).toBeNull();
    expect(publicMap(mapRow({ population: "" })).population).toBeNull();
    expect(publicMap(mapRow({ population: "z".repeat(50) })).population).toBeNull();
  });
});

// ---------------------------------------------------------------- brouillon

describe("brouillon local (lib/map-draft.ts)", () => {
  it("population fait partie du brouillon (aller-retour sérialisé)", () => {
    expect(emptyMapDraft.population).toBe("");
    const data = { ...emptyMapDraft, title: "Carte", population: "185%" };
    const back = parseMapDraft(serializeMapDraft(data, 3, 1000), 1000);
    expect(back?.data.population).toBe("185%");
    expect(back?.step).toBe(3);
  });
  it("seule la population saisie suffit à rendre le brouillon non vide", () => {
    expect(isMapDraftEmpty({ ...emptyMapDraft, population: "185%" })).toBe(false);
  });
  it("lecture défensive : non-chaîne ignorée, borne de longueur appliquée", () => {
    expect(cleanMapDraftFields({ population: 185 }).population).toBe("");
    expect(cleanMapDraftFields({ population: "x".repeat(99) }).population).toHaveLength(
      POPULATION_MAX_LENGTH,
    );
    // ancien brouillon (avant m25) sans la clé → défaut ""
    expect(cleanMapDraftFields({ title: "Ancienne" }).population).toBe("");
  });
  it("le formulaire collecte et restaure population", () => {
    const src = readFileSync("components/submission-form.tsx", "utf8");
    expect(src).toContain('population: text("population")');
    expect(src).toContain("setPopulation(data.population)");
  });
});

// ---------------------------------------------------------------- UI SSR

const renderIn = (el: ReactElement, locale: Locale) =>
  render(h(LocaleProvider, { initial: locale, children: el }));

describe("UI — champ à l'étape 04, après le code de partage", () => {
  it("×4 locales : label, placeholder 185%, aide ; placé après map_code et avant les fichiers", () => {
    for (const locale of LOCALES) {
      const html = renderIn(h(SubmissionForm, {}), locale);
      const step4 = html.slice(html.indexOf('data-step="4"'), html.indexOf('data-step="5"'));
      const p = catalogs[locale].submit.population;
      expect(step4, locale).toContain('name="population"');
      expect(step4, locale).toContain(`maxLength="${POPULATION_MAX_LENGTH}"`);
      expect(step4, locale).toContain(p.label);
      expect(step4, locale).toMatch(/placeholder="[^"]*185%"/);
      const code = step4.indexOf('name="map_code"');
      const pop = step4.indexOf('name="population"');
      const file = step4.indexOf('name="file"');
      expect(code, locale).toBeGreaterThan(-1);
      expect(pop, locale).toBeGreaterThan(code);
      expect(pop, locale).toBeLessThan(file);
      // aucune autre étape ne porte le champ
      expect(html.indexOf('name="population"'), locale).toBe(html.lastIndexOf('name="population"'));
    }
  });
  it("le récapitulatif (05) comporte la ligne Population", () => {
    const html = renderIn(h(SubmissionForm, {}), "fr");
    expect(html.slice(html.indexOf('data-step="5"'))).toContain("<dt>Population</dt>");
  });
  it("champ : message d'erreur localisé si trop long, aide sinon", () => {
    const ok = renderIn(h(PopulationField, { value: "185%", onChange: () => {} }), "fr");
    expect(ok).toContain("field-hint");
    expect(ok).not.toContain('aria-invalid="true"');
    const ko = renderIn(
      h(PopulationField, { value: "x".repeat(POPULATION_MAX_LENGTH + 1), onChange: () => {} }),
      "ru",
    );
    expect(ko).toContain('aria-invalid="true"');
    expect(ko).toContain(`не более ${POPULATION_MAX_LENGTH} символов`);
  });
  it("éditeur de carte branché sur le même champ", () => {
    const src = readFileSync("components/map-editor.tsx", "utf8");
    expect(src).toContain("<PopulationField");
    expect(src).toContain("checkPopulation");
  });
});

describe("fiche publique /maps/<slug>", () => {
  it("affiche « Population : 185% » sous le nombre de joueurs, rien si absente", async () => {
    const src = readFileSync("app/maps/[slug]/page.tsx", "utf8");
    const players = src.indexOf('"玩家数量"');
    const pop = src.indexOf('<Tk k="submit.population.detail" />');
    expect(players).toBeGreaterThan(-1);
    expect(pop).toBeGreaterThan(players);
    expect(src).toContain("{m.population && (");
    // rendu du libellé ×4 via le catalogue
    const { Tk } = await import("@/components/i18n-catalog");
    for (const [locale, label] of [
      ["fr", "Population"],
      ["en", "Population"],
      ["zh", "人口设置"],
      ["ru", "Население"],
    ] as const)
      expect(renderIn(h(Tk, { k: "submit.population.detail" }), locale), locale).toBe(label);
  });
});

// ---------------------------------------------------------------- i18n ×4

const flatten = (node: unknown, prefix = ""): [string, string][] =>
  typeof node === "string"
    ? [[prefix, node]]
    : Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
        flatten(v, prefix ? `${prefix}.${k}` : k),
      );

describe("i18n — parité ×4 (fr/en/zh/ru)", () => {
  it("mêmes clés submit.population.* et recap.population, non vides, placeholders {max} intacts", () => {
    const keysOf = (l: Locale) =>
      flatten(catalogs[l].submit.population)
        .map(([k]) => k)
        .sort();
    for (const l of LOCALES) {
      expect(keysOf(l), l).toEqual(keysOf("en"));
      for (const [k, v] of flatten(catalogs[l].submit.population)) {
        expect(v.trim(), `${l}.${k}`).not.toBe("");
        const en = flatten(catalogs.en.submit.population).find(([kk]) => kk === k)![1];
        expect((v.match(/\{\w+\}/g) ?? []).sort(), `${l}.${k}`).toEqual(
          (en.match(/\{\w+\}/g) ?? []).sort(),
        );
      }
      expect(catalogs[l].submit.recap.population.trim(), l).not.toBe("");
    }
    expect(catalogs.ru.submit.population.label).toMatch(/[Ѐ-ӿ]/);
  });
});

// ---------------------------------------------------------------- migration

describe("migration 0036 — additive et idempotente", () => {
  it("un seul ALTER TABLE maps ADD population text (nullable, sans défaut)", () => {
    const sql = readFileSync("drizzle/0036_map_population.sql", "utf8")
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n")
      .trim();
    expect(sql).toBe("ALTER TABLE `maps` ADD `population` text;");
  });
  it("db/schema.ts déclare maps.population", () => {
    expect(readFileSync("db/schema.ts", "utf8")).toContain('population: text("population")');
  });
  it("apply-0036.sh : backup avant écriture, d1_retry, idempotence, DRY_RUN, verrou, ordre documenté", () => {
    const sh = readFileSync("deploy/vps/apply-0036.sh", "utf8");
    expect(sh).toContain('SQL_FILE="drizzle/0036_map_population.sql"');
    expect(sh).toContain("lib-d1-retry.sh");
    expect(sh).toMatch(/tar czf "\$BACKUP"/);
    expect(sh).toContain('if [ "$DRY_RUN" = "1" ]');
    expect(sh).toContain("SAUTÉE (idempotence)");
    expect(sh).toContain("ws-d1-ecriture.lock");
    expect(sh).toContain("ORDRE DE DÉPLOIEMENT : appliquer 0036 AVANT");
    expect(sh).toContain("col_ok maps population");
    expect(sh.indexOf("1/4 backup")).toBeLessThan(sh.indexOf("3/4 application"));
    expect(sh.indexOf('if [ "$DRY_RUN" = "1" ]')).toBeLessThan(sh.indexOf("3/4 application"));
    expect(sh).not.toMatch(/0034|team_format/);
  });
  it("exécution réelle sur base scratch : DRY_RUN n'écrit rien, 1er passage ajoute, 2e saute", () => {
    // Faux wrangler (node) adossé à sqlite3 sur une base jetable : le script
    // est exécuté tel quel dans une copie isolée du dépôt (jamais la prod).
    const root = mkdtempSync(join(tmpdir(), "m25-apply-0036-"));
    try {
      mkdirSync(join(root, "deploy/vps"), { recursive: true });
      mkdirSync(join(root, "drizzle"));
      mkdirSync(join(root, "dist/server"), { recursive: true });
      mkdirSync(join(root, "scripts"));
      mkdirSync(join(root, "node_modules/wrangler/bin"), { recursive: true });
      cpSync("deploy/vps/apply-0036.sh", join(root, "deploy/vps/apply-0036.sh"));
      cpSync("drizzle/0036_map_population.sql", join(root, "drizzle/0036_map_population.sql"));
      writeFileSync(join(root, "deploy/vps/lib-d1-retry.sh"), 'd1_retry() { "$@"; }\n');
      writeFileSync(join(root, "dist/server/wrangler.json"), "{}");
      writeFileSync(join(root, "scripts/sites-env.mjs"), "");
      const state = join(root, ".wrangler/state");
      const dbDir = join(state, "v3/d1/miniflare-D1DatabaseObject");
      mkdirSync(dbDir, { recursive: true });
      const db = join(dbDir, "scratch.sqlite");
      execFileSync("sqlite3", [
        db,
        "CREATE TABLE maps (id text primary key, team_format text); INSERT INTO maps(id) VALUES ('a'),('b');",
      ]);
      writeFileSync(
        join(root, "node_modules/wrangler/bin/wrangler.js"),
        `const { execFileSync } = require("node:child_process");
const a = process.argv.slice(2); const cmd = a[a.indexOf("--command") + 1];
const out = execFileSync("sqlite3", ["-json", ${JSON.stringify(db)}, cmd]).toString().trim();
if (a.includes("--json")) process.stdout.write(JSON.stringify([{ results: out ? JSON.parse(out) : [] }]));
`,
      );
      const run = (dry: boolean) =>
        execFileSync("bash", ["deploy/vps/apply-0036.sh"], {
          cwd: root,
          env: { ...process.env, DRY_RUN: dry ? "1" : "0", BACKUP_DIR: join(root, "backups") },
        }).toString();
      const hasCol = () =>
        execFileSync("sqlite3", [
          db,
          "SELECT COUNT(*) FROM pragma_table_info('maps') WHERE name='population'",
        ])
          .toString()
          .trim();
      const dry = run(true);
      expect(dry).toContain("maps.population=0");
      expect(dry).toContain("DRY_RUN : arrêt avant application.");
      expect(hasCol()).toBe("0");
      const first = run(false);
      expect(first).toContain("1 ALTER exécuté(s), 0 sauté(s)");
      expect(hasCol()).toBe("1");
      const second = run(false);
      expect(second).toContain("SAUTÉE (idempotence)");
      expect(second).toContain("0 ALTER exécuté(s), 1 sauté(s)");
      expect(second).toContain("2 carte(s) intactes");
      const dry2 = run(true);
      expect(dry2).toContain("maps.population=1");
      expect(
        readdirSync(join(root, "backups")).filter(
          (f) => f.startsWith("pre-0036-") && f.endsWith(".tar.gz"),
        ).length,
      ).toBeGreaterThan(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
