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
