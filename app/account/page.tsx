import { requireChatGPTUser, chatGPTSignOutPath } from "@/app/chatgpt-auth";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { isAdmin } from "@/lib/atlas-server";
import { AtlasHeader, AtlasFooter, PageTitle } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import Link from "@/components/site-link";
import { SignOutAllButton } from "@/components/auth/signout-all-button";
import { CreationHub } from "@/components/account/creation-hub";
import { ProfileForm } from "@/components/account/profile-form";
import { DeleteAccountForm } from "@/components/account/delete-account-form";
import { creationCounts } from "@/lib/account-server";
import { accountProvider } from "@/lib/discord-auth-server";
import { isNoreplyEmail } from "@/lib/discord-auth";
import { DiscordIcon } from "@/components/auth/discord-button";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("account");
}

// Discord uniquement (09/12/2026) : plus de changement de mot de passe ni de
// liaison Discord (tout compte est un compte Discord) ; la fiche montre
// l'identité Discord (@pseudo + avatar du profil) et les sessions.
export default async function AccountPage() {
  const user = await requireChatGPTUser("/account");
  const admin = isAdmin(user);
  // Même source que GET /api/auth/me (provider, discord_username).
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
          text="查看账号资料、追踪创作状态并管理登录会话。"
        />
        <div className="auth-layout">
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
            {admin && (
              <p>
                <span className="status admin">
                  <T text="管理员" />
                </span>
              </p>
            )}
          </section>
          <CreationHub counts={counts} />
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
