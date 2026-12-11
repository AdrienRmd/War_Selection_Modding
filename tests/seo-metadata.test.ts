import { describe, expect, it, vi } from "vitest";

// SEO 11/12 (lane-seo) : og:site_name/og:type présents sur toutes les pages
// du registre, et le layout racine n'impose plus le canonical de l'accueil
// aux pages sans metadata propre (404, redirections).

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "atlas_locale" ? { value: "en" } : undefined),
  }),
  headers: async () => new Headers(),
}));

vi.mock("cloudflare:workers", () => ({ env: {} }));

const ORIGIN = "https://stats.warselection.fr";

type OG = { url?: string; siteName?: string; type?: string; images?: { url: string }[] };

describe("pageMetadata — Open Graph complet", () => {
  it.each(["replay", "players", "maps", "methodology"] as const)(
    "%s : canonical propre + og:site_name / og:type / og:image absolue",
    async (key) => {
      const { pageMetadata } = await import("@/lib/page-metadata");
      const { pageRoutes } = await import("@/lib/page-titles");
      const meta = await pageMetadata(key);
      const og = meta.openGraph as OG;
      const path = pageRoutes[key].canonical;
      expect(meta.alternates?.canonical).toBe(`${ORIGIN}${path}`);
      expect(og.url).toBe(`${ORIGIN}${path}`);
      expect(og.siteName).toBe("WS ATLAS");
      expect(og.type).toBe("website");
      expect(og.images?.[0]?.url).toBe(`${ORIGIN}/og-cover.jpg`);
    },
  );
});

describe("layout racine — pas de canonical hérité", () => {
  it("ni alternates.canonical ni og:url au niveau layout, metadataBase absolue", async () => {
    const { generateMetadata } = await import("@/app/layout");
    const meta = await generateMetadata();
    const og = meta.openGraph as OG;
    expect(meta.alternates).toBeUndefined();
    expect(og.url).toBeUndefined();
    expect(og.siteName).toBe("WS ATLAS");
    expect(String(meta.metadataBase)).toBe(`${ORIGIN}/`);
  });

  it("l'accueil garde son canonical (posé par app/page.tsx)", async () => {
    const { generateMetadata } = await import("@/app/page");
    const meta = await generateMetadata();
    expect(meta.alternates?.canonical).toBe(ORIGIN + "/");
  });
});
