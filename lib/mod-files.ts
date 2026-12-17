/** Fichiers d'une soumission de MOD (17/12/2026, mission m15) — règles
 *  partagées client (validation immédiate) / serveur (validation faisant foi).
 *
 *  - fichier du mod : .lua (texte UTF-8), .zip (signature PK) ou .png
 *    (signature magique \x89PNG\r\n\x1a\n), 10 Mo maximum ;
 *  - couverture : OBLIGATOIRE pour une nouvelle soumission, PNG ou JPEG,
 *    2 Mo maximum (même norme que les couvertures de cartes : contrôle
 *    magique + purge des métadonnées côté serveur, lib/profile.ts). */

export const MOD_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const MOD_COVER_MAX_BYTES = 2 * 1024 * 1024;

export type ModFileKind = "lua" | "zip" | "png";

/** Attribut `accept` du champ fichier du mod. */
export const MOD_FILE_ACCEPT = ".lua,.zip,.png,application/zip,image/png";
/** Attribut `accept` du champ couverture. */
export const MOD_COVER_ACCEPT = ".png,.jpg,.jpeg,image/png,image/jpeg";

/** Type déduit de l'extension (insensible à la casse), "" si refusé. */
export function modFileKind(name: string): ModFileKind | "" {
  const match = /\.(lua|zip|png)$/i.exec(name.trim());
  return match ? (match[1].toLowerCase() as ModFileKind) : "";
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Signature magique PNG (8 octets). */
export function hasPngSignature(bytes: Uint8Array): boolean {
  return bytes.length >= PNG_MAGIC.length && PNG_MAGIC.every((b, i) => bytes[i] === b);
}

/** Signature ZIP : en-tête local (PK\x03\x04) ou archive vide (PK\x05\x06). */
export function hasZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 3 && bytes[3] === 4) || (bytes[2] === 5 && bytes[3] === 6))
  );
}

/** Validation serveur du contenu selon le type annoncé par l'extension.
 *  null = conforme, sinon message bilingue (EN / ZH) pour la réponse 400. */
export function modFileContentProblem(kind: ModFileKind, bytes: Uint8Array): string | null {
  if (kind === "zip")
    return hasZipSignature(bytes) ? null : "Invalid ZIP signature. / ZIP 格式无效。";
  if (kind === "png")
    return hasPngSignature(bytes) ? null : "Invalid PNG signature. / PNG 格式无效。";
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (bytes.includes(0)) throw Error("binary");
    return null;
  } catch {
    return "Lua must be UTF-8 text. / Lua 必须为 UTF-8 文本。";
  }
}

/** Type MIME de stockage et de téléchargement (.lua/.zip : inchangé,
 *  octet-stream ; .png : image/png). */
export function modFileContentType(kind: ModFileKind | ""): string {
  return kind === "png" ? "image/png" : "application/octet-stream";
}

/** Type déduit d'un enregistrement existant (nom puis clé R2). */
export function storedModFileKind(fileName: string, fileKey: string | null): ModFileKind {
  return modFileKind(fileName) || modFileKind(fileKey ?? "") || "zip";
}

/** Contrôle client de la couverture : null si acceptable. */
export function coverFileProblem(file: { name: string; size: number; type: string }):
  | "missing"
  | "type"
  | "size"
  | null {
  if (!file.size) return "missing";
  const typeOk =
    file.type === "image/png" || file.type === "image/jpeg" || /\.(png|jpe?g)$/i.test(file.name);
  if (!typeOk) return "type";
  if (file.size > MOD_COVER_MAX_BYTES) return "size";
  return null;
}
