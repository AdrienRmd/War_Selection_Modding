import { describe, expect, it } from "vitest";
import {
  PROGRESSIVE_STEP,
  nextBatchSize,
  progressiveFor,
  showMore,
  type ProgressiveState,
} from "@/lib/progressive-limit";
import { translate } from "@/lib/i18n";

describe("pagination progressive /units & /researches", () => {
  it("démarre à 20 et avance par lots de 20", () => {
    expect(PROGRESSIVE_STEP).toBe(20);
    let state: ProgressiveState = { key: "all\u0000", limit: PROGRESSIVE_STEP };
    state = showMore(state, 453);
    expect(state.limit).toBe(40);
    state = showMore(state, 453);
    expect(state.limit).toBe(60);
  });

  it("plafonne au total et masque le bouton quand tout est affiché", () => {
    let state: ProgressiveState = { key: "k", limit: 140 };
    expect(nextBatchSize(state.limit, 156)).toBe(16);
    state = showMore(state, 156);
    expect(state.limit).toBe(156);
    expect(nextBatchSize(state.limit, 156)).toBe(0);
    // Clic tardif (double tap) : aucun dépassement.
    expect(showMore(state, 156).limit).toBe(156);
  });

  it("revient à 20 quand la clé de filtre change (recherche, catégorie)", () => {
    const deep: ProgressiveState = { key: "all\u0000", limit: 100 };
    expect(progressiveFor(deep, "all\u0000")).toBe(deep);
    expect(progressiveFor(deep, "all\u0000tig")).toEqual({ key: "all\u0000tig", limit: 20 });
    expect(progressiveFor(deep, "age-2\u0000")).toEqual({ key: "age-2\u0000", limit: 20 });
    // « + 20 » après un changement de filtre part de la nouvelle base.
    const next = showMore(progressiveFor(deep, "age-2\u0000"), 90);
    expect(next).toEqual({ key: "age-2\u0000", limit: 40 });
  });

  it("lot partiel : le libellé annonce le nombre réel restant", () => {
    expect(nextBatchSize(20, 33)).toBe(13);
    expect(nextBatchSize(20, 20)).toBe(0);
    expect(nextBatchSize(20, 7)).toBe(0);
  });

  it("libellés du bouton et du compteur traduits en/fr/zh", () => {
    expect(translate("再显示 20 个单位", "en")).toBe("Show 20 more units");
    expect(translate("再显示 20 个单位", "fr")).toBe("Afficher 20 unités de plus");
    expect(translate("再显示 20 个单位", "zh")).toBe("再显示 20 个单位");
    expect(translate("再显示 16 项研究", "en")).toBe("Show 16 more researches");
    expect(translate("再显示 16 项研究", "fr")).toBe("Afficher 16 recherches de plus");
    expect(translate("已显示 40 项，共 453 项", "en")).toBe("Showing 40 of 453");
    expect(translate("已显示 40 项，共 453 项", "fr")).toBe("40 sur 453 affichées");
    expect(translate("已显示 40 项，共 453 项", "zh")).toBe("已显示 40 项，共 453 项");
  });
});
