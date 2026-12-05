import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import type { ReactElement } from "react";
import { LocaleProvider } from "@/components/i18n";
import { describe, expect, it } from "vitest";
import {
  AreaStack,
  Bars,
  Gantt,
  LineMulti,
  PercentileBar,
  Radar,
  Sparkline,
} from "@/components/charts";
import { catalogs } from "@/lib/i18n/catalog";

// Refonte M2 — rendu serveur du kit : nom accessible, résumé, tableau de
// repli, aucun hex en dur, aucune clé i18n brute qui fuit.

const renderToStaticMarkup = (el: ReactElement, locale: "en" | "fr" | "zh" = "en") =>
  render(h(LocaleProvider, { initial: locale, children: el }));

const series = [
  {
    id: "food",
    name: "Food",
    color: "res-food" as const,
    points: [
      { t: 0, v: 0 },
      { t: 60, v: 120 },
      { t: 120, v: 300 },
    ],
  },
  {
    id: "wood",
    name: "Wood",
    color: "res-wood" as const,
    points: [
      { t: 0, v: 0 },
      { t: 60, v: 80 },
      { t: 120, v: 160 },
    ],
  },
];

const cases = {
  AreaStack: h(AreaStack, { label: "Resources", series }),
  LineMulti: h(LineMulti, { label: "Army", series, markers: [{ t: 60, label: "Age 2" }] }),
  Bars: h(Bars, {
    label: "Units",
    data: [
      { id: "a", label: "Archers", value: 12 },
      { id: "b", label: "Spearmen", value: 30 },
    ],
  }),
  Radar: h(Radar, {
    label: "DNA",
    axes: [
      { id: "e", label: "Economy" },
      { id: "c", label: "Combat" },
      { id: "t", label: "Technology" },
    ],
    series: [{ id: "me", name: "Me", color: "team-blue" as const, values: [80, null, 40] }],
  }),
  PercentileBar: h(PercentileBar, {
    label: "Total resources",
    value: 18420,
    percentile: 96,
    sampleSize: 412,
    marks: [{ id: "m", label: "Median", value: 11200, kind: "median" as const }],
  }),
  Sparkline: h(Sparkline, { label: "Rate", values: [1, 3, 2, 5] }),
  Gantt: h(Gantt, {
    label: "Research",
    durationS: 600,
    items: [
      { id: "a", label: "Agriculture", start: 30, end: 120, group: "Age 1" },
      { id: "m", label: "Age 2", start: 300, end: 300 },
    ],
  }),
};

describe("kit graphique — rendu serveur", () => {
  for (const [name, el] of Object.entries(cases)) {
    it(`${name} : figure accessible, sans hex ni clé brute`, () => {
      const html = renderToStaticMarkup(el);
      expect(html).toContain("<figure");
      expect(html).toMatch(/aria-label="[^"]+"/);
      expect(html).toMatch(/aria-describedby="/);
      expect(html).toContain('aria-live="polite"');
      expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(html).not.toMatch(/charts\.[a-z]+/);
    });
  }

  it("tableau de repli : présent par défaut, retiré si tableFallback=false", () => {
    const html = renderToStaticMarkup(cases.AreaStack);
    expect(html).toContain("<table");
    expect(html).toContain("<caption>Resources</caption>");
    expect(html).toContain("2:00");
    expect(
      renderToStaticMarkup(h(AreaStack, { label: "R", series, tableFallback: false })),
    ).not.toContain("<table");
  });

  it("zone interactive focusable (un seul arrêt de tabulation) + consigne clavier", () => {
    const html = renderToStaticMarkup(cases.LineMulti);
    expect(html.match(/tabindex="0"/g)?.length).toBe(1);
    expect(html).toContain(catalogs.en.charts.keyboardHint.slice(0, 20));
  });

  it("radar : axe non mesuré annoncé, jamais inventé", () => {
    const html = renderToStaticMarkup(cases.Radar);
    expect(html).toContain("<td>Not measured</td>");
    expect(renderToStaticMarkup(cases.Radar, "fr")).toContain("<td>Non mesuré</td>");
  });

  it("percentile : top % et taille d'échantillon dans le résumé", () => {
    const html = renderToStaticMarkup(cases.PercentileBar);
    expect(html).toContain("Top 4%");
    expect(html).toContain("Based on 412 games");
  });

  it("résumé par défaut généré depuis les données, description explicite prioritaire", () => {
    expect(renderToStaticMarkup(cases.Bars)).toContain("2 items. Highest: Spearmen 30.");
    expect(
      renderToStaticMarkup(h(Bars, { label: "U", description: "Custom", data: [] })),
    ).toContain(">Custom</p>");
  });
});
