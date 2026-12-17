import { describe, expect, it } from "vitest";
import { parseAnnouncementBody } from "@/lib/announcement-body";

describe("parseAnnouncementBody", () => {
  it("découpe l'annonce de production (paragraphes, puces, PS)", () => {
    const body = `Vous pouvez y visionner des replays, et aussi :

   - Archives de mods
   - Archives de maps
   - Statistiques basées sur tous les replays

   L'objectif : tout centraliser sur un seul site.

   Et ce n'est qu'un début 🚀

   PS : n'hésitez pas à publier vos mods et vos maps sur le site !`;
    expect(parseAnnouncementBody(body)).toEqual([
      { kind: "p", text: "Vous pouvez y visionner des replays, et aussi :" },
      {
        kind: "list",
        items: ["Archives de mods", "Archives de maps", "Statistiques basées sur tous les replays"],
      },
      { kind: "p", text: "L'objectif : tout centraliser sur un seul site." },
      { kind: "p", text: "Et ce n'est qu'un début 🚀" },
      { kind: "ps", text: "n'hésitez pas à publier vos mods et vos maps sur le site !" },
    ]);
  });
  it("garde les retours à la ligne d'un paragraphe et fusionne les puces séparées par une ligne vide", () => {
    expect(parseAnnouncementBody("Ligne 1\nLigne 2\n\n• a\n\n* b\n– c")).toEqual([
      { kind: "p", text: "Ligne 1\nLigne 2" },
      { kind: "list", items: ["a", "b", "c"] },
    ]);
  });
  it("reconnaît les variantes de post-scriptum sans faux positif", () => {
    expect(parseAnnouncementBody("P.S. merci")).toEqual([{ kind: "ps", text: "merci" }]);
    expect(parseAnnouncementBody("P.-S. : merci")).toEqual([{ kind: "ps", text: "merci" }]);
    expect(parseAnnouncementBody("PS : ligne 1\nligne 2")).toEqual([
      { kind: "ps", text: "ligne 1\nligne 2" },
    ]);
    expect(parseAnnouncementBody("PSG a gagné")).toEqual([{ kind: "p", text: "PSG a gagné" }]);
    expect(parseAnnouncementBody("-5 % sur tout")).toEqual([{ kind: "p", text: "-5 % sur tout" }]);
  });
  it("texte vide ou HTML : rendu en texte brut", () => {
    expect(parseAnnouncementBody("  \n\n ")).toEqual([]);
    expect(parseAnnouncementBody("<b>x</b>")).toEqual([{ kind: "p", text: "<b>x</b>" }]);
  });
});
