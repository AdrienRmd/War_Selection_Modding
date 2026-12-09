import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import type { ReactElement } from "react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LocaleProvider } from "@/components/i18n";
import { DiscordAuthBlock, DiscordIcon } from "@/components/auth/discord-button";
import { SignInForm } from "@/components/auth/signin-form";
import { SignUpForm } from "@/components/auth/signup-form";
import {
  AUTH_OR_CN,
  DISCORD_LINK_CN,
  DISCORD_LOGIN_CN,
  DISCORD_MANAGED_PASSWORD_CN,
  discordLinkPath,
  DISCORD_SIGNUP_HINT_CN,
  discordStartPath,
  isNoreplyEmail,
  noreplyEmail,
  OAUTH_ERROR_MESSAGES,
  oauthErrorMessage,
} from "@/lib/discord-auth";
import { english } from "@/lib/english";
import { french } from "@/lib/french";

// Connexion Discord — interface (/signin, /signup, /account). Rendu serveur
// des formulaires : Discord = action principale en tête (lien GET vers la
// route start, return_to préservé), email secondaire sous le séparateur,
// logo monochrome sans couleur de marque, i18n zh/en/fr complète.

type Locale = "zh" | "en" | "fr";
const renderIn = (el: ReactElement, locale: Locale = "zh") =>
  render(h(LocaleProvider, { initial: locale, children: el }));

describe("discordStartPath", () => {
  it("encode return_to et omet le retour par défaut", () => {
    expect(discordStartPath()).toBe("/api/auth/discord/start");
    expect(discordStartPath("/")).toBe("/api/auth/discord/start");
    expect(discordStartPath("/account?tab=maps#x")).toBe(
      "/api/auth/discord/start?return_to=%2Faccount%3Ftab%3Dmaps%23x",
    );
  });
});

describe("isNoreplyEmail", () => {
  it("reconnaît l'adresse technique des comptes Discord sans email", () => {
    expect(isNoreplyEmail(noreplyEmail("123456789012345678"))).toBe(true);
    expect(isNoreplyEmail("123@USERS.NOREPLY.LOCAL")).toBe(true);
    expect(isNoreplyEmail("ada@example.com")).toBe(false);
    expect(isNoreplyEmail(null)).toBe(false);
  });
});

describe("DiscordAuthBlock", () => {
  it("logo monochrome (currentColor), décoratif, sans couleur de marque", () => {
    const svg = renderIn(h(DiscordIcon, {}));
    expect(svg).toContain('fill="currentColor"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg.toLowerCase()).not.toMatch(/#5865f2|#[0-9a-f]{3,8}\b/);
  });

  it("nom accessible traduit + description liée au texte d'aide", () => {
    const html = renderIn(
      h(DiscordAuthBlock, {
        returnTo: "/maps",
        label: DISCORD_LOGIN_CN,
        hint: DISCORD_SIGNUP_HINT_CN,
      }),
      "fr",
    );
    expect(html).toContain('href="/api/auth/discord/start?return_to=%2Fmaps"');
    // Nom accessible = texte visible : aucun aria-label qui le répète.
    expect(html).not.toContain("aria-label=");
    expect(html).toContain("Continuer avec Discord");
    expect(html).toContain('aria-describedby="auth-discord-hint"');
    expect(html).toContain('id="auth-discord-hint"');
    expect(html).toContain('role="separator"');
    expect(html).toContain(">ou<");
  });
});

describe("/signin et /signup — Discord en tête, email secondaire", () => {
  for (const [name, Form, label] of [
    ["SignInForm", SignInForm, "Continue with Discord"],
    ["SignUpForm", SignUpForm, "Continue with Discord"],
  ] as const) {
    it(`${name} : bouton Discord avant le champ email, submit email non primaire`, () => {
      const html = renderIn(h(Form, { returnTo: "/account" }), "en");
      const discord = html.indexOf('data-auth-provider="discord"');
      const email = html.indexOf('name="email"');
      expect(discord).toBeGreaterThan(-1);
      expect(email).toBeGreaterThan(discord);
      expect(html).toContain("/api/auth/discord/start?return_to=%2Faccount");
      expect(html).toContain(label);
      expect(html).toContain(">or<");
      expect(html).not.toMatch(/class="[^"]*button primary/);
    });
  }

  it("zh par défaut : libellés source", () => {
    expect(renderIn(h(SignInForm, {}))).toContain(DISCORD_LOGIN_CN);
    const signup = renderIn(h(SignUpForm, {}));
    expect(signup).toContain(DISCORD_LOGIN_CN);
    expect(DISCORD_LOGIN_CN).toBe("使用 Discord 继续登录");
    expect(signup).toContain(DISCORD_SIGNUP_HINT_CN);
  });
});

describe("bandeau d'erreur ?error=oauth_*", () => {
  it("chaque clé connue donne un message traduit, clé inconnue → rien", () => {
    for (const msg of Object.values(OAUTH_ERROR_MESSAGES)) {
      expect(english[msg]).toBeTruthy();
      expect(french[msg]).toBeTruthy();
    }
    expect(oauthErrorMessage("oauth_state")).toBe(OAUTH_ERROR_MESSAGES.oauth_state);
    expect(oauthErrorMessage("<script>")).toBeNull();
    expect(oauthErrorMessage(undefined)).toBeNull();
  });

  it("la page /signin branche oauthErrorMessage dans un role=alert", () => {
    const src = readFileSync("app/signin/page.tsx", "utf8");
    expect(src).toMatch(/oauthErrorMessage\(params\.error\)/);
    expect(src).toMatch(/role="alert"/);
  });
});

describe("i18n des nouvelles clés Discord (zh → en/fr)", () => {
  it("toutes traduites dans les deux catalogues", () => {
    for (const k of [
      DISCORD_LOGIN_CN,
      DISCORD_SIGNUP_HINT_CN,
      AUTH_OR_CN,
      DISCORD_LINK_CN,
      DISCORD_MANAGED_PASSWORD_CN,
      "使用 Discord 或邮箱登录，继续投稿与管理你的作品。",
    ]) {
      expect(english[k], k).toBeTruthy();
      expect(french[k], k).toBeTruthy();
    }
    // La note compte cite le libellé réel du bouton dans chaque langue.
    expect(english[DISCORD_MANAGED_PASSWORD_CN]).toContain(english[DISCORD_LOGIN_CN]);
    expect(french[DISCORD_MANAGED_PASSWORD_CN]).toContain(french[DISCORD_LOGIN_CN]);
  });
});

describe("/account — liaison Discord et mot de passe géré", () => {
  const src = readFileSync("app/account/page.tsx", "utf8");
  it("lit provider/discord_username/has_password via accountProvider", () => {
    expect(src).toMatch(/accountProvider\(user\.userId\)/);
    expect(src).toMatch(/Discord — @\$\{link\.discordUsername\}/);
  });
  it("has_password false → note Discord à la place du formulaire", () => {
    expect(src).toMatch(/link\.hasPassword \? \(\s*<ChangePasswordForm \/>/);
    expect(src).toContain("DISCORD_MANAGED_PASSWORD_CN");
  });
});

describe("charte : CSS Discord en jetons --ds-* seulement", () => {
  it("aucun hex ni couleur de marque dans le bloc Auth — Discord", () => {
    const css = readFileSync("app/ds/ds.css", "utf8");
    const block = css.slice(css.indexOf("/* ── Auth — Discord"));
    expect(block.length).toBeGreaterThan(100);
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(block).not.toMatch(/rgba?\(|hsla?\(|oklch\(/);
    expect(block).not.toMatch(/--ws-/);
  });
});

describe("/account — liaison Discord explicite + erreurs ?error=", () => {
  const src = readFileSync("app/account/page.tsx", "utf8");
  it("bouton « Lier Discord » seulement sans discord_id, vers discordLinkPath()", () => {
    expect(src).toMatch(/link\.provider !== "discord" && \(/);
    expect(src).toContain("href={discordLinkPath()}");
    expect(discordLinkPath()).toContain("mode=link");
    expect(english[DISCORD_LINK_CN]).toBe("Link Discord");
    expect(french[DISCORD_LINK_CN]).toBe("Lier Discord");
  });
  it("bandeau d'erreur : liste blanche via oauthErrorMessage, role=alert", () => {
    expect(src).toMatch(/oauthErrorMessage\(\(await searchParams\)\.error\)/);
    expect(src).toMatch(/role="alert"/);
    for (const k of ["discord_already_linked", "discord_in_use", "email_conflict", "oauth_state"]) {
      const msg = oauthErrorMessage(k);
      expect(msg, k).toBeTruthy();
      expect(english[msg!], k).toBeTruthy();
      expect(french[msg!], k).toBeTruthy();
    }
    expect(oauthErrorMessage("SQLITE_CONSTRAINT")).toBeNull();
  });
});
