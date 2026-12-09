import { requireChatGPTUser, chatGPTSignOutPath } from "@/app/chatgpt-auth";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { isAdmin } from "@/lib/atlas-server";
import { AtlasHeader, AtlasFooter, PageTitle } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import Link from "@/components/site-link";
import { SignOutAllButton } from "@/components/auth/signout-all-button";
import { ChangePasswordForm } from "@/components/account/change-password-form";
import { CreationHub } from "@/components/account/creation-hub";
import { ProfileForm } from "@/components/account/profile-form";
import { DeleteAccountForm } from "@/components/account/delete-account-form";
import { creationCounts } from "@/lib/account-server";
import { accountProvider } from "@/lib/discord-auth-server";
import {
  DISCORD_LINK_CN,
  DISCORD_MANAGED_PASSWORD_CN,
  discordLinkPath,
  isNoreplyEmail,
  oauthErrorMessage,
} from "@/lib/discord-auth";
import { DiscordIcon } from "@/components/auth/discord-button";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("account");
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireChatGPTUser("/account");
  // Retour d'échec de la liaison Discord (/account?error=<clé>) : clés de
  // OAUTH_ERROR_KEYS seulement (liste blanche), message i18n, jamais de
  // détail technique ; affiché à un utilisateur connecté uniquement
  // (requireChatGPTUser redirige les anonymes avant).
  const linkError = oauthErrorMessage((await searchParams).error);
  const admin = isAdmin(user);
  // Même source que GET /api/auth/me (provider, discord_username,
  // has_password) ; tolérant pré-0020 (→ email + mot de passe).
  const [counts, link] = await Promise.all([
    creationCounts(user.userId, admin),
    accountProvider(user.userId),
  ]);
  return (
    <>
      <AtlasHeader />
      <main className="shell">
        <PageTitle
          eyebrow="ACCOUNT"
          title="我的账号"
          text="查看账号资料、追踪创作状态、修改密码并管理登录会话。"
        />
        <div className="auth-layout">
          {linkError && (
            <div className="notice error auth-oauth-error" role="alert">
              <T text={linkError} />
            </div>
          )}
          <ProfileForm
            initial={{
              displayName: user.displayName,
              hasAvatar: !!user.avatarKey,
              locale: user.locale ?? null,
            }}
          />
          <section className="panel">
            <h2>
              <T text="账号信息" />
            </h2>
            {/* Compte Discord sans email libre : adresse technique
                (<id>@users.noreply.local) masquée, elle n'est pas joignable. */}
            {!isNoreplyEmail(user.email) && (
              <p className="meta">
                <T text="邮箱" />：<strong>{user.email}</strong>
              </p>
            )}
            {link.provider === "discord" && (
              <p className="meta account-discord-link" data-auth-provider="discord">
                <T text="登录方式" />：
                <strong>
                  <DiscordIcon size={16} />
                  {link.discordUsername ? `Discord — @${link.discordUsername}` : "Discord"}
                </strong>
              </p>
            )}
            {/* Liaison EXPLICITE (décision utilisateur 09/12) : uniquement
                si le compte n'a pas encore de discord_id. La route start
                (mode=link) exige la session et force le retour sur /account. */}
            {link.provider !== "discord" && (
              <p className="account-discord-actions">
                <a
                  className="button account-discord-link-button"
                  href={discordLinkPath()}
                  data-auth-provider="discord"
                >
                  <DiscordIcon size={16} />
                  <span>
                    <T text={DISCORD_LINK_CN} />
                  </span>
                </a>
              </p>
            )}
            {admin && (
              <p>
                <span className="status admin">
                  <T text="管理员" />
                </span>
              </p>
            )}
          </section>
          <CreationHub counts={counts} />
          {link.hasPassword ? (
            <ChangePasswordForm />
          ) : (
            // Compte créé par Discord : mot de passe aléatoire inutilisable,
            // un formulaire de changement serait voué à l'échec.
            <section className="panel">
              <h2>
                <T text="修改密码" />
              </h2>
              <p className="meta muted">
                <T text={DISCORD_MANAGED_PASSWORD_CN} />
              </p>
            </section>
          )}
          {admin && (
            <section className="panel">
              <h3>
                <T text="管理" />
              </h3>
              <p className="meta muted">
                <T text="此账号可以审核地图与 Mod 投稿。" />
              </p>
              <Link className="button primary" href="/admin">
                <T text="打开管理员审核台" />
              </Link>
            </section>
          )}
          <section className="panel">
            <h3>
              <T text="登录会话" />
            </h3>
            <div className="review-buttons">
              <a className="account-link" href={chatGPTSignOutPath("/account")} target="_top">
                <T text="退出登录" />
              </a>
              <SignOutAllButton />
            </div>
          </section>
          {/* SB4 — suppression de compte : en bas de page, zone danger
              distincte, confirmation par saisie du pseudo. */}
          <DeleteAccountForm displayName={user.displayName} />
        </div>
      </main>
      <AtlasFooter />
    </>
  );
}
