// Mise en forme d'une annonce (0029) — logique PURE, testée
// (tests/announcement-body.test.ts). Le texte reste du TEXTE BRUT saisi
// dans l'admin : on se contente de le découper en blocs typés pour une
// présentation hiérarchisée (paragraphes, listes à puces, post-scriptum),
// rendus par React (échappement natif, jamais de HTML injecté).
//
// Règles :
//   - paragraphes séparés par une ou plusieurs lignes vides ;
//   - ligne commençant par « - », « * », « • », « – » ou « — » suivi d'un
//     espace = puce ; puces consécutives (lignes vides tolérées entre elles)
//     = une seule liste ;
//   - paragraphe commençant par « PS », « P.S. », « P.-S. » (suivi de « : »,
//     « . », « - » ou d'un espace) = post-scriptum, préfixe retiré.

export type AnnouncementBlock =
  { kind: "p"; text: string } | { kind: "list"; items: string[] } | { kind: "ps"; text: string };

const BULLET = /^\s*(?:[-*•–—])\s+(.*)$/;
const PS = /^\s*P\.?\s*-?\s*S\.?\s*(?:[:.\-–—]\s*|\s+)([\s\S]*)$/i;

export function parseAnnouncementBody(body: string): AnnouncementBlock[] {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const blocks: AnnouncementBlock[] = [];
  let para: string[] = [];

  const flushPara = () => {
    if (para.length === 0) return;
    const text = para.join("\n");
    para = [];
    const ps = PS.exec(text);
    if (ps && ps[1].trim() !== "") blocks.push({ kind: "ps", text: ps[1].trim() });
    else blocks.push({ kind: "p", text });
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (line === "") {
      flushPara();
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet && bullet[1].trim() !== "") {
      flushPara();
      const last = blocks[blocks.length - 1];
      if (last && last.kind === "list") last.items.push(bullet[1].trim());
      else blocks.push({ kind: "list", items: [bullet[1].trim()] });
      continue;
    }
    para.push(line);
  }
  flushPara();
  return blocks;
}
