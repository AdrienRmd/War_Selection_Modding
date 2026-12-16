/** URL propres des replays (SEO 16/12/2026) — module pur, client et serveur.
 *
 *  Forme canonique : /replay/<code> (rewrite interne next.config.ts vers
 *  /replay?code=<code>, page inchangée). La forme query /replay?code=… reste
 *  servie (liens anciens, formulaire GET de l'accueil) mais est bloquée par
 *  robots.txt (« Disallow: /replay? ») et déclare /replay/<code> en
 *  canonical. Seul un code déjà normalisé ([A-Za-z0-9]{11}, sans « rep- »)
 *  prend la forme chemin : une saisie brute garde la forme query, que la vue
 *  canonise ensuite (canonicalReplayHref). */

export const SITE_ORIGIN = "https://stats.warselection.fr";

/** Code de replay canonique (charset de l'API officielle, sensible à la casse). */
export const REPLAY_CODE_RE = /^[A-Za-z0-9]{11}$/;

export const isCanonicalReplayCode = (code: string | null | undefined): code is string =>
  typeof code === "string" && REPLAY_CODE_RE.test(code);

/** Chemin relatif d'un replay (vue match, ou fiche joueur avec `player`).
 *  `extra` : paramètres additionnels (ex. { view: "classic" }). */
export function replayHref(
  code: string,
  player?: string | null,
  extra?: Record<string, string>,
): string {
  const q = new URLSearchParams();
  const clean = isCanonicalReplayCode(code);
  if (!clean) q.set("code", code);
  if (player) q.set("p", player);
  for (const [k, v] of Object.entries(extra ?? {})) q.set(k, v);
  const s = q.toString();
  const path = clean ? `/replay/${code}` : "/replay";
  return s ? `${path}?${s}` : path;
}

/** URL absolue canonique d'une page de replay (canonical, sitemap). */
export const replayCanonicalUrl = (code: string) => `${SITE_ORIGIN}/replay/${code}`;

/** Code porté par le CHEMIN (/replay/<code>), sinon null. */
export function replayCodeFromPath(pathname: string): string | null {
  const m = /^\/replay\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  let code: string;
  try {
    code = decodeURIComponent(m[1]!);
  } catch {
    return null;
  }
  return isCanonicalReplayCode(code) ? code : null;
}

/** Code d'une URL de replay : chemin /replay/<code> prioritaire, sinon
 *  paramètre ?code= de /replay (borné à 24 caractères, comme la page). */
export function replayCodeFromLocation(pathname: string, search: string): string | null {
  const fromPath = replayCodeFromPath(pathname);
  if (fromPath) return fromPath;
  if (pathname !== "/replay" && pathname !== "/replay/") return null;
  return new URLSearchParams(search).get("code")?.slice(0, 24) || null;
}
