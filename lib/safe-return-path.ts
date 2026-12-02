/** Chemins des pages d'authentification (source unique : app/chatgpt-auth.ts
 *  et les pages /signin, /signup, /signout les importent). */
export const SIGN_IN_PATH = "/signin";
export const SIGN_UP_PATH = "/signup";
export const SIGN_OUT_PATH = "/signout";
export const CALLBACK_PATH = "/callback";

function isReservedAuthPath(pathname: string): boolean {
  // /signup is reserved like its siblings: a return_to pointing at an auth
  // page would bounce users through flows they did not choose (and /signup
  // redirects signed-in users back, which a crafted link could weaponize).
  return (
    pathname === SIGN_IN_PATH ||
    pathname === SIGN_UP_PATH ||
    pathname === SIGN_OUT_PATH ||
    pathname === CALLBACK_PATH
  );
}

/** Normalise un `return_to` : chemin relatif same-origin uniquement, jamais
 *  une page d'authentification (sinon « / »). Partagé par chatgpt-auth et les
 *  pages /signin, /signup, /signout (refacto 02/12 — 4 copies identiques). */
export function safeRelativeReturnPath(value: string): string {
  if (!value.startsWith("/") || value.startsWith("//")) return "/";

  let url: URL;
  try {
    url = new URL(value, "https://app.local");
  } catch {
    return "/";
  }
  if (url.origin !== "https://app.local") return "/";
  if (isReservedAuthPath(url.pathname)) return "/";

  return `${url.pathname}${url.search}${url.hash}`;
}
