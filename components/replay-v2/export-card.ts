/** Carte joueur exportable en PNG (mission M3) — SVG construit en chaîne
 *  (pur, testable), puis rastérisé par un <canvas> natif : aucune
 *  bibliothèque. Les couleurs sont passées explicitement (lues sur les
 *  jetons --ds-* au moment de l'export) : un SVG chargé en <img> n'a pas
 *  accès aux variables CSS de la page. Polices : piles système (une image
 *  SVG isolée ne charge pas les webfonts). */

export interface CardPalette {
  bg: string;
  surface: string;
  line: string;
  ink: string;
  inkStrong: string;
  inkMuted: string;
  amber: string;
  team: string;
  ghost: string;
  grade: string;
}

export interface CardData {
  name: string;
  team: string;
  result: string;
  grade: string | null;
  score: string | null;
  scoreLabel: string;
  potm: string | null;
  axes: Array<{ label: string; value: number | null; ghost: number | null }>;
  exploits: Array<{ value: string; metric: string; rank: string }>;
  footer: string;
  code: string;
  eyebrow: string;
}

export const CARD_W = 1200;
export const CARD_H = 630;

export function escapeXml(s: string): string {
  return s.replace(
    /[<>&"']/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c] as string,
  );
}

const SANS =
  "Geist, 'Segoe UI', system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif";
const MONO = "'Geist Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace";

function clip(s: string, max: number): string {
  return [...s].length > max ? `${[...s].slice(0, max - 1).join("")}…` : s;
}

export function buildCardSvg(d: CardData, c: CardPalette): string {
  const cx = 860;
  const cy = 300;
  const R = 170;
  const n = d.axes.length || 1;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const p = (i: number, v: number) =>
    `${(cx + Math.cos(ang(i)) * R * (v / 100)).toFixed(1)},${(cy + Math.sin(ang(i)) * R * (v / 100)).toFixed(1)}`;
  const rings = [25, 50, 75, 100]
    .map(
      (r) =>
        `<polygon points="${d.axes.map((_, i) => p(i, r)).join(" ")}" fill="none" stroke="${c.line}" stroke-width="1"/>`,
    )
    .join("");
  const spokes = d.axes
    .map((a, i) => {
      const [lx, ly] = p(i, 122).split(",").map(Number);
      const anchor = Math.abs(lx - cx) < 4 ? "middle" : lx > cx ? "start" : "end";
      return `<line x1="${cx}" y1="${cy}" x2="${p(i, 100).split(",")[0]}" y2="${p(i, 100).split(",")[1]}" stroke="${c.line}"/><text x="${lx}" y="${ly}" dy="0.35em" text-anchor="${anchor}" font-family="${SANS}" font-size="17" fill="${c.inkMuted}">${escapeXml(a.label)}</text>`;
    })
    .join("");
  const ghost = d.axes.some((a) => a.ghost !== null)
    ? `<polygon points="${d.axes.map((a, i) => p(i, a.ghost ?? 0)).join(" ")}" fill="none" stroke="${c.ghost}" stroke-width="2" stroke-dasharray="6 5"/>`
    : "";
  const me = `<polygon points="${d.axes.map((a, i) => p(i, a.value ?? 0)).join(" ")}" fill="${c.team}" fill-opacity="0.22" stroke="${c.team}" stroke-width="3" stroke-linejoin="round"/>`;
  const dots = d.axes
    .map((a, i) =>
      a.value === null
        ? ""
        : `<circle cx="${p(i, a.value).split(",")[0]}" cy="${p(i, a.value).split(",")[1]}" r="5" fill="${c.team}"/>`,
    )
    .join("");
  const exploits = d.exploits
    .slice(0, 3)
    .map(
      (e, i) =>
        `<g transform="translate(64 ${404 + i * 64})"><rect x="0" y="0" width="4" height="48" rx="2" fill="${c.amber}"/><text x="20" y="22" font-family="${MONO}" font-size="26" font-weight="600" fill="${c.inkStrong}">${escapeXml(e.value)}</text><text x="20" y="44" font-family="${SANS}" font-size="16" fill="${c.inkMuted}">${escapeXml(clip(`${e.metric} · ${e.rank}`, 58))}</text></g>`,
    )
    .join("");
  const potm = d.potm
    ? `<rect x="0" y="0" width="${CARD_W}" height="${CARD_H}" fill="none" stroke="${c.amber}" stroke-width="6"/><g transform="translate(64 40)"><rect width="${16 + d.potm.length * 10.5}" height="30" rx="15" fill="${c.amber}"/><text x="${(16 + d.potm.length * 10.5) / 2}" y="20" text-anchor="middle" font-family="${MONO}" font-size="14" font-weight="600" fill="${c.bg}">${escapeXml(d.potm.toUpperCase())}</text></g>`
    : "";
  const grade = d.grade
    ? `<text x="64" y="354" font-family="${SANS}" font-size="150" font-weight="600" fill="${c.grade}" letter-spacing="-4">${escapeXml(d.grade)}</text><text x="190" y="324" font-family="${MONO}" font-size="64" font-weight="600" fill="${c.inkStrong}">${escapeXml(d.score ?? "")}</text><text x="190" y="354" font-family="${SANS}" font-size="18" fill="${c.inkMuted}">${escapeXml(d.scoreLabel)}</text>`
    : `<text x="64" y="300" font-family="${SANS}" font-size="28" fill="${c.inkMuted}">${escapeXml(d.scoreLabel)}</text>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">`,
    `<defs><radialGradient id="h" cx="72%" cy="45%" r="60%"><stop offset="0" stop-color="${c.team}" stop-opacity="0.16"/><stop offset="1" stop-color="${c.bg}" stop-opacity="0"/></radialGradient></defs>`,
    `<rect width="${CARD_W}" height="${CARD_H}" fill="${c.bg}"/><rect width="${CARD_W}" height="${CARD_H}" fill="url(#h)"/>`,
    `<rect x="24" y="24" width="${CARD_W - 48}" height="${CARD_H - 48}" rx="20" fill="none" stroke="${c.line}"/>`,
    potm,
    `<text x="64" y="${d.potm ? 110 : 92}" font-family="${MONO}" font-size="15" letter-spacing="2.4" fill="${c.amber}">${escapeXml(d.eyebrow.toUpperCase())}</text>`,
    `<text x="64" y="${d.potm ? 166 : 148}" font-family="${SANS}" font-size="52" font-weight="600" fill="${c.inkStrong}" letter-spacing="-1.2">${escapeXml(clip(d.name, 22))}</text>`,
    `<text x="64" y="${d.potm ? 202 : 184}" font-family="${SANS}" font-size="20" fill="${c.ink}">${escapeXml(`${d.team} · ${d.result}`)}</text>`,
    grade,
    exploits,
    rings,
    spokes,
    ghost,
    me,
    dots,
    `<text x="${CARD_W - 64}" y="${CARD_H - 48}" text-anchor="end" font-family="${MONO}" font-size="15" fill="${c.inkMuted}">${escapeXml(`${d.footer} · ${d.code}`)}</text>`,
    `</svg>`,
  ].join("");
}

/** Lit la palette sur les jetons DS du document (au moment de l'export). */
export function readPalette(teamVar: string, gradeVar: string): CardPalette {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    bg: v("--ds-bg", "black"),
    surface: v("--ds-surface-1", "black"),
    line: "rgba(255,255,255,0.12)",
    ink: v("--ds-ink", "white"),
    inkStrong: v("--ds-ink-strong", "white"),
    inkMuted: v("--ds-ink-muted", "gray"),
    amber: v("--ds-amber-400", "orange"),
    team: v(teamVar, "royalblue"),
    ghost: v("--ds-ink-faint", "gray"),
    grade: v(gradeVar, "orange"),
  };
}

/** SVG → <img> → <canvas> (×2 pour la netteté) → PNG téléchargé. */
export async function downloadSvgAsPng(svg: string, filename: string, scale = 2): Promise<void> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("svg-load"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = CARD_W * scale;
    canvas.height = CARD_H * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no-2d");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, CARD_W, CARD_H);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("no-blob");
    const a = document.createElement("a");
    const pngUrl = URL.createObjectURL(blob);
    a.href = pngUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(pngUrl), 2000);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Nom de fichier sûr : ws-atlas-<code>-<pseudo>.png */
export function cardFilename(code: string, name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[^\w-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  return `ws-atlas-${code}-${slug || "player"}.png`;
}
