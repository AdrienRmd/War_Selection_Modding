import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXPECTED_WRANGLER_VERSION,
  MARKER,
  NEEDLE,
  patchWranglerCli,
} from "../scripts/patch-wrangler-inspector.mjs";

const wrap = (block: string) =>
  `function setupDevEnv(args) {\n      dev: {\n${block}\n        origin: {}\n      }\n}\n`;

describe("patch-wrangler-inspector", () => {
  it("remplace le bloc inspector par inspector:false (opt-in WS_WRANGLER_INSPECTOR=1)", () => {
    const res = patchWranglerCli(wrap(NEEDLE));
    expect(res.status).toBe("patched");
    expect(res.source).toContain(MARKER);
    expect(res.source).toContain('process.env.WS_WRANGLER_INSPECTOR === "1" ?');
    expect(res.source).toContain("} : false");
    expect(res.source).not.toContain(NEEDLE);
  });

  it("est idempotent", () => {
    const once = patchWranglerCli(wrap(NEEDLE)).source;
    const twice = patchWranglerCli(once);
    expect(twice.status).toBe("already");
    expect(twice.source).toBe(once);
  });

  it("échoue si le bloc est absent (wrangler changé)", () => {
    expect(() => patchWranglerCli(wrap("        inspector: undefined,"))).toThrow(/0 fois/);
  });

  it("échoue si le bloc apparaît plusieurs fois", () => {
    expect(() => patchWranglerCli(wrap(`${NEEDLE}\n${NEEDLE}`))).toThrow(/2 fois/);
  });

  it("la version de wrangler du package.json est figée sur la version validée", () => {
    const pkg = JSON.parse(readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));
    const dep = pkg.dependencies?.wrangler ?? pkg.devDependencies?.wrangler;
    expect(dep).toBe(EXPECTED_WRANGLER_VERSION);
    expect(pkg.scripts.postinstall).toBe("node scripts/patch-wrangler-inspector.mjs");
    expect(pkg.scripts.prestart).toContain("--warn-only");
  });
});
