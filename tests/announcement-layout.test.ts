import { describe, expect, it } from "vitest";
import { parseAnnouncementBody } from "@/lib/announcement-body";
import { layoutAnnouncement } from "@/lib/announcement-layout";

const PROD = `Vous pouvez y visionner des replays, et aussi :

   - Archives de mods
   - Archives de maps
   - Statistiques basées sur tous les replays analysés depuis le 3 janvier 2025
   - Création de mods sans écrire une seule ligne de code (en bêta)
   - Joueurs simultanés sur Steam et pics de joueurs

   L'objectif : tout centraliser sur un seul site.

   Le site est encore en bêta, des bugs et des données incomplètes sont possibles. Vos retours sont précieux, via le bouton « Suggest an improvement ».

   Un grand merci à Max et Austin, sans eux le site ne serait pas ce qu'il est.

   Et ce n'est qu'un début 🚀

   PS : n'hésitez pas à publier vos mods et vos maps sur le site !`;

describe("layoutAnnouncement", () => {
  it("annonce de production : rôles attendus, texte strictement inchangé", () => {
    const blocks = parseAnnouncementBody(PROD);
    const out = layoutAnnouncement(blocks);
    expect(out.map((b) => (b.kind === "p" ? b.role : b.kind))).toEqual([
      "lead",
      "list",
      "callout",
      "note",
      "thanks",
      "closer",
      "ps",
    ]);
    // Aucun texte modifié : même contenu que le parseur, bloc par bloc.
    expect(out.map((b) => (b.kind === "list" ? b.items : b.text))).toEqual(
      blocks.map((b) => (b.kind === "list" ? b.items : b.text)),
    );
  });
  it("rôles neutres sans liste ni gabarit", () => {
    const out = layoutAnnouncement(parseAnnouncementBody("Intro\n\nDeux\n\n" + "x".repeat(120)));
    expect(out.map((b) => (b.kind === "p" ? b.role : b.kind))).toEqual(["lead", "text", "text"]);
  });
  it("closer seulement court et sur une ligne ; merci reconnu sans faux positif", () => {
    const roles = (s: string) =>
      layoutAnnouncement(parseAnnouncementBody(s)).map((b) => (b.kind === "p" ? b.role : b.kind));
    expect(roles("A\n\n- x\n\nB\n\nThanks to all!\n\nligne 1\nligne 2")).toEqual([
      "lead",
      "list",
      "callout",
      "thanks",
      "note",
    ]);
    expect(roles("A\n\n- x\n\nB\n\nMercier est là, longtemps, très longtemps, vraiment très très longtemps oui")).toEqual(
      ["lead", "list", "callout", "closer"],
    );
    expect(roles("A\n\n- x\n\nB\n\nRemerciements différés\nsur deux lignes")).toEqual([
      "lead",
      "list",
      "callout",
      "note",
    ]);
    expect(layoutAnnouncement([])).toEqual([]);
  });
});
