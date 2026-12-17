import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";

// m15b (17/12/2026) — formulaire de soumission de CARTE :
//  1. paquet PNG accepté en plus du ZIP (extension + signature magique,
//     clé R2 map.png/map.zip, téléchargement image/png + nom de fichier) ;
//  2. couverture OBLIGATOIRE (client + 400 cover_required serveur) ;
//  3. brouillon local auto-sauvegardé (lib/map-draft.ts) ;
//  4. fiche /maps/<slug> : image de la carte en grand entre description et
//     mods requis.
// Route testée avec D1/R2 moqués (même pattern que tests/map-sharing.test.ts).

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));

import { GET as atlasGet, POST as atlasPost } from "@/app/api/atlas/[[...path]]/route";
import type { MapRecord } from "@/lib/atlas-server";
import {
  MAP_PACKAGE_ACCEPT,
  hasPngSignature,
  hasZipSignature,
  mapCoverProblem,
  mapPackageKind,
  mapPackageProblem,
  storedMapPackageKind,
} from "@/lib/map-files";
import {
  MAP_DRAFT_KEY,
  MAP_DRAFT_TTL_MS,
  clearMapDraft,
  emptyMapDraft,
  loadMapDraft,
  parseMapDraft,
  saveMapDraft,
  serializeMapDraft,
} from "@/lib/map-draft";
import { LocaleProvider } from "@/components/i18n";
import { SubmissionForm } from "@/components/submission-form";
import { MapImageFigure } from "@/components/map-image-figure";
import { catalogs } from "@/lib/i18n/catalog";
import { translate, type Locale } from "@/lib/i18n";
import { PNG_SIGNATURE, validCoverFile } from "./fixtures/map-cover";

const ORIGIN = "http://localhost:8787";
const AUTHOR_ID = "22222222-2222-4222-8222-222222222222";
const MAP_ID = "11111111-1111-4111-8111-111111111111";

// ---------------------------------------------------------------- mocks

type Put = { key: string; bytes: Uint8Array; type: string };
let inserts: unknown[][];
let puts: Put[];
let stored: MapRecord | null;
let objects: Map<string, Uint8Array>;

function makeDb() {
  return {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            first: async () => {
              if (sql.includes("SELECT id, owner_id FROM maps")) return null;
              if (sql.includes("SUM(CASE WHEN status = 'pending'")) return { pending: 0, daily: 0 };
              return stored;
            },
            all: async () => ({ results: [] }),
            run: async () => {
              if (sql.startsWith("INSERT INTO maps")) inserts.push(args);
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  inserts = [];
  puts = [];
  stored = null;
  objects = new Map();
  envStub.DB = makeDb();
  envStub.BUCKET = {
    async put(key: string, bytes: Uint8Array, opts: { httpMetadata: { contentType: string } }) {
      puts.push({ key, bytes, type: opts.httpMetadata.contentType });
    },
    async delete() {},
    async get(key: string) {
      const bytes = objects.get(key);
      return bytes ? { body: bytes } : null;
    },
  };
});

const baseFields = {
  title: "Carte PNG",
  author: "Ada Code",
  summary: "Une carte livrée sous forme d'image PNG exportée.",
  description:
    "Description suffisamment longue (30+ caractères) pour passer la validation du formulaire de soumission.",
  players: "8",
  category: "历史战役",
  mods: "",
  map_code: "",
  rights: "true",
};

const post = (fields: Record<string, string>, files: Record<string, File> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ ...baseFields, ...fields })) f.set(k, v);
  for (const [k, v] of Object.entries(files)) f.set(k, v);
  getChatGPTUser.mockResolvedValue({
    userId: AUTHOR_ID,
    displayName: "Ada Code",
    email: "ada@example.test",
  });
  return atlasPost(
    new Request(`${ORIGIN}/api/atlas/submissions`, {
      method: "POST",
      headers: { origin: ORIGIN, "x-submission-id": crypto.randomUUID() },
      body: f,
    }),
    { params: Promise.resolve({ path: ["submissions"] }) },
  );
};

const pngMap = (name = "image.png") =>
  new File([new Uint8Array([...PNG_SIGNATURE, 0, 0, 0, 0, 1, 2, 3, 4, 5])], name, {
    type: "image/png",
  });
const zipMap = (name = "map.zip") =>
  new File([new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9, 9])], name, { type: "application/zip" });

const errorOf = async (r: Response) => (await r.json()) as { error: string; code?: string };

// ---------------------------------------------------------------- 1. PNG

describe("m15b-1 — règles partagées du paquet de carte (lib/map-files)", () => {
  it("extensions ZIP et PNG acceptées (casse indifférente), le reste refusé", () => {
    expect(mapPackageKind("image.png")).toBe("png");
    expect(mapPackageKind("Carte.PNG")).toBe("png");
    expect(mapPackageKind("map.zip")).toBe("zip");
    for (const name of ["map.rar", "map.jpg", "png", "map.png.exe", ""])
      expect(mapPackageKind(name), name).toBe("");
  });
  it("signatures magiques PNG (8 octets) et ZIP (PK\\x03\\x04 / PK\\x05\\x06)", () => {
    expect(hasPngSignature(new Uint8Array(PNG_SIGNATURE))).toBe(true);
    expect(hasPngSignature(new Uint8Array(PNG_SIGNATURE.slice(0, 7)))).toBe(false);
    expect(hasPngSignature(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]))).toBe(false);
    expect(hasZipSignature(new Uint8Array([0x50, 0x4b, 5, 6]))).toBe(true);
    expect(hasZipSignature(new Uint8Array(PNG_SIGNATURE))).toBe(false);
  });
  it("contrôle client : type et taille (10 Mo)", () => {
    expect(mapPackageProblem({ name: "image.png", size: 1000 })).toBeNull();
    expect(mapPackageProblem({ name: "image.gif", size: 1000 })).toBe("type");
    expect(mapPackageProblem({ name: "image.png", size: 10 * 1024 * 1024 + 1 })).toBe("size");
    expect(MAP_PACKAGE_ACCEPT).toContain(".png");
    expect(MAP_PACKAGE_ACCEPT).toContain(".zip");
  });
  it("type d'un enregistrement existant : clé R2 puis nom, anciennes lignes = ZIP", () => {
    expect(storedMapPackageKind("submissions/a/b/map.png", "x")).toBe("png");
    expect(storedMapPackageKind("submissions/a/b/map.zip", "image.png")).toBe("zip");
    expect(storedMapPackageKind("edits/a/b/file", "carte.png")).toBe("png");
    expect(storedMapPackageKind("edits/a/b/file", "carte")).toBe("zip");
    expect(storedMapPackageKind("", "")).toBe("zip");
  });
});

describe("m15b-1 — serveur : paquet PNG accepté", () => {
  it("PNG valide sans code → 201, stocké octet pour octet sous …/map.png en image/png", async () => {
    const file = pngMap();
    const r = await post({}, { file, cover: validCoverFile() });
    expect(r.status).toBe(201);
    const put = puts.find((p) => p.key.endsWith("/map.png"));
    expect(put, "objet map.png stocké").toBeTruthy();
    expect(put!.type).toBe("image/png");
    expect(Array.from(put!.bytes)).toEqual(Array.from(new Uint8Array(await file.arrayBuffer())));
    const insert = inserts.at(-1)!;
    // file_name(11), file_key(12), file_size(13), sha256(14)
    expect(insert[11]).toBe("image.png");
    expect(String(insert[12])).toMatch(/\/map\.png$/);
    expect(insert[13]).toBe(file.size);
    expect(String(insert[14])).toMatch(/^[0-9a-f]{64}$/);
  });
  it("ZIP valide → toujours accepté, stocké sous …/map.zip en application/zip", async () => {
    const r = await post({}, { file: zipMap(), cover: validCoverFile() });
    expect(r.status).toBe(201);
    const put = puts.find((p) => p.key.endsWith("/map.zip"));
    expect(put!.type).toBe("application/zip");
  });
  it("extension .png mais contenu non PNG → 400 map_package_signature, rien stocké", async () => {
    const fake = new File([new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3, 4, 5])], "image.png");
    const r = await post({ map_code: "map-1c54042c" }, { file: fake, cover: validCoverFile() });
    expect(r.status).toBe(400);
    const body = await errorOf(r);
    expect(body.code).toBe("map_package_signature");
    expect(body.error).toBe("文件不是有效的 PNG 图片。请重新导出地图。");
    expect(puts).toEqual([]);
    expect(inserts).toEqual([]);
  });
  it("extension .zip mais contenu PNG → 400 (la signature doit suivre l'extension)", async () => {
    const r = await post({}, { file: pngMap("map.zip"), cover: validCoverFile() });
    expect(r.status).toBe(400);
    expect((await errorOf(r)).error).toBe("文件不是有效的 ZIP 格式。请重新打包。");
  });
  it("autre extension (.jpg) → 400 map_package_invalid", async () => {
    const r = await post(
      { map_code: "map-1c54042c" },
      { file: pngMap("image.jpg"), cover: validCoverFile() },
    );
    expect(r.status).toBe(400);
    expect((await errorOf(r)).code).toBe("map_package_invalid");
  });
  it("ni code ni paquet → 400 avec le message « ZIP / PNG »", async () => {
    const r = await post({}, { cover: validCoverFile() });
    expect(r.status).toBe(400);
    expect((await errorOf(r)).error).toBe(
      "请填写游戏内分享码，或上传地图 ZIP / PNG 文件（至少一项）。",
    );
  });
});

describe("m15b-1 — téléchargement servi avec le bon type et le bon nom", () => {
  const record = (over: Partial<MapRecord>): MapRecord =>
    ({
      id: MAP_ID,
      owner_id: AUTHOR_ID,
      author: "Ada Code",
      title: "Carte",
      summary: "s",
      description: "d",
      game_version: "",
      players: 8,
      category: "历史战役",
      mods: "",
      map_code: "",
      status: "approved",
      file_name: "image.png",
      file_key: "submissions/x/y/map.png",
      file_size: 17,
      sha256: "a".repeat(64),
      cover_key: "submissions/x/y/cover",
      cover_type: "image/png",
      created_at: "2026-12-17T00:00:00Z",
      reviewed_at: "2026-12-17T01:00:00Z",
      feedback: "",
      revision: 1,
      test_status: "untested",
      test_updated_at: null,
      test_set_by: null,
      test_notes: "",
      author_verified: 1,
      ...over,
    }) as MapRecord;
  const download = () => {
    getChatGPTUser.mockResolvedValue(null);
    return atlasGet(new Request(`${ORIGIN}/api/atlas/files/${MAP_ID}`), {
      params: Promise.resolve({ path: ["files", MAP_ID] }),
    });
  };
  it("paquet PNG → image/png, pièce jointe map.png + nom d'origine", async () => {
    stored = record({});
    objects.set("submissions/x/y/map.png", new Uint8Array(PNG_SIGNATURE));
    const r = await download();
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
    const disposition = r.headers.get("content-disposition")!;
    expect(disposition).toMatch(/^attachment; filename="map\.png"/);
    expect(disposition).toContain("filename*=UTF-8''image.png");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  });
  it("paquet ZIP (ligne historique) → application/zip, map.zip inchangé", async () => {
    stored = record({ file_name: "carte.zip", file_key: "submissions/x/y/map.zip" });
    objects.set("submissions/x/y/map.zip", new Uint8Array([0x50, 0x4b, 3, 4]));
    const r = await download();
    expect(r.headers.get("content-type")).toBe("application/zip");
    expect(r.headers.get("content-disposition")).toMatch(/^attachment; filename="map\.zip"/);
  });
});

// ---------------------------------------------------------------- 2. couverture

describe("m15b-2 — couverture obligatoire", () => {
  it("serveur : code seul SANS couverture → 400 cover_required, rien stocké ni inséré", async () => {
    const r = await post({ map_code: "map-1c54042c" });
    expect(r.status).toBe(400);
    const body = await errorOf(r);
    expect(body.code).toBe("cover_required");
    expect(body.error).toBe("请上传地图封面图片（PNG 或 JPEG，最大 2 MB）。");
    expect(puts).toEqual([]);
    expect(inserts).toEqual([]);
  });
  it("serveur : paquet PNG sans couverture → 400 cover_required (contrôle avant tout put R2)", async () => {
    const r = await post({}, { file: pngMap() });
    expect(r.status).toBe(400);
    expect((await errorOf(r)).code).toBe("cover_required");
    expect(puts).toEqual([]);
  });
  it("serveur : couverture vide (0 octet) → 400 cover_required", async () => {
    const r = await post(
      { map_code: "map-1c54042c" },
      { cover: new File([], "vide.png", { type: "image/png" }) },
    );
    expect((await errorOf(r)).code).toBe("cover_required");
  });
  it("client : règle mapCoverProblem (absente / type / taille)", () => {
    expect(mapCoverProblem(null)).toBe("missing");
    expect(mapCoverProblem({ name: "c.png", size: 0, type: "image/png" })).toBe("missing");
    expect(mapCoverProblem({ name: "c.gif", size: 10, type: "image/gif" })).toBe("type");
    expect(mapCoverProblem({ name: "c.jpg", size: 2 * 1024 * 1024 + 1, type: "image/jpeg" })).toBe(
      "size",
    );
    expect(mapCoverProblem({ name: "c.png", size: 10, type: "image/png" })).toBeNull();
  });
});

// ---------------------------------------------------------------- formulaire (SSR)

const renderIn = (el: ReactElement, locale: Locale) =>
  render(h(LocaleProvider, { initial: locale, children: el }));

describe("m15b — formulaire carte (rendu SSR ×3 locales)", () => {
  it("sélecteur de paquet : accepte .zip ET .png ; couverture required", () => {
    const html = renderIn(h(SubmissionForm, {}), "fr");
    const fileInput = html.match(/<input[^>]*name="file"[^>]*>/)![0];
    expect(fileInput).toContain(`accept="${MAP_PACKAGE_ACCEPT}"`);
    const coverInput = html.match(/<input[^>]*name="cover"[^>]*>/)![0];
    expect(coverInput).toMatch(/required=""/);
    expect(coverInput).toContain('accept="image/png,image/jpeg"');
  });
  it("libellés zh/fr/en : ZIP/PNG et couverture obligatoire, aucun « Facultatif » sur la couverture", () => {
    const fr = renderIn(h(SubmissionForm, {}), "fr");
    expect(fr).toContain("Choisir un fichier de carte ZIP / PNG");
    expect(fr).toContain("Obligatoire · PNG / JPEG · 2 Mo maximum");
    expect(fr).toContain("Ajouter la couverture de la carte (obligatoire)");
    expect(fr).not.toContain("Facultatif · PNG / JPEG");
    const en = renderIn(h(SubmissionForm, {}), "en");
    expect(en).toContain("Choose a map ZIP / PNG file");
    expect(en).toContain("Required · PNG / JPEG · Maximum 2 MB");
    const zh = renderIn(h(SubmissionForm, {}), "zh");
    expect(zh).toContain("选择地图 ZIP / PNG 文件");
    expect(zh).toContain("必填 · PNG / JPEG · 最大 2 MB");
  });
  it("tous les nouveaux messages d'erreur/aide sont traduits en fr et en", () => {
    for (const zh of [
      "请填写游戏内分享码，或上传地图 ZIP / PNG 文件（至少一项）。",
      "请选择 10 MB 以内的地图 ZIP 或 PNG 文件。",
      "地图包必须是 10 MB 以内的 ZIP 或 PNG 文件。",
      "文件不是有效的 PNG 图片。请重新导出地图。",
      "请上传地图封面图片（PNG 或 JPEG，最大 2 MB）。",
      "下载地图 PNG 文件",
    ])
      for (const locale of ["fr", "en", "ru"] as const)
        expect(translate(zh, locale), `${locale}: ${zh}`).not.toBe(zh);
  });
  it("brouillon : note d'enregistrement local rendue ; catalogue submit.mapDraft complet ×3", () => {
    expect(renderIn(h(SubmissionForm, {}), "fr")).toContain(
      "Votre brouillon est enregistré automatiquement sur cet appareil",
    );
    for (const locale of ["zh", "fr", "en"] as const) {
      const d = catalogs[locale].submit.mapDraft;
      for (const k of ["found", "resume", "restart", "note", "saved"] as const)
        expect(d[k], `${locale}.${k}`).toBeTruthy();
      expect(d.found).toContain("{date}");
      expect(d.saved).toContain("{time}");
    }
    expect(catalogs.fr.submit.mapDraft.restart).toBe("Recommencer à zéro");
  });
  it("source : brouillon purgé après envoi réussi, débounce et sauvegarde à chaque étape", () => {
    const src = readFileSync("components/submission-form.tsx", "utf8");
    const success = src.indexOf("setDone(true)");
    expect(src.lastIndexOf("clearMapDraft(browserMapDraftStorage())", success)).toBeGreaterThan(
      src.indexOf("if (!r.ok)"),
    );
    expect(src).toContain("setTimeout(writeDraft, MAP_DRAFT_DEBOUNCE_MS)");
    expect(src).toMatch(/onStep=\{\(i\) => \{[\s\S]*?stepRef\.current = i;\s*writeDraft\(\);/);
  });
});

// ---------------------------------------------------------------- 3. brouillon

class MemoryStorage {
  map = new Map<string, string>();
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

describe("m15b-3 — brouillon local (lib/map-draft)", () => {
  const NOW = Date.UTC(2026, 11, 17, 12);
  const filled = { ...emptyMapDraft, title: "Volga", description: "Défendre la rive." };

  it("aller-retour : sauvegarde puis restauration (champs + étape + date)", () => {
    const s = new MemoryStorage();
    expect(saveMapDraft(s, { ...filled, team_format: "4vs4", players: "8" }, 2, NOW)).toBe(true);
    const d = loadMapDraft(s, NOW + 1000)!;
    expect(d.step).toBe(2);
    expect(d.savedAt).toBe(NOW);
    expect(d.data.title).toBe("Volga");
    expect(d.data.team_format).toBe("4vs4");
    expect(d.data.players).toBe("8");
    expect(s.getItem(MAP_DRAFT_KEY)).not.toBeNull();
  });
  it("aucun fichier ni case d'autorisation stockés (clés inconnues ignorées)", () => {
    const raw = serializeMapDraft(
      { ...filled, cover: "data:image/png;base64,AAAA", rights: "true" } as never,
      1,
      NOW,
    );
    expect(raw).not.toContain("cover");
    expect(raw).not.toContain("rights");
    expect(Object.keys(JSON.parse(raw).data).sort()).toEqual(Object.keys(emptyMapDraft).sort());
  });
  it("formulaire vierge (auteur prérempli compris) → rien à proposer, clé effacée", () => {
    const s = new MemoryStorage();
    saveMapDraft(s, filled, 0, NOW);
    saveMapDraft(s, { ...emptyMapDraft, author: "Ada" }, 0, NOW, "Ada");
    expect(s.getItem(MAP_DRAFT_KEY)).toBeNull();
    expect(parseMapDraft(serializeMapDraft({ ...emptyMapDraft, author: "Ada" }, 0, NOW), NOW, "Ada")).toBeNull();
    // Un auteur MODIFIÉ par rapport au prérempli compte comme une saisie.
    expect(parseMapDraft(serializeMapDraft({ ...emptyMapDraft, author: "Ada Team" }, 0, NOW), NOW, "Ada")).not.toBeNull();
  });
  it("lecture défensive : JSON invalide, version inconnue, expiré, futur → ignoré et purgé", () => {
    for (const raw of [
      "{oops",
      JSON.stringify({ v: 2, savedAt: NOW, step: 0, data: filled }),
      serializeMapDraft(filled, 0, NOW - MAP_DRAFT_TTL_MS - 1),
      serializeMapDraft(filled, 0, NOW + 3600_000),
    ]) {
      const s = new MemoryStorage();
      s.setItem(MAP_DRAFT_KEY, raw);
      expect(loadMapDraft(s, NOW), raw.slice(0, 30)).toBeNull();
      expect(s.getItem(MAP_DRAFT_KEY)).toBeNull();
    }
  });
  it("valeurs bornées et catégorie hors liste ramenée au défaut", () => {
    const raw = JSON.stringify({
      v: 1,
      savedAt: NOW,
      step: -4,
      data: { ...filled, title: "x".repeat(500), category: "<script>", players: 30 },
    });
    const d = parseMapDraft(raw, NOW)!;
    expect(d.data.title).toHaveLength(60);
    expect(d.data.category).toBe("历史战役");
    expect(d.data.players).toBe("30"); // non-chaîne → défaut
    expect(d.step).toBe(0);
  });
  it("stockage indisponible (quota, mode privé, SSR) → jamais d'exception", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadMapDraft(broken, NOW)).toBeNull();
    expect(saveMapDraft(broken, filled, 0, NOW)).toBe(false);
    expect(() => clearMapDraft(broken)).not.toThrow();
    expect(loadMapDraft(null, NOW)).toBeNull();
  });
  it("purge : clearMapDraft efface la clé (appelé après envoi réussi)", () => {
    const s = new MemoryStorage();
    saveMapDraft(s, filled, 3, NOW);
    clearMapDraft(s);
    expect(loadMapDraft(s, NOW)).toBeNull();
  });
});

// ---------------------------------------------------------------- 4. fiche publique

describe("m15b-4 — fiche /maps/<slug> : image de la carte en grand", () => {
  it("figure responsive : lazy, alt descriptif localisé, lien vers la taille réelle", () => {
    const html = renderIn(h(MapImageFigure, { mapId: MAP_ID, title: "Volga" }), "fr");
    expect(html).toContain('class="map-image-figure"');
    expect(html).toContain(`href="/api/atlas/files/${MAP_ID}?type=cover"`);
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('alt="Image de la carte Volga"');
    expect(html).toContain('target="_blank"');
    expect(renderIn(h(MapImageFigure, { mapId: MAP_ID, title: "Volga" }), "en")).toContain(
      'alt="Map image of Volga"',
    );
  });
  it("placée entre la description et « Mods requis », plus de bannière sous le titre", () => {
    const page = readFileSync("app/maps/[slug]/page.tsx", "utf8");
    const description = page.indexOf('<T text={"地图玩法与使用说明"} />');
    const figure = page.indexOf("<MapImageFigure");
    const mods = page.indexOf('<T text={"所需 Mod 与加载顺序"} />');
    expect(description).toBeGreaterThan(0);
    expect(figure).toBeGreaterThan(description);
    expect(mods).toBeGreaterThan(figure);
    expect(page).not.toContain('className="public-map-cover"');
    // Badge de format d'équipe (m14) intact.
    expect(page).toContain("<TeamFormatBadge format={m.team_format} />");
  });
  it("CSS : jetons DS uniquement (filet, rayon, surface), aucune couleur en dur", () => {
    const css = readFileSync("app/pages-ds.css", "utf8");
    const start = css.indexOf(".pg-page .map-image-figure {");
    const block = css.slice(start, css.indexOf("object-fit: contain;", start));
    expect(block).toContain("var(--ds-line-strong)");
    expect(block).toContain("var(--ds-radius-md)");
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});
