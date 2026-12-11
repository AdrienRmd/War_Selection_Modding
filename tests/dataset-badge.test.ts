import { describe, expect, it } from "vitest";
import { datasetBadgeState, datasetVerifiedAt } from "@/components/dataset-badge";

// Mission finitions 08/11 — état initial NEUTRE du badge version dataset :
// « Lecture de la version du jeu de données… » restait figé sur les pages où
// le manifeste /wus-data ne répond jamais. Le badge doit rester masqué tant
// qu'il n'y a pas de donnée : uniquement version réelle ou erreur discrète.
describe("datasetBadgeState — badge version neutre tant que pas de donnée", () => {
  it("état initial (manifeste non chargé, pas d'erreur) → masqué", () => {
    expect(datasetBadgeState(null, false)).toBe("hidden");
  });

  it("manifeste chargé → version affichée", () => {
    expect(datasetBadgeState({ publishedAt: "2026-11-01T02:02:24Z" }, false)).toBe("version");
  });

  it("manifeste sans publishedAt reste une donnée → version (formatage en repli)", () => {
    expect(datasetBadgeState({ publishedAt: undefined }, false)).toBe("version");
  });

  it("échec du manifeste → erreur discrète, jamais d'attente figée", () => {
    expect(datasetBadgeState(null, true)).toBe("error");
    expect(datasetBadgeState({ publishedAt: "2026-11-01T02:02:24Z" }, true)).toBe("error");
  });
});

// Mission A fraîcheur (11/12) : « dernière vérification » quotidienne sur
// /modding. La date du run nocturne ne s'affiche QUE si le dernier run a
// réussi (status ok) — un run en échec ne vérifie rien, jamais de fraîcheur
// maquillée.
describe("datasetVerifiedAt — vérification nocturne honnête", () => {
  it("run OK avec lastRunAt → date renvoyée", () => {
    expect(datasetVerifiedAt({ status: "ok", lastRunAt: "2026-12-11T02:02:44Z" })).toBe(
      "2026-12-11T02:02:44Z",
    );
  });

  it("run en échec → null (pas de vérification affichable)", () => {
    expect(datasetVerifiedAt({ status: "failed", lastRunAt: "2026-12-11T02:02:44Z" })).toBeNull();
  });

  it("lastRunAt absent, vide ou non string → null", () => {
    expect(datasetVerifiedAt({ status: "ok" })).toBeNull();
    expect(datasetVerifiedAt({ status: "ok", lastRunAt: "" })).toBeNull();
    expect(datasetVerifiedAt({ status: "ok", lastRunAt: 42 })).toBeNull();
  });

  it("payload non objet (404 HTML, texte, null) → null", () => {
    expect(datasetVerifiedAt(null)).toBeNull();
    expect(datasetVerifiedAt("not json")).toBeNull();
    expect(datasetVerifiedAt(undefined)).toBeNull();
  });
});
