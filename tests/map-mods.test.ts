import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Formulaire de carte (09/12/2026) :
//  A — « Version du jeu » facultative (vide → "", segment absent des rendus) ;
//  B — « Mods requis et ordre de chargement » : liste (1 mod par ligne,
//      ordre = ordre de chargement), 20 mods × 80 caractères, suggestions des
//      mods du site, rendu numéroté partout ;
//  C — garde « texte mixte » de useBilingual (resolveBilingual) + clés fr.

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/submit",
}));

import { POST as atlasPost } from "@/app/api/atlas/[[...path]]/route";
import { PATCH as editorPatch } from "@/app/api/editor/[id]/route";
import { LocaleProvider } from "@/components/i18n";
import { MapModsField, modListProblem } from "@/components/map-mods-field";
import { MapModsList } from "@/components/map-mods-list";
import { SubmissionCard } from "@/components/submission-dashboard";
import type { PublicMap } from "@/components/community-maps";
import type { MapRecord } from "@/lib/atlas-server";
import { hasHan, resolveBilingual } from "@/lib/bilingual";
import { translate, type Locale } from "@/lib/i18n";
import {
  MAX_MAP_MOD_LENGTH,
  MAX_MAP_MODS,
  localizeModLine,
  modSuggestions,
  moveModItem,
  normalizeModsText,
  parseModList,
  serializeModList,
  validateModList,
} from "@/lib/map-mods";
import { kindLabels, publicationLabels, usageLabels } from "@/lib/mod-types";
import { validCoverFile } from "./fixtures/map-cover";

const renderIn = (el: ReactElement, locale: Locale = "zh") =>
  render(h(LocaleProvider, { initial: locale, children: el }));
const text = (html: string) => html.replace(/<[^>]+>/g, "");

// ------------------------------------------------------------------ B — lib

describe("B — liste de mods : sérialisation / validation / ordre", () => {
  it("sérialise une ligne par mod (trim, vides retirés) et relit à l'identique", () => {
    const list = ["  Balance 2.1 ", "", "Heroes", "   ", "Late game"];
    const stored = serializeModList(list);
    expect(stored).toBe("Balance 2.1\nHeroes\nLate game");
    expect(parseModList(stored)).toEqual(["Balance 2.1", "Heroes", "Late game"]);
    // round-trip édition : relire → resérialiser = identique
    expect(serializeModList(parseModList(stored))).toBe(stored);
  });
  it("une entrée ne peut pas injecter de saut de ligne (1 entrée = 1 ligne)", () => {
    expect(serializeModList(["A\nB", "C"])).toBe("A B\nC");
  });
  it("normalizeModsText (API) : CRLF, lignes vides et espaces nettoyés", () => {
    expect(normalizeModsText("A\r\n\r\n  B  \rC\n")).toBe("A\nB\nC");
    expect(normalizeModsText("")).toBe("");
  });
  it("réordonnancement haut/bas, bornes ignorées, source intacte", () => {
    const list = ["A", "B", "C"];
    expect(moveModItem(list, 2, -1)).toEqual(["A", "C", "B"]);
    expect(moveModItem(list, 0, 1)).toEqual(["B", "A", "C"]);
    expect(moveModItem(list, 0, -1)).toEqual(["A", "B", "C"]);
    expect(moveModItem(list, 2, 1)).toEqual(["A", "B", "C"]);
    expect(list).toEqual(["A", "B", "C"]);
    expect(serializeModList(moveModItem(list, 1, -1))).toBe("B\nA\nC");
  });
  it("20 mods acceptés, 21 refusés", () => {
    const twenty = Array.from({ length: MAX_MAP_MODS }, (_, i) => `Mod ${i + 1}`);
    expect(validateModList(twenty)).toBeNull();
    expect(validateModList([...twenty, "Mod 21"])).toEqual({ code: "too_many", max: 20 });
    expect(modListProblem(serializeModList([...twenty, "Mod 21"]))).toBe("最多 20 个 Mod。");
  });
  it("80 caractères acceptés, 81 refusés (comptage par caractère, CJK compris)", () => {
    expect(validateModList(["x".repeat(MAX_MAP_MOD_LENGTH)])).toBeNull();
    expect(validateModList(["汉".repeat(80)])).toBeNull();
    expect(validateModList(["ok", "x".repeat(81)])).toEqual({
      code: "too_long",
      index: 1,
      max: 80,
    });
    expect(modListProblem("ok\n" + "x".repeat(81))).toBe("第 2 个 Mod 超过 80 个字符。");
    expect(translate("第 2 个 Mod 超过 80 个字符。", "fr")).toBe(
      "Le mod n° 2 dépasse 80 caractères.",
    );
  });
  it("suggestions : dédoublonnées, vides et > 80 retirées", () => {
    expect(modSuggestions(["B", " A ", "", "A", "x".repeat(81)])).toEqual(["A", "B"]);
  });
  it("libellé d'un item : nom latin jamais passé aux modèles (« A / B » ↛ « A sur B »)", () => {
    expect(localizeModLine("Balance / Heroes", "fr")).toBe("Balance / Heroes");
    // chinois traduisible en entier → traduit ; partiel → texte d'origine
    expect(localizeModLine("平衡 / 自制英雄包", "fr")).toBe("平衡 / 自制英雄包");
    expect(localizeModLine("可选", "zh")).toBe("可选");
  });
});

// ------------------------------------------------------------------ B — rendus

describe("B — rendu numéroté (fiche, modération, /submissions)", () => {
  it("liste ordonnée, ordre = ordre de chargement", () => {
    const html = renderIn(h(MapModsList, { text: "Balance\nHeroes\nLate", empty: "作者未填写额外 Mod。" }));
    expect(html).toContain('<ol class="map-mods-list"');
    expect(html.match(/<li>/g)?.length).toBe(3);
    expect(html.indexOf("Balance")).toBeLessThan(html.indexOf("Heroes"));
    expect(html.indexOf("Heroes")).toBeLessThan(html.indexOf("Late"));
  });
  it("ancien texte libre : relu ligne par ligne (dégradation documentée)", () => {
    const legacy = "平衡 → 英雄 → 后期。\n\n英雄玩法与视觉必须配对。";
    const html = renderIn(h(MapModsList, { text: legacy, empty: "x" }));
    expect(html.match(/<li>/g)?.length).toBe(2);
  });
  it("vide → message, pas de liste vide", () => {
    const html = renderIn(h(MapModsList, { text: "  \n ", empty: "作者未填写额外 Mod。" }), "fr");
    expect(html).not.toContain("<ol");
    expect(hasHan(text(html))).toBe(false);
  });
});

describe("B — éditeur (rendu serveur)", () => {
  it("entrées pré-remplies (édition), champ caché sérialisé, datalist des mods du site", () => {
    const html = renderIn(
      h(MapModsField, {
        defaultValue: "Balance\n\nHeroes",
        suggestions: ["Balance", "Winter"],
      }),
      "fr",
    );
    expect(html).toContain('type="hidden" name="mods" value="Balance\nHeroes"');
    expect(html.match(/<option value="/g)?.length).toBe(2);
    expect(html).toContain('aria-label="Mod n° 1"');
    expect(html).toContain('aria-label="Monter le mod n° 2"');
    expect(html).toContain('aria-label="Retirer le mod n° 2"');
    expect(html).toContain("Mod du site"); // « Balance » vient du catalogue
    expect(html).toContain("Ajouter un mod");
    // 1er : « monter » désactivé ; dernier : « descendre » désactivé
    expect(html).toMatch(/disabled="" aria-label="Monter le mod n° 1"/);
    expect(html).toMatch(/disabled="" aria-label="Descendre le mod n° 2"/);
    expect(hasHan(text(html))).toBe(false);
  });
  it("vide → état vide + bouton d'ajout actif ; 20 entrées → ajout désactivé", () => {
    const empty = renderIn(h(MapModsField, { defaultValue: "", suggestions: [] }), "en");
    expect(empty).toContain("No mods added yet");
    expect(empty).toContain('value=""');
    const full = renderIn(
      h(MapModsField, {
        defaultValue: Array.from({ length: 20 }, (_, i) => `M${i}`).join("\n"),
        suggestions: [],
      }),
    );
    expect(full).toMatch(/<button[^>]*disabled=""[^>]*>.*添加 Mod/);
  });
  it("entrée héritée > 80 caractères : signalée, jamais tronquée", () => {
    const long = "x".repeat(95);
    const html = renderIn(h(MapModsField, { defaultValue: long, suggestions: [] }), "fr");
    expect(html).toContain(`value="${long}"`);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("Le mod n° 1 dépasse 80 caractères.");
  });
});

// ------------------------------------------------------------------ A — rendus version vide

const ORIGIN = "http://localhost:8787";
const AUTHOR_ID = "22222222-2222-4222-8222-222222222222";
const MAP_ID = "11111111-1111-4111-8111-111111111111";

const publicMapOf = (over: Partial<PublicMap> = {}): PublicMap => ({
  id: MAP_ID,
  author: "Ada",
  title: "Carte",
  summary: "Résumé assez long",
  description: "Description",
  game_version: "",
  players: 8,
  category: "历史战役",
  mods: "Balance\nHeroes",
  map_code: "map-1c54042c",
  file_name: "",
  file_size: 0,
  sha256: "",
  has_cover: false,
  created_at: "2026-12-01T00:00:00Z",
  reviewed_at: null,
  status: "pending",
  revision: 1,
  ...over,
});

describe("A — carte de modération / soumissions : version vide sans double barre", () => {
  it("version vide → « catégorie / joueurs », aucun segment vide", () => {
    for (const admin of [true, false]) {
      const html = renderIn(
        h(SubmissionCard, { map: publicMapOf(), admin, refresh: async () => {} }),
      );
      const eyebrow = text(html.match(/<p class="eyebrow">([\s\S]*?)<\/p>/)![1]);
      expect(eyebrow).toBe("历史战役 / 8 人");
      expect(html).toContain('<ol class="map-mods-list"');
    }
  });
  it("version renseignée → segment présent", () => {
    const html = renderIn(
      h(SubmissionCard, { map: publicMapOf({ game_version: "v42" }), admin: true, refresh: async () => {} }),
    );
    const eyebrow = text(html.match(/<p class="eyebrow">([\s\S]*?)<\/p>/)![1]);
    expect(eyebrow).toBe("历史战役 / v42 / 8 人");
  });
});

// ------------------------------------------------------------------ A/B — API

type Log = { bindings: unknown[][]; sql: string[] };
let log: Log;
let row: MapRecord | null;

function makeDb() {
  return {
    prepare(sql: string) {
      log.sql.push(sql);
      return {
        bind(...args: unknown[]) {
          log.bindings.push(args);
          return {
            first: async () => {
              if (sql.includes("SELECT * FROM maps WHERE id = ?")) return row;
              if (sql.includes("SUM(CASE WHEN status = 'pending'")) return { pending: 0, daily: 0 };
              return null;
            },
            all: async () => ({ results: [] }),
            run: async () => ({ meta: { changes: 1 } }),
          };
        },
      };
    },
    async batch(statements: { run: () => Promise<{ meta: { changes: number } }> }[]) {
      const out = [];
      for (const s of statements) out.push(await s.run());
      return out;
    },
  };
}
const bucket = { async put() {}, async delete() {}, async get() { return null; } };

const baseFields = {
  title: "Carte sans version",
  author: "Ada Code",
  summary: "Une carte soumise sans version du jeu.",
  description: "Description suffisamment longue (30+ caractères) pour la validation.",
  game_version: "",
  players: "8",
  category: "历史战役",
  mods: "  Balance 2.1  \r\n\r\nHeroes\n",
  map_code: "map-1c54042c",
  rights: "true",
};
const formOf = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  f.set("cover", validCoverFile()); // m15b : couverture obligatoire
  return f;
};
const user = { userId: AUTHOR_ID, displayName: "Ada Code", email: "ada@example.test" };

beforeEach(() => {
  vi.clearAllMocks();
  log = { bindings: [], sql: [] };
  row = null;
  envStub.DB = makeDb();
  envStub.BUCKET = bucket;
  getChatGPTUser.mockResolvedValue(user);
});

const submit = (fields: Record<string, string>) =>
  atlasPost(
    new Request(`${ORIGIN}/api/atlas/submissions`, {
      method: "POST",
      headers: { origin: ORIGIN, "x-submission-id": crypto.randomUUID() },
      body: formOf(fields),
    }),
    { params: Promise.resolve({ path: ["submissions"] }) },
  );

describe("A/B — API de soumission", () => {
  it("version vide acceptée (201), stockée \"\" ; mods normalisés une ligne par mod", async () => {
    const r = await submit(baseFields);
    expect(r.status).toBe(201);
    const insertAt = log.sql.findIndex((s) => s.startsWith("INSERT INTO maps"));
    const insert = log.bindings[insertAt];
    // id, owner, author, title, summary, description, game_version(6), players, category, mods(9)
    expect(insert[6]).toBe("");
    expect(insert[9]).toBe("Balance 2.1\nHeroes");
  });
  it("champ game_version absent → \"\" (défaut)", async () => {
    const { game_version: _omit, ...rest } = baseFields;
    void _omit;
    const r = await submit(rest);
    expect(r.status).toBe(201);
    const insert = log.bindings[log.sql.findIndex((s) => s.startsWith("INSERT INTO maps"))];
    expect(insert[6]).toBe("");
  });
  it("garde-fous inchangés : version > 60 et mods > 4000 refusés", async () => {
    expect((await submit({ ...baseFields, game_version: "v".repeat(61) })).status).toBe(400);
    expect((await submit({ ...baseFields, mods: "x".repeat(4001) })).status).toBe(400);
  });
});

describe("A/B — API d'édition : round-trip", () => {
  it("version vidée + mods réordonnés → UPDATE avec \"\" et l'ordre reçu", async () => {
    row = {
      id: MAP_ID,
      owner_id: AUTHOR_ID,
      author: "Ada Code",
      title: "Carte QA",
      summary: "résumé de test",
      description: "description de test suffisamment longue pour la validation.",
      game_version: "v42",
      players: 8,
      category: "历史战役",
      mods: "Balance\nHeroes\nLate",
      map_code: "map-1c54042c",
      status: "approved",
      file_name: "",
      file_key: null,
      file_size: 0,
      sha256: "",
      cover_key: null,
      cover_type: null,
      created_at: "2026-10-01T00:00:00Z",
      reviewed_at: null,
      feedback: "",
      revision: 3,
      test_status: "untested",
      test_updated_at: null,
      test_set_by: null,
      test_notes: "",
      author_verified: 1,
    } as unknown as MapRecord;
    const edited = serializeModList(moveModItem(parseModList(row.mods), 2, -1));
    const form = formOf({
      title: row.title,
      author: row.author,
      summary: row.summary,
      description: row.description,
      game_version: "",
      players: "8",
      category: row.category,
      mods: edited,
      map_code: row.map_code,
      revision: "3",
    });
    const r = await editorPatch(
      new Request(`${ORIGIN}/api/editor/${MAP_ID}`, {
        method: "PATCH",
        headers: { origin: ORIGIN },
        body: form,
      }),
      { params: Promise.resolve({ id: MAP_ID }) },
    );
    expect(r.status).toBe(200);
    const at = log.sql.findIndex((s) => s.startsWith("UPDATE maps SET title=?"));
    const update = log.bindings[at];
    // title, author, summary, description, game_version(4), players, category, mods(7)
    expect(update[4]).toBe("");
    expect(update[7]).toBe("Balance\nLate\nHeroes");
    expect(parseModList(String(update[7]))).toEqual(["Balance", "Late", "Heroes"]);
  });
});

// ------------------------------------------------------------------ C — i18n

describe("C — garde « texte mixte » (resolveBilingual = useBilingual)", () => {
  it("le modèle compteur reste intact : « 61 / 140 » → « 61 sur 140 »", () => {
    expect(translate("61 / 140", "fr")).toBe("61 sur 140");
  });
  it("incident reproduit : plus jamais « Auteur sur 团队名（必填） »", () => {
    expect(resolveBilingual("作者 / 团队名（必填）", "Author / team (required)", "fr")).toBe(
      "Auteur / équipe (obligatoire)",
    );
    expect(resolveBilingual("作者 / 团队名（必填）", "Author / team (required)", "en")).toBe(
      "Author / team (required)",
    );
    expect(resolveBilingual("作者 / 团队名（必填）", "x", "zh")).toBe("作者 / 团队名（必填）");
  });
  it("clé zh absente + modèle partiel → repli anglais propre", () => {
    expect(resolveBilingual("测试甲 / 测试乙", "Alpha / beta", "fr")).not.toMatch(/[一-鿿]/);
  });

  const pairs = (file: string) => {
    const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const out: [string, string][] = [];
    const visit = (n: ts.Node) => {
      if (
        ts.isCallExpression(n) &&
        ts.isIdentifier(n.expression) &&
        ["l", "b"].includes(n.expression.text) &&
        n.arguments.length === 2 &&
        n.arguments.every((a) => ts.isStringLiteralLike(a))
      )
        out.push(n.arguments.map((a) => (a as ts.StringLiteral).text) as [string, string]);
      ts.forEachChild(n, visit);
    };
    visit(src);
    return out;
  };

  it("mod-editor : tous les libellés l(zh, en) rendus en fr sans caractère Han", () => {
    const all = [
      ...pairs("components/mod-editor.tsx"),
      ...Object.values(kindLabels),
      ...Object.values(usageLabels),
      ...Object.values(publicationLabels),
    ];
    expect(all.length).toBeGreaterThan(40);
    for (const [zh, en] of all) {
      const fr = resolveBilingual(zh, en, "fr");
      expect(hasHan(fr), `${zh} → ${fr}`).toBe(false);
      expect(resolveBilingual(zh, en, "en")).toBe(en);
    }
  });
  it("aucune clé « X / Y » d'un l(zh, en) n'est traduite en mixte (tous composants touchés)", () => {
    const files = [
      "components/mod-editor.tsx",
      "components/mod-dashboard.tsx",
      "components/mod-detail.tsx",
      "components/mod-workbench.tsx",
      "components/collected-maps.tsx",
    ];
    for (const f of files)
      for (const [zh] of pairs(f)) {
        const fr = translate(zh, "fr");
        if (fr !== zh) expect(hasHan(fr), `${f}: ${zh} → ${fr}`).toBe(false);
      }
  });
  it("libellés des formulaires de carte (A/B) traduits en fr et en", () => {
    for (const key of [
      "所需 Mod 与加载顺序",
      "每行一个 Mod，按加载顺序排列；可从本站 Mod 中选择，或直接输入名称。",
      "输入或选择 Mod 名称",
      "本站 Mod",
      "添加 Mod",
      "尚未添加 Mod。地图不需要 Mod 时可留空。",
      "Mod 第 3 项",
      "上移 Mod 第 3 项",
      "下移 Mod 第 3 项",
      "删除 Mod 第 3 项",
      "最多 20 个 Mod。",
    ])
      for (const locale of ["fr", "en", "ru"] as const) {
        const out = translate(key, locale);
        expect(out, `${locale}: ${key}`).not.toBe(key);
        expect(hasHan(out), `${locale}: ${key} → ${out}`).toBe(false);
      }
  });
});
