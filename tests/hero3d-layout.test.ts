import { describe, expect, it } from "vitest";
import { REGION_ZONES, TERRAIN_D, TERRAIN_W, arcFor, arcPoint, hash32, heightAt, rng } from "@/components/hero3d/layout";

describe("hero3d layout — géométrie pure (refonte M4)", () => {
  it("hash32 et rng sont déterministes", () => {
    expect(hash32("ZoGZhtFPewj")).toBe(hash32("ZoGZhtFPewj"));
    expect(hash32("a")).not.toBe(hash32("b"));
    const a = rng(42);
    const b = rng(42);
    for (let i = 0; i < 5; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it("le relief est fini, positif, abaissé sur les bords", () => {
    let max = 0;
    for (let x = -TERRAIN_W / 2; x <= TERRAIN_W / 2; x += 0.5)
      for (let z = -TERRAIN_D / 2; z <= TERRAIN_D / 2; z += 0.5) {
        const h = heightAt(x, z);
        expect(Number.isFinite(h)).toBe(true);
        expect(h).toBeGreaterThanOrEqual(0);
        max = Math.max(max, h);
      }
    expect(max).toBeGreaterThan(0.4);
    expect(max).toBeLessThan(4);
    expect(heightAt(TERRAIN_W / 2, TERRAIN_D / 2)).toBe(0);
  });

  it("un même code donne le même arc ; l'arc reste dans le plateau", () => {
    const codes = ["ZoGZhtFPewj", "B2EIUV2LU0d", "dkz9HPz4V7c", "9zOxPNlRKJ8"];
    for (const code of codes)
      for (const region of [...Object.keys(REGION_ZONES), null])
        for (const size of [1, 2, 8]) {
          const arc = arcFor(code, region, size);
          expect(arcFor(code, region, size)).toEqual(arc);
          for (const p of [arc.from, arc.to]) {
            expect(Math.abs(p[0])).toBeLessThanOrEqual(TERRAIN_W / 2);
            expect(Math.abs(p[2])).toBeLessThanOrEqual(TERRAIN_D / 2);
          }
          expect(arc.lift).toBeGreaterThan(0);
          expect(arc.phase).toBeGreaterThanOrEqual(0);
          expect(arc.phase).toBeLessThan(1);
        }
  });

  it("arcPoint relie les extrémités et culmine au-dessus du segment", () => {
    const arc = arcFor("ZoGZhtFPewj", "europe", 6);
    expect(arcPoint(arc, 0)).toEqual(arc.from);
    const end = arcPoint(arc, 1);
    end.forEach((v, i) => expect(v).toBeCloseTo(arc.to[i]!, 9));
    const mid = arcPoint(arc, 0.5);
    expect(mid[1]).toBeCloseTo((arc.from[1] + arc.to[1]) / 2 + arc.lift, 9);
  });
});
