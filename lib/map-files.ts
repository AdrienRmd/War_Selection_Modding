/** Paquet de CARTE (17/12/2026, mission m15b) — règles partagées client
 *  (message immédiat) / serveur (validation faisant foi).
 *
 *  - paquet de carte : .zip (signature PK\x03\x04 / PK\x05\x06) OU .png
 *    (signature magique \x89PNG\r\n\x1a\n — export image de carte du jeu),
 *    10 Mo maximum ; code de partage OU paquet, au moins l'un des deux ;
 *  - le PNG est un FICHIER DE JEU : stocké octet pour octet (aucune purge de
 *    chunks — elle pourrait détruire les données de carte embarquées), servi
 *    en pièce jointe image/png ;
 *  - couverture : OBLIGATOIRE pour une nouvelle soumission (PNG/JPEG ≤ 2 Mo,
 *    contrôle magique + purge des métadonnées côté serveur : inspectCover). */

export const MAP_PACKAGE_MAX_BYTES = 10 * 1024 * 1024;
export const MAP_COVER_MAX_BYTES = 2 * 1024 * 1024;

export type MapPackageKind = "zip" | "png";

/** Attribut `accept` du champ paquet de carte. */
export const MAP_PACKAGE_ACCEPT = ".zip,.png,application/zip,image/png";
/** Attribut `accept` du champ couverture. */
export const MAP_COVER_ACCEPT = "image/png,image/jpeg";

/** Type déduit de l'extension (insensible à la casse), "" si refusé. */
export function mapPackageKind(name: string): MapPackageKind | "" {
  const match = /\.(zip|png)$/i.exec(name.trim());
  return match ? (match[1].toLowerCase() as MapPackageKind) : "";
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

/** Le contenu correspond-il au type annoncé par l'extension ? */
export function mapPackageContentOk(kind: MapPackageKind, bytes: Uint8Array): boolean {
  return kind === "png" ? hasPngSignature(bytes) : hasZipSignature(bytes);
}

/** Type MIME de stockage et de téléchargement. */
export function mapPackageContentType(kind: MapPackageKind): string {
  return kind === "png" ? "image/png" : "application/zip";
}

/** Nom de fichier ASCII de repli (Content-Disposition `filename=`). */
export function mapPackageFallbackName(kind: MapPackageKind): string {
  return kind === "png" ? "map.png" : "map.zip";
}

/** Type d'un enregistrement existant : clé R2 (`…/map.png`) puis nom
 *  d'origine ; les anciennes lignes (et les clés d'édition `…/file`) sans
 *  indice restent des ZIP. */
export function storedMapPackageKind(fileKey: string | null, fileName: string): MapPackageKind {
  if (fileKey && /\/map\.png$/i.test(fileKey)) return "png";
  if (fileKey && /\/map\.zip$/i.test(fileKey)) return "zip";
  return mapPackageKind(fileName) || "zip";
}

/** Contrôle client du paquet : null si acceptable. */
export function mapPackageProblem(file: { name: string; size: number }): "type" | "size" | null {
  if (!mapPackageKind(file.name)) return "type";
  if (file.size > MAP_PACKAGE_MAX_BYTES) return "size";
  return null;
}

/** Contrôle client de la couverture : null si acceptable. */
export function mapCoverProblem(
  file: { name: string; size: number; type: string } | null | undefined,
): "missing" | "type" | "size" | null {
  if (!file || !file.size) return "missing";
  const typeOk =
    file.type === "image/png" || file.type === "image/jpeg" || /\.(png|jpe?g)$/i.test(file.name);
  if (!typeOk) return "type";
  if (file.size > MAP_COVER_MAX_BYTES) return "size";
  return null;
}
