import { describe, expect, it } from "vitest";
import {
  creatorModKind,
  creatorModRef,
  creatorModSummary,
  creatorModTitle,
  formatModDate,
} from "@/lib/creator-mods";

const full = {
  id: "mod-eco",
  body: JSON.stringify({
    title: "经济",
    title_en: "Economy",
    title_fr: "Économie",
    summary: "资源平衡",
    summary_en: "Resource balance",
    summary_fr: "",
    kind: "gameplay",
    game_version: "  1.4.2  ",
  }),
  kind_custom: "ignored",
  updated_at: "2026-12-10T08:00:00Z",
};

describe("creatorModRef", () => {
  it("extrait titre, résumé, type, version et date depuis la ligne", () => {
    const m = creatorModRef(full);
    expect(m).toMatchObject({
      id: "mod-eco",
      title: "经济",
      titleEn: "Economy",
      titleFr: "Économie",
      summaryEn: "Resource balance",
      kind: "gameplay",
      kindCustom: "", // seulement pour kind = other
      gameVersion: "1.4.2",
      updatedAt: "2026-12-10T08:00:00Z",
    });
  });

  it("body corrompu ou minimal : repli sur l'id, jamais d'exception", () => {
    expect(creatorModRef({ id: "x", body: "{oops" })).toMatchObject({ title: "x", summary: "", kind: "", updatedAt: "" });
    // Cas réel du profil d'Adrien : titre seul, aucune autre donnée.
    const m = creatorModRef({ id: "m1", body: JSON.stringify({ title: "Economie" }) });
    expect(creatorModTitle(m, "fr")).toBe("Economie");
    expect(creatorModSummary(m, "fr")).toBe("");
    expect(creatorModKind(m, "fr")).toBe("");
  });

  it("tronque les champs longs sans casser un caractère multi-octet", () => {
    const m = creatorModRef({ id: "l", body: JSON.stringify({ title: "坦".repeat(200) }) });
    expect(Array.from(m.title)).toHaveLength(80);
    expect(m.title.endsWith("…")).toBe(true);
  });
});

describe("présentation localisée", () => {
  const m = creatorModRef(full);
  it("titre : FR explicite en français, EN en anglais, origine en chinois", () => {
    expect(creatorModTitle(m, "fr")).toBe("Économie");
    expect(creatorModTitle(m, "en")).toBe("Economy");
    expect(creatorModTitle(m, "zh")).toBe("经济");
  });
  it("résumé : repli EN en français quand l'origine est chinoise", () => {
    expect(creatorModSummary(m, "fr")).toBe("Resource balance");
    expect(creatorModSummary(m, "zh")).toBe("资源平衡");
  });
  it("type : connu traduit, libre tel quel", () => {
    expect(creatorModKind(m, "en")).toBe("Gameplay");
    expect(creatorModKind(m, "zh")).toBe("玩法 Mod");
    const other = creatorModRef({ id: "o", body: JSON.stringify({ kind: "other" }), kind_custom: "Économie" });
    expect(creatorModKind(other, "en")).toBe("Économie");
  });
  it("date : courte localisée, vide si invalide", () => {
    expect(formatModDate("2026-12-10T08:00:00Z", "fr")).toMatch(/10 déc\.? 2026/);
    expect(formatModDate("nope", "fr")).toBe("");
    expect(formatModDate("", "en")).toBe("");
  });
});
