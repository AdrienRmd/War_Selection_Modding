import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

// Rendu des totaux de carrière (10/12/2026) — seuil de couverture : une
// métrique mesurée sur moins de 50 % des parties n'affiche PLUS de total
// brut (incident « Troupes créées 197 » sur 1/140 parties), mais l'état
// « donnée trop rare : N/M ». Rendu serveur (env node), locale fr.

vi.mock("next/navigation", () => ({ usePathname: () => "/player/x" }));

import { CareerTotalsSection } from "@/app/player/[name]/profile-view";
import { LocaleProvider } from "@/components/i18n";
import { buildCareerTotals, type CareerTotalsRaw } from "@/lib/career-totals";

const RAW: CareerTotalsRaw = {
  games: 140,
  kills: 48_000,
  k_games: 140, // complète
  res_games: 100, // partielle (71 %)
  res_food: 900_000,
  res_wood: 500_000,
  res_iron: 300_000,
  rs_games: 140,
  researches: 3_100,
  built_games: 1, // rare (incident)
  units_built: 197,
  buildings_built: 40,
  ke_games: 69, // rare (49 %)
  enemy_units_killed: 15_000,
  kb_games: 0, // jamais mesurée
  buildings_destroyed: null,
  el_games: 70, // partielle (50 % pile)
  eliminations_x100: 4_250,
};

const render = (raw: CareerTotalsRaw) =>
  renderToString(
    createElement(
      LocaleProvider as (p: { initial: "fr" }) => ReturnType<typeof LocaleProvider>,
      { initial: "fr" },
      createElement(CareerTotalsSection, { totals: buildCareerTotals(raw) }),
    ),
  ).replace(/[\u00a0\u202f]/g, " ");

/** Bloc <dd> d'une carte, repéré par son libellé. */
const card = (html: string, label: string) => {
  const i = html.indexOf(label);
  expect(i, label).toBeGreaterThan(-1);
  const dd = html.indexOf("<dd", i);
  return html.slice(dd, html.indexOf("</dd>", dd));
};

describe("CareerTotalsSection — états de couverture", () => {
  const html = render(RAW);

  it("rare : plus de total trompeur, état N/M explicite", () => {
    const c = card(html, "Troupes créées");
    expect(c).toContain('data-coverage="rare"');
    expect(c).not.toContain("197");
    expect(c).not.toContain("bâtiments construits");
    expect(c).toContain("Donnée trop rare : mesurée sur 1/140 parties");
    expect(c).toContain("50 %");
  });

  it("jamais mesurée : « — » + non mesuré (bâtiments détruits)", () => {
    const c = card(html, "Bâtiments ennemis détruits");
    expect(c).toContain('data-coverage="none"');
    expect(c).toContain("—");
    expect(c).toContain("Pas encore mesuré");
  });

  it("partielle : total + « sur N parties sur M »", () => {
    const res = card(html, "Ressources collectées");
    expect(res).toContain('data-coverage="partial"');
    expect(res).toContain("1,7 M");
    expect(res).toContain("Sur 100 parties sur 140");
    const el = card(html, "Joueurs éliminés");
    expect(el).toContain('data-coverage="partial"'); // 70/140 = seuil inclus
    expect(el).toContain("42,5");
  });

  it("complète : total sans mention de couverture ; sous-ligne ke rare masquée", () => {
    const k = card(html, "Unités tuées");
    expect(k).toContain('data-coverage="full"');
    expect(k).toContain("48 k");
    expect(k).not.toContain("Sur ");
    expect(k).not.toContain("troupes ennemies"); // ke 69/140 = rare → pas de « dont 15 k »
    expect(k).toContain("Décompte du jeu");
    expect(card(html, "Recherches effectuées")).toContain("3 100");
  });

  it("ke au-dessus du seuil : sous-ligne « dont N troupes ennemies »", () => {
    const k = card(render({ ...RAW, ke_games: 70 }), "Unités tuées");
    expect(k).toContain("Dont 15 k troupes ennemies (sur 70 parties détaillées)");
  });
});
