import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";

// m14-mapformat (17/12/2026) — « Format des équipes » (XvsX) d'une carte :
// validation pure (motif, X égaux, 2X = joueurs max), assainissement
// serveur (soumission + éditeur), exposition publicMap, rendu SSR du champ
// (étape 02) et du badge, migration 0034 additive.

const { envStub, getChatGPTUser } = vi.hoisted(() => ({
  envStub: {} as Record<string, unknown>,
  getChatGPTUser: vi.fn(),
}));
vi.mock("cloudflare:workers", () => ({ env: envStub }));
vi.mock("@/app/chatgpt-auth", () => ({ getChatGPTUser }));

import {
  checkTeamFormat,
  displayTeamFormat,
  expectedTeamFormat,
  teamSizeFor,
} from "@/lib/team-format";
import { POST as atlasPost } from "@/app/api/atlas/[[...path]]/route";
import { PATCH as editorPatch } from "@/app/api/editor/[id]/route";
import { publicMap, type MapRecord } from "@/lib/atlas-server";
import { LocaleProvider } from "@/components/i18n";
import { SubmissionForm } from "@/components/submission-form";
import { TeamFormatBadge } from "@/components/team-format-badge";
import { catalogs } from "@/lib/i18n/catalog";
import type { Locale } from "@/lib/i18n";
import { validCoverFile } from "./fixtures/map-cover";

const ORIGIN = "http://localhost:8787";
const AUTHOR_ID = "22222222-2222-4222-8222-222222222222";
const MAP_ID = "11111111-1111-4111-8111-111111111111";

// ---------------------------------------------------------------- pur

describe("motif XvsX / XvX", () => {
  it("accepte vs ou v, casse indifférente, espaces tolérés → forme canonique XvsX", () => {
    for (const raw of ["6vs6", "6v6", "6VS6", "6V6", "6 vs 6", " 6 Vs 6 ", "6vS6", "06vs06"])
      expect(checkTeamFormat(raw, 12), raw).toEqual({ ok: true, value: "6vs6" });
  });
  it("vide (ou espaces) = pas de format, accepté (champ optionnel)", () => {
    for (const raw of ["", "   ", undefined, null])
      expect(checkTeamFormat(raw, 12), String(raw)).toEqual({ ok: true, value: null });
  });
  it("rejette tout ce qui n'est pas le motif (pattern)", () => {
    for (const raw of [
      "6x6",
      "6-6",
      "6vss6",
      "vs6",
      "6vs",
      "six vs six",
      "6vs6vs6",
      "100vs100",
      "0vs0",
      "00v00",
      "6 v s 6",
      "6,5vs6,5",
      "-6vs-6",
      "6vs6!",
    ])
      expect(checkTeamFormat(raw, 12), raw).toEqual({ ok: false, problem: "pattern" });
  });
  it("bornes 1–99 : 1v1 et 99vs99 valides avec le bon max", () => {
    expect(checkTeamFormat("1v1", 2)).toEqual({ ok: true, value: "1vs1" });
    expect(checkTeamFormat("99vs99", 198)).toEqual({ ok: true, value: "99vs99" });
  });
  it("les deux X doivent être égaux (unequal), avant la règle des joueurs", () => {
    expect(checkTeamFormat("6vs5", 12)).toEqual({ ok: false, problem: "unequal" });
    expect(checkTeamFormat("5v7", 12)).toEqual({ ok: false, problem: "unequal" });
  });
});

describe("parité 2X = nombre maximal de joueurs", () => {
  it("12 joueurs → 6vs6 ; 30 → 15vs15 ; 2 → 1vs1", () => {
    expect(expectedTeamFormat(12)).toBe("6vs6");
    expect(expectedTeamFormat(30)).toBe("15vs15");
    expect(expectedTeamFormat(2)).toBe("1vs1");
  });
  it("max impair, nul ou non entier : aucun format possible", () => {
    for (const n of [1, 7, 31, 0, -4, 12.5, Number.NaN]) {
      expect(teamSizeFor(n), String(n)).toBeNull();
      expect(expectedTeamFormat(n), String(n)).toBeNull();
    }
  });
  it("X ≠ max/2 → problem players (dont l'interprétation X = max : 12vs12 refusé pour 12)", () => {
    expect(checkTeamFormat("12vs12", 12)).toEqual({ ok: false, problem: "players" });
    expect(checkTeamFormat("5vs5", 12)).toEqual({ ok: false, problem: "players" });
    expect(checkTeamFormat("3vs3", 7)).toEqual({ ok: false, problem: "players" });
  });
  it("displayTeamFormat : n'affiche que du cohérent (valeur stockée assainie)", () => {
    expect(displayTeamFormat("6vs6", 12)).toBe("6vs6");
    expect(displayTeamFormat("6vs6", 14)).toBeNull();
    expect(displayTeamFormat("<b>6vs6</b>", 12)).toBeNull();
    expect(displayTeamFormat(null, 12)).toBeNull();
    expect(displayTeamFormat(undefined, 12)).toBeNull();
  });
});

// ---------------------------------------------------------------- mocks D1/R2

function mapRow(over: Partial<MapRecord> = {}): MapRecord {
  return {
    id: MAP_ID,
    owner_id: AUTHOR_ID,
    author: "Ada Code",
    title: "Carte QA",
    summary: "résumé de test",
    description: "description de test suffisamment longue pour la validation.",
    game_version: "v42",
    players: 8,
    category: "历史战役",
    mods: "无",
    map_code: "map-1c54042c",
    status: "approved",
    file_name: "carte.zip",
    file_key: "submissions/x/map.zip",
    file_size: 1024,
    sha256: "a".repeat(64),
    cover_key: null,
    cover_type: null,
    created_at: "2026-10-01T00:00:00Z",
    reviewed_at: "2026-10-02T00:00:00Z",
    feedback: "",
    revision: 3,
    test_status: "untested",
    test_updated_at: null,
    test_set_by: null,
    test_notes: "",
    author_verified: 1,
    ...over,
  };
}

let row: MapRecord | null;
let writes: { sql: string; args: unknown[] }[];

function makeDb() {
  return {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            first: async () => {
              if (sql.includes("SELECT id, owner_id FROM maps")) return null;
              if (sql.includes("SUM(CASE WHEN status = 'pending'")) return { pending: 0, daily: 0 };
              return row;
            },
            all: async () => ({ results: [] }),
            run: async () => {
              writes.push({ sql, args });
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
    batch: async (stmts: unknown[]) => stmts.map(() => ({ meta: { changes: 1 } })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  getChatGPTUser.mockResolvedValue({
    userId: AUTHOR_ID,
    displayName: "Ada Code",
    email: "ada@example.test",
  });
  row = mapRow();
  writes = [];
  envStub.DB = makeDb();
  envStub.BUCKET = { put: async () => {}, delete: async () => {}, get: async () => null };
});

const submit = (extra: Record<string, string>) => {
  const f = new FormData();
  const fields: Record<string, string> = {
    title: "Carte format",
    author: "Ada Code",
    summary: "Une carte soumise par code de partage uniquement.",
    description:
      "Description suffisamment longue (30+ caractères) pour passer la validation du formulaire.",
    players: "12",
    category: "团队对抗",
    mods: "",
    map_code: "map-1c54042c",
    rights: "true",
    ...extra,
  };
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  f.set("cover", validCoverFile()); // m15b : couverture obligatoire
  return atlasPost(
    new Request(`${ORIGIN}/api/atlas/submissions`, {
      method: "POST",
      headers: { origin: ORIGIN, "x-submission-id": crypto.randomUUID() },
      body: f,
    }),
    { params: Promise.resolve({ path: ["submissions"] }) },
  );
};
const inserted = () => {
  const w = writes.find((x) => x.sql.startsWith("INSERT INTO maps"));
  if (!w) return undefined;
  const cols = w.sql.slice(w.sql.indexOf("(") + 1, w.sql.indexOf(")")).split(",").map((c) => c.trim());
  // status est un littéral SQL ('pending') : les ? suivent l'ordre des colonnes hors status.
  const bound = cols.filter((c) => c !== "status");
  return Object.fromEntries(bound.map((c, i) => [c, w.args[i]]));
};

describe("serveur — POST /api/atlas/submissions (validation identique au client)", () => {
  it("format valide → 201, stocké en forme canonique", async () => {
    const r = await submit({ team_format: " 6 V 6 " });
    expect(r.status).toBe(201);
    expect(inserted()?.team_format).toBe("6vs6");
  });
  it("champ absent ou vide → 201, NULL en base", async () => {
    expect((await submit({})).status).toBe(201);
    expect(inserted()?.team_format).toBeNull();
    writes = [];
    expect((await submit({ team_format: "  " })).status).toBe(201);
    expect(inserted()?.team_format).toBeNull();
  });
  for (const [raw, code] of [
    ["6x6", "team_format_pattern"],
    ["6vs5", "team_format_unequal"],
    ["12vs12", "team_format_players"],
    ["5vs5", "team_format_players"],
  ] as const)
    it(`« ${raw} » pour 12 joueurs → 400 ${code}, rien écrit`, async () => {
      const r = await submit({ team_format: raw });
      expect(r.status).toBe(400);
      const body = (await r.json()) as { code?: string; error?: string };
      expect(body.code).toBe(code);
      expect(body.error).toBeTruthy();
      expect(inserted()).toBeUndefined();
    });
  it("max impair (7) + format quelconque → 400 players", async () => {
    const r = await submit({ players: "7", team_format: "3vs3" });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { code?: string }).code).toBe("team_format_players");
  });
  it("entrée surdimensionnée → 400 (zod), rien écrit", async () => {
    const r = await submit({ team_format: "6vs6".padEnd(40, " ") });
    expect(r.status).toBe(400);
    expect(inserted()).toBeUndefined();
  });
});

const patch = (fields: Record<string, string | undefined>) => {
  const f = new FormData();
  const base: Record<string, string | undefined> = {
    title: "Carte QA",
    author: "Ada Code",
    summary: "résumé de test",
    description: "description de test suffisamment longue pour la validation.",
    players: "8",
    category: "历史战役",
    mods: "无",
    map_code: "map-1c54042c",
    revision: "3",
    ...fields,
  };
  for (const [k, v] of Object.entries(base)) if (v !== undefined) f.set(k, v);
  return editorPatch(
    new Request(`${ORIGIN}/api/editor/${MAP_ID}`, {
      method: "PATCH",
      headers: { origin: ORIGIN },
      body: f,
    }),
    { params: Promise.resolve({ id: MAP_ID }) },
  );
};
const updatedFormat = () => {
  const w = writes.find((x) => x.sql.startsWith("UPDATE maps SET title="));
  if (!w) return "not-written";
  const sets = w.sql.slice("UPDATE maps SET ".length, w.sql.indexOf(" WHERE"))
    .split(",")
    .filter((s) => s.endsWith("=?"))
    .map((s) => s.slice(0, -2));
  return w.args[sets.indexOf("team_format")];
};

describe("serveur — PATCH /api/editor/[id] (édition d'une soumission)", () => {
  it("format valide → 200 et écrit canonique", async () => {
    const r = await patch({ team_format: "4v4" });
    expect(r.status).toBe(200);
    expect(updatedFormat()).toBe("4vs4");
  });
  it("vide → efface (NULL)", async () => {
    row = mapRow({ team_format: "4vs4" });
    expect((await patch({ team_format: "" })).status).toBe(200);
    expect(updatedFormat()).toBeNull();
  });
  it("incohérent avec players → 400 code players, rien écrit", async () => {
    const r = await patch({ team_format: "6vs6" });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { code?: string }).code).toBe("team_format_players");
    expect(updatedFormat()).toBe("not-written");
  });
  it("champ absent (client antérieur) : conserve la valeur si toujours cohérente, sinon l'efface", async () => {
    row = mapRow({ team_format: "4vs4" });
    expect((await patch({})).status).toBe(200);
    expect(updatedFormat()).toBe("4vs4");
    writes = [];
    expect((await patch({ players: "10" })).status).toBe(200);
    expect(updatedFormat()).toBeNull();
  });
  it("GET : l'éditeur reçoit team_format (pré-remplissage)", async () => {
    row = mapRow({ team_format: "4vs4" });
    const { GET } = await import("@/app/api/editor/[id]/route");
    const r = await GET(new Request(`${ORIGIN}/api/editor/${MAP_ID}`), {
      params: Promise.resolve({ id: MAP_ID }),
    });
    expect(((await r.json()) as { team_format?: string }).team_format).toBe("4vs4");
  });
});

describe("publicMap — exposition assainie", () => {
  it("expose le format cohérent, null sinon (colonne absente avant 0034 comprise)", () => {
    expect(publicMap(mapRow({ team_format: "4vs4" })).team_format).toBe("4vs4");
    expect(publicMap(mapRow({ team_format: "6vs6" })).team_format).toBeNull();
    expect(publicMap(mapRow()).team_format).toBeNull();
  });
});

// ---------------------------------------------------------------- UI SSR

const renderIn = (el: ReactElement, locale: Locale) =>
  render(h(LocaleProvider, { initial: locale, children: el }));

describe("UI — champ à l'étape 02 et badge", () => {
  it("le champ team_format est dans l'étape 02 (Réglages), avec aide dynamique pour 30 joueurs", () => {
    for (const [locale, hint, label] of [
      ["fr", "30 joueurs → 15vs15", "Format des équipes"],
      ["en", "30 players → 15vs15", "Team format"],
      ["zh", "30 名玩家 → 15vs15", "队伍规模"],
    ] as const) {
      const html = renderIn(h(SubmissionForm, {}), locale);
      const step2 = html.slice(html.indexOf('data-step="2"'), html.indexOf('data-step="3"'));
      expect(step2, locale).toContain('name="team_format"');
      expect(step2, locale).toContain(label);
      expect(step2, locale).toContain(hint);
      expect(step2, locale).toMatch(/placeholder="[^"]*6vs6"/);
    }
  });
  it("le récapitulatif comporte la ligne Format des équipes", () => {
    const html = renderIn(h(SubmissionForm, {}), "fr");
    const step5 = html.slice(html.indexOf('data-step="5"'));
    expect(step5).toContain("Format des équipes");
  });
  it("badge : rendu « 6vs6 » si présent, rien sinon", () => {
    expect(render(h(TeamFormatBadge, { format: "6vs6" }))).toContain(">6vs6</span>");
    expect(render(h(TeamFormatBadge, { format: null }))).toBe("");
  });
  it("clés submit.teamFormat.* et recap.teamFormat présentes et non vides ×3", () => {
    for (const loc of ["en", "fr", "zh", "ru"] as const) {
      const tf = catalogs[loc].submit.teamFormat;
      for (const v of [tf.label, tf.placeholder, tf.hint, tf.hintNone, tf.badgeTitle, ...Object.values(tf.errors)])
        expect(v.trim(), loc).not.toBe("");
      expect(catalogs[loc].submit.recap.teamFormat.trim()).not.toBe("");
    }
  });
  it("fiche publique, liste communautaire, revue et aperçu branchés sur le badge", () => {
    for (const file of [
      "app/maps/[slug]/page.tsx",
      "components/community-maps.tsx",
      "components/submission-dashboard.tsx",
      "components/live-preview.tsx",
    ])
      expect(readFileSync(file, "utf8"), file).toContain("TeamFormatBadge");
  });
});

describe("migration 0034 — purement additive", () => {
  it("un seul ALTER TABLE maps ADD team_format text (nullable, sans défaut)", () => {
    const sql = readFileSync("drizzle/0034_map_team_format.sql", "utf8")
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n")
      .trim();
    expect(sql).toBe("ALTER TABLE `maps` ADD `team_format` text;");
  });
  it("apply-0034.sh : backup, d1_retry, idempotence, DRY_RUN", () => {
    const sh = readFileSync("deploy/vps/apply-0034.sh", "utf8");
    expect(sh).toContain('SQL_FILE="drizzle/0034_map_team_format.sql"');
    expect(sh).toContain("lib-d1-retry.sh");
    expect(sh).toMatch(/tar czf "\$BACKUP"/);
    expect(sh).toContain('if [ "$DRY_RUN" = "1" ]');
    expect(sh).toContain("SAUTÉE (idempotence)");
    expect(sh.indexOf("1/4 backup")).toBeLessThan(sh.indexOf("3/4 application"));
  });
});
