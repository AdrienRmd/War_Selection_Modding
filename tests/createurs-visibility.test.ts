import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Anomalies votes & créateurs (12/12/2026) — page /createurs.
//  2 — un créateur PUBLIÉ sans aucun contenu (jsuismort : 0 carte, 0 mod)
//      était filtré de l'annuaire (app/createurs/page.tsx, filtre « ≥ 1
//      carte ou mod ») alors que l'admin l'affichait « Publié ». Désormais
//      tous les publiés sont listés, sans contenu en fin du classement.

const { creatorsStub, localeStub } = vi.hoisted(() => ({
  creatorsStub: vi.fn(),
  localeStub: vi.fn(async () => "fr"),
}));
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser: vi.fn(async () => null) }));
vi.mock("@/components/atlas-shell", () => ({
  AtlasHeader: () => null,
  AtlasFooter: () => null,
}));
vi.mock("@/components/motion", () => ({
  Reveal: ({ children }: { children?: ReactElement }) => children ?? null,
  Tilt: ({ children, className }: { children?: ReactElement; className?: string }) =>
    h("div", { className }, children),
}));
vi.mock("@/lib/page-metadata", async (orig) => ({
  ...(await orig<typeof import("@/lib/page-metadata")>()),
  requestLocale: localeStub,
}));
vi.mock("@/lib/creators-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/creators-server")>()),
  listPublishedCreators: creatorsStub,
}));

import { LocaleProvider } from "@/components/i18n";
import CreatorsPage from "@/app/createurs/page";
import type { CreatorCard } from "@/lib/creators-server";
import type { Locale } from "@/lib/i18n";

const card = (over: Partial<CreatorCard>): CreatorCard => ({
  id: "x",
  name: "x",
  role: "",
  bio: "",
  has_photo: false,
  links: [],
  mapsCount: 0,
  modsCount: 0,
  featuredRank: null,
  votes: 0,
  voted: false,
  createdAt: "2026-12-01",
  mine: false,
  ...over,
});

// Base prod constatée en lecture seule (12/12/2026) : deux publiés,
// featured_rank NULL pour les deux ; maxyfr 1 vote + 1 carte, jsuismort rien.
const MAXYFR = card({ id: "c-max", name: "maxyfr", mapsCount: 1, votes: 1 });
const JSUISMORT = card({ id: "c-js", name: "jsuismort" });

async function renderPage(locale: Locale = "fr", sort?: string) {
  localeStub.mockResolvedValue(locale);
  const el = await CreatorsPage({ searchParams: Promise.resolve(sort ? { sort } : {}) });
  return render(h(LocaleProvider, { initial: locale, children: el }));
}

beforeEach(() => {
  creatorsStub.mockReset();
  creatorsStub.mockResolvedValue([JSUISMORT, MAXYFR]);
});

describe("anomalie 2 — tous les créateurs publiés apparaissent sur /createurs", () => {
  it("un publié sans contenu est listé, en fin du classement par votes", async () => {
    const html = await renderPage();
    expect(html).toContain("jsuismort");
    expect(html).toContain("maxyfr");
    expect(html.indexOf("maxyfr")).toBeLessThan(html.indexOf("jsuismort"));
    // Lien profil + vote présents pour le créateur sans contenu.
    expect(html).toContain('href="/createurs/c-js"');
  });

  it("FR : « 0 carte · 0 mod » au singulier ; EN : « 0 maps »", async () => {
    const fr = await renderPage("fr");
    expect(fr).toContain("0 carte<");
    expect(fr).toContain("0 mod<");
    expect(fr).not.toContain("0 cartes");
    const en = await renderPage("en");
    expect(en).toMatch(/>0 maps</);
  });

  it("hero : compte les 2 créateurs publiés", async () => {
    const html = await renderPage("fr");
    expect(html).toContain("2 créateurs");
  });

  it("tri « Plus de cartes » : le créateur sans contenu reste en fin", async () => {
    creatorsStub.mockResolvedValue([JSUISMORT, card({ id: "c-z", name: "zed", votes: 3 }), MAXYFR]);
    const html = await renderPage("fr", "maps");
    expect(html.indexOf("maxyfr")).toBeLessThan(html.indexOf("jsuismort"));
  });

  it("aucun publié → état vide inchangé", async () => {
    creatorsStub.mockResolvedValue([]);
    const html = await renderPage("fr");
    expect(html).toContain("Aucun profil de créateur public");
  });
});

//  3 — « Mettre à la une » proposé pour maxyfr alors qu'il paraît en tête :
//      featured_rank = NULL en base (il n'est PAS à la une), il est 1er du
//      classement PAR VOTES. Persistance du PATCH déjà prouvée sur SQLite
//      réel (tests/votes.test.ts « feature → rang suivant… ») : la cause est
//      visuelle. Correctif : badge « À la une » explicite sur les cartes du
//      bloc featured, absent du classement par votes ; lead « indépendante
//      des votes » en FR/EN/ZH.
describe("anomalie 3 — « À la une » sans ambiguïté avec le classement par votes", () => {
  const BADGE = 'class="featured-badge"';

  it("maxyfr 1er par votes, NON à la une : aucun badge, pas de bloc featured", async () => {
    const html = await renderPage("fr");
    expect(html).not.toContain(BADGE);
    expect(html).not.toContain('id="creators-featured"');
    expect(html).not.toContain("is-featured");
  });

  it("créateur à la une : badge sur SA carte uniquement, dans le bloc featured", async () => {
    creatorsStub.mockResolvedValue([
      card({ id: "c-js", name: "jsuismort", featuredRank: 1 }),
      MAXYFR,
    ]);
    const html = await renderPage("fr");
    expect(html.split(BADGE).length - 1).toBe(1);
    const featured = html.slice(html.indexOf('id="creators-featured"'), html.indexOf('id="creators-community"'));
    expect(featured).toContain(BADGE);
    expect(featured).toContain("jsuismort");
    expect(featured).toContain("À la une");
    expect(featured).toContain("indépendante des votes");
    const community = html.slice(html.indexOf('id="creators-community"'));
    expect(community).toContain("maxyfr");
    expect(community).not.toContain(BADGE);
  });

  it.each([
    ["en", "Featured", "independent of votes"],
    ["zh", "精选", "与投票排名无关"],
  ] as const)("%s : badge et lead localisés", async (locale, badge, lead) => {
    creatorsStub.mockResolvedValue([card({ id: "c-js", name: "jsuismort", featuredRank: 1 })]);
    const html = await renderPage(locale);
    expect(html).toContain(BADGE);
    expect(html).toContain(badge);
    expect(html).toContain(lead);
  });

  it("FeaturedControl : PATCH keepalive (survit à une navigation immédiate)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("components/featured-control.tsx", "utf8");
    expect(src).toMatch(/method: "PATCH",[\s\S]{0,300}keepalive: true/);
  });
});
