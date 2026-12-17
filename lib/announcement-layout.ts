// Présentation d'une annonce (m23-annonce, 17/12/2026) — logique PURE,
// testée (tests/announcement-layout.test.ts). Ne touche NI au texte NI au
// découpage (lib/announcement-body) : attribue seulement un RÔLE visuel à
// chaque paragraphe, d'après sa position dans le corps. Une annonce qui ne
// suit pas ce gabarit retombe sur des rôles neutres (« text »).
//
// Rôles des paragraphes :
//   - lead    : premier bloc du corps (accroche, centrée) ;
//   - callout : paragraphe qui suit immédiatement une liste (encadré à liseré) ;
//   - closer  : dernier paragraphe (hors PS), court et sur une ligne (mis en valeur) ;
//   - thanks  : remerciements (« merci », « thanks »…) → ligne signature ;
//   - note    : autre paragraphe placé après une liste (note discrète) ;
//   - text    : tout le reste.
import type { AnnouncementBlock } from "./announcement-body";

export type AnnouncementParagraphRole = "lead" | "callout" | "closer" | "thanks" | "note" | "text";

export type AnnouncementLayoutBlock =
  | { kind: "p"; role: AnnouncementParagraphRole; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "ps"; text: string };

const THANKS = /(^|[^\p{L}])(merci|thanks?|thank you|gracias|danke|спасибо)(?![\p{L}])|谢谢|感谢/iu;
const CLOSER_MAX = 80;

export function layoutAnnouncement(blocks: AnnouncementBlock[]): AnnouncementLayoutBlock[] {
  let lastP = -1;
  for (let i = 0; i < blocks.length; i++) if (blocks[i].kind === "p") lastP = i;
  let seenList = false;
  return blocks.map((b, i): AnnouncementLayoutBlock => {
    if (b.kind === "list") {
      seenList = true;
      return { kind: "list", items: b.items };
    }
    if (b.kind === "ps") return { kind: "ps", text: b.text };
    const prev = blocks[i - 1];
    let role: AnnouncementParagraphRole;
    if (i === 0) role = "lead";
    else if (prev?.kind === "list") role = "callout";
    else if (i === lastP && b.text.length <= CLOSER_MAX && !b.text.includes("\n")) role = "closer";
    else if (THANKS.test(b.text)) role = "thanks";
    else role = seenList ? "note" : "text";
    return { kind: "p", role, text: b.text };
  });
}
