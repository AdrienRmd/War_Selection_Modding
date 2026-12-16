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
import { linkedPlayer } from "@/lib/player-favorites-server";
import { PlayerLinkPanel } from "@/components/player-fav/player-link-panel";
import "../player-fav.css";
import { accountProvider } from "@/lib/discord-auth-server";
import { isNoreplyEmail } from "@/lib/discord-auth";
import { DiscordIcon } from "@/components/auth/discord-button";
import { AccountSectionHead } from "@/components/account/section-head";
import { ArrowRight, Gavel, LogOut, ShieldCheck, TriangleAlert } from "lucide-react";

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
  const [counts, link, player] = await Promise.all([
    creationCounts(user.userId),
    accountProvider(user.userId),
    // 0033 — joueur lié (null : aucun, ou migration pas encore appliquée).
    linkedPlayer(user.userId).catch(() => null),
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
        {/* Refonte 10/12/2026 (présentation seule) : colonne principale
            Identité → Créations ; colonne latérale Sécurité & sessions →
            Administration ; zone sensible isolée en pied de page, séparée de
            la déconnexion. Ordre DOM = ordre de lecture mobile. */}
        <div className="account-page">
          <div className="account-main">
            {/* Identité (avatar, pseudo, @Discord, badges, langue). */}
            <ProfileForm
              initial={{
                displayName: user.displayName,
                hasAvatar: !!user.avatarKey,
                locale: user.locale ?? null,
                discordUsername: link.discordUsername,
                admin,
              }}
            />
            <PlayerLinkPanel initial={player} />
            <CreationHub counts={counts} />
          </div>
          <aside className="account-aside">
            <section
              className="panel account-section account-sessions"
              aria-labelledby="account-security-title"
            >
              <AccountSectionHead
                id="account-security-title"
                icon={<ShieldCheck size={18} />}
                title="安全与会话"
                text="账号的登录方式与会话管理。"
              />
              <dl className="account-facts">
                {/* Compte Discord sans email libre : adresse technique
                    (<id>@users.noreply.local) masquée, elle n'est pas joignable. */}
                {!isNoreplyEmail(user.email) && (
                  <div>
                    <dt>
                      <T text="邮箱" />
                    </dt>
                    <dd>{user.email}</dd>
                  </div>
                )}
                <div className="account-discord-link" data-auth-provider="discord">
                  <dt>
                    <T text="登录方式" />
                  </dt>
                  <dd>
                    <strong>
                      <DiscordIcon size={16} />
                      {link.discordUsername ? `Discord — @${link.discordUsername}` : "Discord"}
                    </strong>
                  </dd>
                </div>
              </dl>
              <div className="account-session-actions">
                <a className="button" href={chatGPTSignOutPath("/account")} target="_top">
                  <LogOut size={16} aria-hidden="true" />
                  <T text="退出登录" />
                </a>
                <SignOutAllButton className="button account-signout-all" />
              </div>
              <p className="account-note">
                <T text="退出所有设备会立即结束此账号在所有设备上的会话。" />
              </p>
            </section>
            {admin && (
              <section
                className="panel account-section account-admin"
                aria-labelledby="account-admin-title"
              >
                <AccountSectionHead
                  id="account-admin-title"
                  icon={<Gavel size={18} />}
                  title="管理"
                  text="此账号可以审核地图与 Mod 投稿。"
                />
                <Link className="button account-admin-link" href="/admin">
                  <T text="打开管理员审核台" />
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </section>
            )}
          </aside>
          {/* SB4 — suppression de compte : zone sensible isolée en bas de
              page, loin de la déconnexion ; confirmation par saisie du pseudo. */}
          <section className="account-danger" aria-labelledby="account-danger-title">
            <h2 id="account-danger-title" className="account-danger-title">
              <TriangleAlert size={16} aria-hidden="true" />
              <T text="危险区域" />
            </h2>
            <DeleteAccountForm displayName={user.displayName} />
          </section>
        </div>
      </main>
      <AtlasFooter />
    </>
  );
}
