import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { AtlasHeader, AtlasFooter, PageTitle } from "@/components/atlas-shell";
import { SignInForm } from "@/components/auth/signin-form";
import { safeRelativeReturnPath } from "@/lib/safe-return-path";
import { oauthErrorMessage } from "@/lib/discord-auth";
import { T } from "@/components/i18n";

export const dynamic = "force-dynamic";
// Page d'authentification : hors index (noindex, follow) et canonical propre
// (sinon elle hériterait du canonical « / » du layout racine).
export async function generateMetadata(): Promise<Metadata> {
  return {
    ...(await pageMetadata("signin", "/signin")),
    robots: { index: false, follow: true },
  };
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ return_to?: string; error?: string }>;
}) {
  const params = await searchParams;
  const returnTo = safeRelativeReturnPath(params.return_to || "/");
  // Retour d'échec Discord (/signin?error=oauth_*) : message i18n seul, jamais
  // de détail technique ; clé inconnue → aucun bandeau.
  const oauthError = oauthErrorMessage(params.error);
  if (await getChatGPTUser()) redirect(returnTo);
  return (
    <>
      <AtlasHeader />
      <main className="shell">
        <PageTitle
          eyebrow="ACCOUNT ACCESS"
          title="登录 WS ATLAS。"
          text="使用 Discord 或邮箱登录，继续投稿与管理你的作品。"
        />
        <div className="auth-layout">
          {oauthError && (
            <div className="notice error auth-oauth-error" role="alert">
              <T text={oauthError} />
            </div>
          )}
          <SignInForm returnTo={returnTo} />
        </div>
      </main>
      <AtlasFooter />
    </>
  );
}
