import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Fichiers .ts/.tsx sous `dir`, récursivement. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("feuille dédiée /maps", () => {
  it("pages-ds.css (partagée) ne contient plus de règle .pg-maps", () => {
    expect(readFileSync("app/pages-ds.css", "utf8")).not.toContain("pg-maps");
  });

  it("maps.css porte les règles .pg-maps", () => {
    expect(readFileSync("app/maps.css", "utf8")).toMatch(/\.pg-maps \.pg-showcase-card/);
  });

  it("maps.css n'est importée que par app/maps/page.tsx, après pages-ds.css", () => {
    const importers = [...sources("app"), ...sources("components")].filter((f) =>
      /import "(\.\.\/)+maps\.css";/.test(readFileSync(f, "utf8")),
    );
    expect(importers).toEqual([join("app", "maps", "page.tsx")]);
    const page = readFileSync("app/maps/page.tsx", "utf8");
    expect(page.indexOf('import "../maps.css"')).toBeGreaterThan(
      page.indexOf('import "../pages-ds.css"'),
    );
  });
});
