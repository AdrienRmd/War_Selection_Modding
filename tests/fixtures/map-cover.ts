/** m15b (17/12/2026) — couverture de carte minimale VALIDE (PNG 1×1
 *  parcourable par inspectCover) : la couverture est désormais obligatoire
 *  pour toute nouvelle soumission de carte (400 cover_required sinon). */
const chunk = (type: string, data: number[]) => [
  data.length >>> 24,
  (data.length >>> 16) & 255,
  (data.length >>> 8) & 255,
  data.length & 255,
  ...Array.from(type).map((c) => c.charCodeAt(0)),
  ...data,
  1,
  2,
  3,
  4, // CRC non vérifié par inspectCover
];

export const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export function validCoverPngBytes(): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    ...PNG_SIGNATURE,
    ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
    ...chunk("IDAT", [1, 2, 3, 4]),
    ...chunk("IEND", []),
  ]);
}

export function validCoverFile(name = "cover.png"): File {
  return new File([validCoverPngBytes()], name, { type: "image/png" });
}
