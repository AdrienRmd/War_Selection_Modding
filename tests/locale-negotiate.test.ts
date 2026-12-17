import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LOCALE, negotiateLocale, tagToLocale } from "@/lib/locale-negotiate";

// Refonte M4 (05/12/2026) : l'anglais est la langue d'affichage par défaut
// du site (ex-D2 : fr). Sans cookie atlas_locale, la locale se négocie depuis
// Accept-Language : fr → fr, en → en, zh/cn → zh ; navigateur sans préférence
// claire (langues non soutenues, « * », en-tête absent) → en.

describe("tagToLocale", () => {
  it("mappe les variantes régionales et les séparateurs", () => {
    expect(tagToLocale("fr")).toBe("fr");
    expect(tagToLocale("fr-CA")).toBe("fr");
    expect(tagToLocale("FR_be")).toBe("fr");
    expect(tagToLocale("en")).toBe("en");
    expect(tagToLocale("en-US")).toBe("en");
    expect(tagToLocale("zh")).toBe("zh");
    expect(tagToLocale("zh-CN")).toBe("zh");
    expect(tagToLocale("zh-Hant-TW")).toBe("zh");
    expect(tagToLocale("CN")).toBe("zh");
    expect(tagToLocale("ru")).toBe("ru");
    expect(tagToLocale("ru-RU")).toBe("ru");
  });

  it("ignore les langues non soutenues", () => {
    expect(tagToLocale("de")).toBeUndefined();
    expect(tagToLocale("es-ES")).toBeUndefined();
    expect(tagToLocale("ja")).toBeUndefined();
    expect(tagToLocale("*")).toBeUndefined();
    expect(tagToLocale("")).toBeUndefined();
  });
});

describe("negotiateLocale — défaut EN (refonte M4, ex-D2 fr)", () => {
  it("retourne en sans en-tête ou en-tête vide", () => {
    expect(DEFAULT_LOCALE).toBe("en");
    expect(negotiateLocale(null)).toBe("en");
    expect(negotiateLocale(undefined)).toBe("en");
    expect(negotiateLocale("")).toBe("en");
  });

  it("retourne fr pour un navigateur francophone", () => {
    expect(negotiateLocale("fr-FR,fr;q=0.9,en;q=0.8")).toBe("fr");
    expect(negotiateLocale("fr-CA")).toBe("fr");
  });

  it("retourne zh pour un navigateur chinois, même sans cookie", () => {
    expect(negotiateLocale("zh-CN,zh;q=0.9,en;q=0.8")).toBe("zh");
    expect(negotiateLocale("zh")).toBe("zh");
    expect(negotiateLocale("cn")).toBe("zh");
  });

  it("retourne en pour un navigateur anglais explicite", () => {
    expect(negotiateLocale("en-US,en;q=0.9")).toBe("en");
    expect(negotiateLocale("en-GB")).toBe("en");
  });

  it("retourne en pour un navigateur sans préférence claire (refonte M4)", () => {
    expect(negotiateLocale("de-DE,de;q=0.9")).toBe("en");
    expect(negotiateLocale("ja-JP")).toBe("en");
    expect(negotiateLocale("*")).toBe("en");
  });

  it("une préférence EN explicite (même à faible q) vaut EN", () => {
    expect(negotiateLocale("de-DE,de;q=0.9,en-US;q=0.4")).toBe("en");
    expect(negotiateLocale("de;q=1.0,en;q=0.5")).toBe("en");
  });

  it("respecte l'ordre de préférence q", () => {
    expect(negotiateLocale("en;q=0.3,zh-CN;q=0.8")).toBe("zh");
    expect(negotiateLocale("de;q=1.0,en;q=0.5")).toBe("en");
    expect(negotiateLocale("fr;q=0.4,en;q=0.9,zh;q=0.2")).toBe("en");
  });

  it("tolère les q à zéro et les formats dégradés", () => {
    expect(negotiateLocale("de;q=1.0,en;q=0")).toBe("en");
    expect(negotiateLocale("garbage")).toBe("en");
    expect(negotiateLocale("fr-FR;q=notanumber,en")).toBe("fr");
    expect(negotiateLocale("  zh-CN ; q=0.9 ")).toBe("zh");
  });
});

// requestLocale (lib/page-metadata) réutilise exactement cette négociation :
// cookie > Accept-Language > fr. On vérifie la priorité complète en mockant
// next/headers, sans démarrer de serveur.
const mocks = vi.hoisted(() => ({
  cookieValue: undefined as string | undefined | null,
  headerValue: null as string | null | undefined,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "atlas_locale" ? { value: mocks.cookieValue } : undefined) }),
  headers: async () => ({ get: (name: string) => (name === "accept-language" ? mocks.headerValue : null) }),
}));

describe("requestLocale — priorité cookie > Accept-Language > fr", () => {
  beforeEach(() => {
    mocks.cookieValue = undefined;
    mocks.headerValue = undefined;
  });

  it("le cookie atlas_locale gagne sur l'en-tête navigateur", async () => {
    const { requestLocale } = await import("@/lib/page-metadata");
    mocks.cookieValue = "en";
    mocks.headerValue = "zh-CN,zh;q=0.9";
    expect(await requestLocale()).toBe("en");
    mocks.cookieValue = "zh";
    mocks.headerValue = "fr-FR,fr;q=0.9";
    expect(await requestLocale()).toBe("zh");
    mocks.cookieValue = "ru";
    mocks.headerValue = "en-US,en;q=0.9";
    expect(await requestLocale()).toBe("ru");
  });

  it("sans cookie : Accept-Language décide", async () => {
    const { requestLocale } = await import("@/lib/page-metadata");
    mocks.headerValue = "zh-CN,zh;q=0.9,en;q=0.8";
    expect(await requestLocale()).toBe("zh");
    mocks.headerValue = "en-US,en;q=0.9";
    expect(await requestLocale()).toBe("en");
    mocks.headerValue = "fr-FR,fr;q=0.9";
    expect(await requestLocale()).toBe("fr");
    mocks.headerValue = "ru-RU,ru;q=0.9,en;q=0.8";
    expect(await requestLocale()).toBe("ru");
  });

  it("sans cookie ni en-tête clair : en (refonte M4), SSR inclus", async () => {
    const { requestLocale } = await import("@/lib/page-metadata");
    expect(await requestLocale()).toBe("en");
    mocks.headerValue = "de-DE,de;q=0.9";
    expect(await requestLocale()).toBe("en");
    mocks.headerValue = "*";
    expect(await requestLocale()).toBe("en");
  });

  it("ignore un cookie invalide et retombe sur la négociation", async () => {
    const { requestLocale } = await import("@/lib/page-metadata");
    mocks.cookieValue = "de";
    mocks.headerValue = "zh-CN";
    expect(await requestLocale()).toBe("zh");
  });
});
