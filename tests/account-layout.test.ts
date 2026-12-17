import { createElement as h } from "react";
import type { ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/components/i18n";
import { CreationHub } from "@/components/account/creation-hub";
import { english } from "@/lib/english";
import { french } from "@/lib/french";

// Refonte de la mise en page /account (10/12/2026) — présentation seule :
// tableau de bord « Mes créations », regroupements Identité / Créations /
// Sécurité, zone sensible isolée, CSS en jetons --ds-* uniquement.

vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  usePathname: () => "/account",
}));

type Locale = "zh" | "en" | "fr" | "ru";
const renderIn = (el: ReactElement, locale: Locale = "zh") =>
  render(h(LocaleProvider, { initial: locale, children: el }));

const counts = {
  maps: { pending: 2, approved: 3, rejected: 1, withdrawn: 0 },
  mods: { approved: 1 },
  private: { maps: 1, mods: 0 },
};
const empty = { maps: {}, mods: {}, private: { maps: 0, mods: 0 } };

describe("CreationHub — tableau de bord compact", () => {
  it("une ligne par statut + sous-ligne privé, cartes et mods côte à côte", () => {
    const html = renderIn(h(CreationHub, { counts }), "fr");
    expect(html).toContain('class="hub-table"');
    for (const s of ["pending", "approved", "private", "rejected", "withdrawn"])
      expect(html).toContain(`data-status="${s}"`);
    // Totaux par type = somme des statuts (privé non recompté).
    expect(html).toMatch(/hub-total">6</);
    expect(html).toMatch(/hub-total">1</);
    // Ligne « publié » : 3 cartes, 1 mod ; sous-ligne privé : 1 / 0.
    expect(html).toMatch(/data-status="approved">[\s\S]*?>3<\/td><td[^>]*>1<\/td>/);
    expect(html).toMatch(
      /data-status="private"[\s\S]*?>1<\/td><td[^>]*data-zero="true"[^>]*>0<\/td>/,
    );
    expect(html).not.toContain("hub-empty");
  });

  it("état vide gracieux : zéros estompés + message, actions conservées", () => {
    const html = renderIn(h(CreationHub, { counts: empty }), "fr");
    expect(html).toContain('data-empty="true"');
    expect(html).toContain("hub-empty");
    for (const href of ['href="/submit"', 'href="/submit/mod"', 'href="/submissions"'])
      expect(html).toContain(href);
  });

  it("aucun caractère chinois en en/fr", () => {
    for (const locale of ["en", "fr", "ru"] as const) {
      const html = renderIn(h(CreationHub, { counts }), locale);
      expect(html, locale).not.toMatch(/[一-鿿]/);
    }
  });
});

describe("/account — regroupements et zone sensible", () => {
  const src = readFileSync("app/account/page.tsx", "utf8");
  it("ordre : Identité → Créations, puis Sécurité, Admin (admin seul), zone sensible en dernier", () => {
    const at = (s: string) => src.indexOf(s);
    expect(at("<ProfileForm")).toBeLessThan(at("<CreationHub"));
    expect(at("<CreationHub")).toBeLessThan(at("account-sessions"));
    expect(at("account-sessions")).toBeLessThan(at("{admin && ("));
    expect(at("{admin && (")).toBeLessThan(at("<DeleteAccountForm"));
    // La suppression vit dans sa propre section, hors du bloc des sessions.
    const sessions = src.slice(at("account-sessions"), at("{admin && ("));
    expect(sessions).toContain("<SignOutAllButton");
    expect(sessions).toContain("chatGPTSignOutPath(");
    expect(sessions).not.toContain("DeleteAccountForm");
    expect(src).toMatch(/className="account-danger"[\s\S]*<DeleteAccountForm/);
  });

  it("nouvelles clés traduites en en et fr", () => {
    for (const k of [
      "头像、显示名称与界面语言。",
      "安全与会话",
      "账号的登录方式与会话管理。",
      "退出所有设备会立即结束此账号在所有设备上的会话。",
      "危险区域",
      "按审核状态统计的地图与 Mod",
      "状态",
    ]) {
      expect(english[k], k).toBeTruthy();
      expect(french[k], k).toBeTruthy();
    }
  });
});

describe("charte : CSS /account en jetons --ds-* seulement", () => {
  it("aucun hex, rgb/hsl/oklch ni --ws- dans le bloc de la refonte", () => {
    const css = readFileSync("app/ds/ds.css", "utf8");
    const start = css.indexOf("/* ── Page /account — refonte");
    const block = css.slice(start, css.indexOf("/* ── /signin : encart", start));
    expect(start).toBeGreaterThan(0);
    expect(block.length).toBeGreaterThan(1000);
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(block).not.toMatch(/rgba?\(|hsla?\(|oklch\(/);
    expect(block).not.toMatch(/--ws-|Georgia/);
    expect(block).toContain("prefers-reduced-motion");
  });
});
