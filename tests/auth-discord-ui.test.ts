import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import type { ReactElement } from "react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/components/i18n";
import { DiscordAuthBlock, DiscordIcon } from "@/components/auth/discord-button";
import { AuthPrivacyNote } from "@/components/auth/privacy-note";
import {
  avatarImportTarget,
  ProfileForm,
  startDiscordAvatarImport,
} from "@/components/account/profile-form";
import {
  DISCORD_LOGIN_CN,
  DISCORD_SIGNIN_HINT_CN,
  discordStartPath,
  isNoreplyEmail,
  noreplyEmail,
  OAUTH_ERROR_KEYS,
  OAUTH_ERROR_MESSAGES,
  oauthErrorMessage,
} from "@/lib/discord-auth";
import { english } from "@/lib/english";
import { french } from "@/lib/french";

// Discord UNIQUEMENT (09/12/2026) — interface : /signin = bouton Discord seul
// (+ bandeau d'erreurs OAuth, return_to préservé), /signup = redirection
// permanente vers /signin, /account sans mot de passe ni liaison. Aucune
// trace UI du login email/mot de passe ne doit subsister.

// permanentRedirect espionné sans lever (le vrai lève NEXT_REDIRECT) : on
// vérifie l'URL cible du premier appel.
const { permanentRedirect } = vi.hoisted(() => ({ permanentRedirect: vi.fn() }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  permanentRedirect,
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/account",
}));

type Locale = "zh" | "en" | "fr" | "ru";
const renderIn = (el: ReactElement, locale: Locale = "zh") =>
  render(h(LocaleProvider, { initial: locale, children: el }));

const uiFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "api" ? [] : uiFiles(path);
    return path.endsWith(".tsx") ? [path] : [];
  });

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

  it("bouton seul : nom accessible = texte visible, aide liée, plus de séparateur", () => {
    for (const [locale, label, hint] of [
      ["zh", DISCORD_LOGIN_CN, DISCORD_SIGNIN_HINT_CN],
      ["en", "Continue with Discord", english[DISCORD_SIGNIN_HINT_CN]],
      ["fr", "Continuer avec Discord", french[DISCORD_SIGNIN_HINT_CN]],
    ] as const) {
      const html = renderIn(
        h(DiscordAuthBlock, {
          returnTo: "/maps",
          label: DISCORD_LOGIN_CN,
          hint: DISCORD_SIGNIN_HINT_CN,
        }),
        locale,
      );
      expect(html).toContain('href="/api/auth/discord/start?return_to=%2Fmaps"');
      expect(html).not.toContain("aria-label=");
      expect(html).toContain('aria-describedby="auth-discord-hint"');
      expect(html).toContain(label);
      expect(html).toContain(hint.replace(/'/g, "&#x27;"));
      expect(html).not.toContain('role="separator"');
      expect(html).not.toMatch(/<form|<input/);
    }
  });
});

describe("/signin — Discord uniquement", () => {
  const src = readFileSync("app/signin/page.tsx", "utf8");
  it("bouton Discord + return_to + bandeau d'erreurs, aucun formulaire", () => {
    expect(src).toContain("<DiscordAuthBlock");
    expect(src).toMatch(/returnTo=\{returnTo\}/);
    expect(src).toMatch(/oauthErrorMessage\(params\.error\)/);
    expect(src).toMatch(/role="alert"/);
    expect(src).not.toMatch(/SignInForm|<form|<Input|password|密码|邮箱/i);
  });

  it("bandeau : chaque clé connue est traduite, clé inconnue → rien", () => {
    expect([...OAUTH_ERROR_KEYS].sort()).toEqual([
      "oauth_disabled",
      "oauth_exchange",
      "oauth_failed",
      "oauth_provider",
      "oauth_rate",
      "oauth_state",
    ]);
    for (const msg of Object.values(OAUTH_ERROR_MESSAGES)) {
      expect(english[msg], msg).toBeTruthy();
      expect(french[msg], msg).toBeTruthy();
    }
    for (const gone of ["email_conflict", "discord_already_linked", "discord_in_use", "<script>"])
      expect(oauthErrorMessage(gone)).toBeNull();
  });
});

describe("/signup — redirection permanente vers /signin", () => {
  beforeEach(() => permanentRedirect.mockClear());
  const run = async (return_to?: string) => {
    const { default: SignUpPage } = await import("@/app/signup/page");
    await SignUpPage({ searchParams: Promise.resolve({ return_to }) });
    expect(permanentRedirect).toHaveBeenCalledTimes(1);
    return permanentRedirect.mock.calls[0]?.[0];
  };
  it("sans return_to → /signin", async () => {
    expect(await run()).toBe("/signin");
  });
  it("return_to préservé et encodé", async () => {
    expect(await run("/createurs/candidature")).toBe(
      "/signin?return_to=%2Fcreateurs%2Fcandidature",
    );
  });
  it("return_to hostile neutralisé", async () => {
    expect(await run("//evil.example")).toBe("/signin");
    permanentRedirect.mockClear();
    expect(await run("https://evil.example/x")).toBe("/signin");
  });
});

describe("/account — identité Discord, ni mot de passe ni liaison", () => {
  const src = readFileSync("app/account/page.tsx", "utf8");
  it("affiche Discord — @pseudo via accountProvider", () => {
    expect(src).toMatch(/accountProvider\(user\.userId\)/);
    expect(src).toMatch(/Discord — @\$\{link\.discordUsername\}/);
  });
  it("aucune section mot de passe, aucun bouton de liaison, pas de hasPassword", () => {
    expect(src).not.toMatch(
      /ChangePasswordForm|hasPassword|discordLinkPath|绑定|密码|searchParams/,
    );
  });
});

describe("aucune trace UI du login email/mot de passe (app/** + components/**)", () => {
  const files = [...uiFiles("app"), ...uiFiles("components")];
  it("ni lien /signup, ni champ mot de passe, ni appel aux endpoints supprimés", () => {
    expect(files.length).toBeGreaterThan(50);
    for (const f of files) {
      if (f === join("app", "signup", "page.tsx")) continue;
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/["'`]\/signup/);
      expect(src, f).not.toMatch(/type="password"|autoComplete="(current|new)-password"/);
      expect(src, f).not.toMatch(/api\/auth\/(signin|signup|change-password)/);
      expect(src, f).not.toMatch(/change-password-form|signin-form|signup-form|auth\/shared/);
    }
  });
});

describe("i18n des clés Discord-only (zh → en/fr)", () => {
  it("nouvelles clés traduites, clés mortes retirées des deux catalogues", () => {
    for (const k of [
      DISCORD_LOGIN_CN,
      DISCORD_SIGNIN_HINT_CN,
      "使用 Discord 登录",
      "使用 Discord 登录，继续投稿与管理你的作品。",
      "查看账号资料、追踪创作状态并管理登录会话。",
    ]) {
      expect(english[k], k).toBeTruthy();
      expect(french[k], k).toBeTruthy();
    }
    for (const dead of [
      "或",
      "绑定 Discord",
      "修改密码",
      "密码",
      "邮箱和密码",
      "创建账号",
      "该邮箱已有账号。请先使用邮箱和密码登录，再在账号页关联 Discord。",
      "此账号已关联 Discord。",
      "该 Discord 账号已关联到另一个账号。",
      "通过 Discord 一键创建账号，无需设置密码。",
    ]) {
      expect(english[dead], dead).toBeUndefined();
      expect(french[dead], dead).toBeUndefined();
    }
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
    expect(block).not.toMatch(/auth-divider|account-discord-link-button/);
  });
});

// Refonte profil + encart confidentialité (09/12/2026).
describe("ProfileForm — bloc identité, avatar, segmented control", () => {
  const base = {
    displayName: "Ada",
    hasAvatar: true,
    locale: "fr",
    discordUsername: "tankcommander",
  };
  it("avatar présent → <img> /api/account/avatar ; absent → initiales", () => {
    const withAvatar = renderIn(h(ProfileForm, { initial: base }));
    expect(withAvatar).toContain('src="/api/account/avatar"');
    const without = renderIn(h(ProfileForm, { initial: { ...base, hasAvatar: false } }));
    expect(without).not.toContain("/api/account/avatar");
    expect(without).toContain("profile-initials");
  });

  it("identité : pseudo, @Discord, badge connecté avec Discord (3 locales)", () => {
    for (const [locale, badge] of [
      ["zh", "已通过 Discord 连接"],
      ["en", "Connected with Discord"],
      ["fr", "Connecté avec Discord"],
    ] as const) {
      const html = renderIn(h(ProfileForm, { initial: { ...base, admin: true } }), locale);
      expect(html).toContain("@tankcommander");
      expect(html).toContain(badge);
      expect(html).toContain('data-auth-provider="discord"');
    }
  });

  it("import Discord : bouton type=button, aucun <form> vers /api/auth/discord/avatar (CSP form-action)", () => {
    const html = renderIn(h(ProfileForm, { initial: base }), "fr");
    expect(html).not.toMatch(/<form[^>]*\/api\/auth\/discord\/avatar/);
    const button = html.match(/<button[^>]*data-action="discord-avatar-import"[^>]*>/)?.[0];
    expect(button).toContain('type="button"');
    expect(button).not.toContain("form=");
    expect(html).toContain("Importer depuis Discord");
    // Aucun <form> à l'intérieur d'un autre <form>.
    const depth = html.split(/(<form\b|<\/form>)/).reduce(
      (acc, tok) => {
        if (tok === "<form") acc.cur++;
        else if (tok === "</form>") acc.cur--;
        acc.max = Math.max(acc.max, acc.cur);
        return acc;
      },
      { cur: 0, max: 0 },
    );
    expect(depth.max).toBe(1);
  });

  describe("startDiscordAvatarImport — fetch same-origin puis navigation script", () => {
    const run = async (respond: () => Promise<Response>) => {
      const calls: Array<{ url: string; init?: RequestInit }> = [];
      const assigned: string[] = [];
      const fetchImpl = (async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        return respond();
      }) as unknown as typeof fetch;
      await startDiscordAvatarImport(fetchImpl, (u) => assigned.push(u));
      return { calls, assigned };
    };
    const GOTRUE = "https://warselection.fr/api/auth/v1/authorize?provider=discord&code_challenge=x";

    it("POST same-origin vers la route, puis location.assign(url gotrue)", async () => {
      const { calls, assigned } = await run(async () => Response.json({ url: GOTRUE }));
      expect(calls).toHaveLength(1);
      expect(calls[0]!.url).toBe("/api/auth/discord/avatar");
      expect(calls[0]!.init).toMatchObject({ method: "POST", credentials: "same-origin" });
      expect(assigned).toEqual([GOTRUE]);
    });

    it("401 { url: /signin?return_to } → navigation vers /signin", async () => {
      const { assigned } = await run(async () =>
        Response.json({ url: "/signin?return_to=%2Faccount" }, { status: 401 }),
      );
      expect(assigned).toEqual(["/signin?return_to=%2Faccount"]);
    });

    it("403 { error } / non-JSON / réseau KO → /account?avatar=failed", async () => {
      for (const respond of [
        async () => Response.json({ error: "跨站请求被拒绝。" }, { status: 403 }),
        async () => new Response("<html>502</html>", { status: 502 }),
        async () => {
          throw new TypeError("network down");
        },
      ]) {
        const { assigned } = await run(respond);
        expect(assigned).toEqual(["/account?avatar=failed"]);
      }
    });

    it("avatarImportTarget : chemins relatifs et https seulement", () => {
      expect(avatarImportTarget({ url: "/account?avatar=failed" })).toBe("/account?avatar=failed");
      expect(avatarImportTarget({ url: GOTRUE })).toBe(GOTRUE);
      for (const url of ["//evil.example/x", "/\\evil.example", "javascript:alert(1)", "http://x.test/", "", 42])
        expect(avatarImportTarget({ url })).toBeNull();
      expect(avatarImportTarget(null)).toBeNull();
      expect(avatarImportTarget("x")).toBeNull();
    });
  });

  it("langue : 4 radios natifs (segmented), choix courant coché, aide reliée", () => {
    const html = renderIn(h(ProfileForm, { initial: base }), "fr");
    expect(html.match(/type="radio"/g)).toHaveLength(4);
    // m20 : 4e langue, libellé natif « Русский » (lang="ru").
    expect(html).toMatch(/value="ru"/);
    expect(html).toContain("Русский");
    expect(html).toMatch(/value="fr" checked=""|checked="" value="fr"/);
    expect(html).toContain('class="segmented"');
    const nameInput = html.match(/<input[^>]*name="displayName"[^>]*>/)?.[0];
    expect(nameInput).toContain("aria-describedby=");
    // Règles du pseudo en aide discrète (hint), traduites.
    expect(html).toContain("profile-hint");
  });
});

describe("/signin — encart confidentialité", () => {
  it("monté sous le bouton Discord", () => {
    const src = readFileSync("app/signin/page.tsx", "utf8");
    expect(src).toMatch(/<DiscordAuthBlock[\s\S]*<AuthPrivacyNote \/>/);
  });

  it("4 locales : traduit, lien /privacy, contact du responsable de traitement", () => {
    for (const locale of ["zh", "en", "fr", "ru"] as const) {
      const html = renderIn(h(AuthPrivacyNote, {}), locale);
      expect(html).toContain('href="/privacy"');
      // Demande RGPD 16/12/2026 : contact = formulaire du site, aucun e-mail.
      expect(html).toContain('href="/feedback"');
      expect(html).not.toContain("mailto:");
      if (locale !== "zh") expect(html).not.toMatch(/[\u4e00-\u9fff]/);
    }
    const fr = renderIn(h(AuthPrivacyNote, {}), "fr");
    expect(fr).toContain("RGPD");
    expect(fr).toContain("Aucune donnée superflue");
    expect(fr).toContain("équipe WS ATLAS (formulaire de contact)");
  });
});
