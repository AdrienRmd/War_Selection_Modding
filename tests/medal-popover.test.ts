import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MedalButton, MedalDetails } from "@/app/player/[name]/medal-popover";
import { LocaleProvider } from "@/components/i18n";
import { catalogs, translateKey, type CatalogKey, type CatalogVars } from "@/lib/i18n/catalog";
import type { PrefMedal } from "@/lib/player-preferences";
import { MEDAL_META, type MedalKey } from "@/lib/replay/medals";

// Médailles cliquables du profil (09/12/2026) : popover Radix du DS avec
// icône, nom, rang, « comment l'obtenir » (rédigé depuis lib/replay/medals.ts)
// et total du joueur. Rendu serveur (env node) : contenu + bouton déclencheur
// natif accessible. Échap/focus : comportement Radix, vérifié en navigateur
// (rapport 20261209-2340).

const LOCALES = ["fr", "en", "zh", "ru"] as const;
const tFor = (locale: (typeof LOCALES)[number]) => (k: CatalogKey, v?: CatalogVars) =>
  translateKey(locale, k, v);

const medal = (key: MedalKey, count = 3): PrefMedal => ({
  key,
  tier: MEDAL_META[key].tier,
  icon: MEDAL_META[key].icon,
  count,
});

describe("catalogue des descriptions de médailles", () => {
  it("chaque médaille de MEDAL_META a nom + description dans les 3 locales", () => {
    for (const locale of LOCALES) {
      const pref = catalogs[locale].players.profile.pref;
      for (const key of Object.keys(MEDAL_META)) {
        expect(pref.medalNames[key as keyof typeof pref.medalNames]?.length).toBeGreaterThan(0);
        expect(pref.medalHow[key as keyof typeof pref.medalHow]?.length).toBeGreaterThan(10);
      }
      expect(Object.keys(pref.medalHow).sort()).toEqual(Object.keys(MEDAL_META).sort());
    }
  });

  it("les seuils cités sont ceux de lib/replay/medals.ts", () => {
    const fr = catalogs.fr.players.profile.pref.medalHow;
    expect(fr["cannon-fodder"]).toContain("15 unités");
    expect(fr["in-total-control"]).toContain("50 %");
    expect(fr.farmer).toContain("5 000");
    expect(fr.farmer).toContain("0,5");
    expect(fr["last-stand"]).toContain("5 minutes");
    expect(catalogs.en.players.profile.pref.medalHow.farmer).toContain("5,000");
  });
});

describe("MedalDetails — contenu du popover", () => {
  it("icône, nom, rang, comment l'obtenir et total (base annuelle), fr", () => {
    const html = renderToString(
      createElement(MedalDetails, { medal: medal("champion", 4), basis: "year", t: tFor("fr") }),
    );
    expect(html).toContain('src="/icons/medal-champion-of-the-war.png"');
    expect(html).toContain("Champion de la guerre");
    expect(html).toContain("Rang");
    expect(html).toContain("Or");
    expect(html).toContain("Comment l&#x27;obtenir");
    expect(html).toContain("MVP désigné");
    expect(html).toContain("4× cette année");
  });

  it("repli toutes parties → total « au total » ; rangs argent/bois ; en/zh", () => {
    const en = renderToString(
      createElement(MedalDetails, { medal: medal("first-blade", 2), basis: "all", t: tFor("en") }),
    );
    expect(en).toContain("The First Blade");
    expect(en).toContain("Silver");
    expect(en).toContain("2× in total");
    expect(en).toContain("first elimination");
    const zh = renderToString(
      createElement(MedalDetails, { medal: medal("ghost", 1), basis: "year", t: tFor("zh") }),
    );
    expect(zh).toContain("幽灵");
    expect(zh).toContain("木");
    expect(zh).toContain("今年 1 次");
  });
});

describe("MedalButton — déclencheur accessible au clavier", () => {
  it("bouton natif type=button (Entrée/Espace), aria-haspopup/expanded, nom visible", () => {
    const html = renderToString(
      createElement(
        LocaleProvider,
        { initial: "fr" } as Parameters<typeof LocaleProvider>[0],
        createElement(MedalButton, { medal: medal("master-of-coin", 5), basis: "year" }),
      ),
    );
    const button = html.match(/<button[^>]*>/)?.[0] ?? "";
    expect(button).toContain('type="button"');
    expect(button).toContain('aria-haspopup="dialog"');
    expect(button).toContain('aria-expanded="false"');
    expect(button).toContain('class="pl-pref-medal-btn"');
    expect(button).not.toContain("tabindex=\"-1\"");
    expect(html).toContain("5×");
    // Fermé par défaut : le contenu n'est monté qu'à l'ouverture.
    expect(html).not.toContain("pl-medal-pop-how");
  });
});
