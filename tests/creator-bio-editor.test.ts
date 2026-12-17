import { describe, expect, it, vi } from "vitest";
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser: async () => null }));
import { BIO_MAX, bioErrorKey, bioLength } from "@/components/creator-bio-editor";
import { CREATOR_BIO_MAX } from "@/lib/creators-server";
import { translateKey } from "@/lib/i18n/catalog";

// m12-ui (17/12/2026) — « Ma présentation » : contrat client de
// PATCH /api/creators/me (erreurs rendues par le catalogue, jamais en brut).
describe("éditeur de bio créateur", () => {
  it("limite client = CREATOR_BIO_MAX serveur", () => {
    expect(BIO_MAX).toBe(CREATOR_BIO_MAX);
  });

  it("statuts HTTP → clés catalogue", () => {
    expect(bioErrorKey(401)).toBe("creations.bio.errors.signIn");
    expect(bioErrorKey(413)).toBe("creations.bio.errors.tooLong");
    expect(bioErrorKey(400)).toBe("creations.bio.errors.tooLong");
    expect(bioErrorKey(429)).toBe("creations.bio.errors.rateLimited");
    for (const s of [403, 404, 500, 503])
      expect(bioErrorKey(s)).toBe("creations.bio.errors.generic");
  });

  it("compteur en points de code (emoji = 1)", () => {
    expect(bioLength("")).toBe(0);
    expect(bioLength("abc")).toBe(3);
    expect(bioLength("指挥官🙂")).toBe(4);
  });

  it("libellés présents et interpolés dans les 3 locales", () => {
    for (const loc of ["zh", "fr", "en"] as const) {
      expect(translateKey(loc, "creations.bio.count", { n: 12, max: BIO_MAX })).toBe("12 / 500");
      expect(translateKey(loc, "creations.bio.errors.tooLong", { max: BIO_MAX })).toContain("500");
      expect(translateKey(loc, "creations.page.title")).not.toBe("");
      expect(translateKey(loc, "admin.desk.history.processedOn", { date: "X" })).toContain("X");
    }
    expect(translateKey("zh", "creations.page.title")).toBe("我的创作");
    expect(translateKey("fr", "creations.page.title")).toBe("Mes créations");
  });
});
