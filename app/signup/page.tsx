import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { AtlasHeader, AtlasFooter, PageTitle } from "@/components/atlas-shell";
import { SignUpForm } from "@/components/auth/signup-form";
import { safeRelativeReturnPath } from "@/lib/safe-return-path";

export const dynamic = "force-dynamic";
// Page d'authentification : hors index (noindex, follow) et canonical propre
// (sinon elle hériterait du canonical « / » du layout racine).
export async function generateMetadata(): Promise<Metadata> {
  return {
    ...(await pageMetadata("signup", "/signup")),
    robots: { index: false, follow: true },
  };
}

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ return_to?: string }>;
}) {
  const returnTo = safeRelativeReturnPath((await searchParams).return_to || "/");
  if (await getChatGPTUser()) redirect(returnTo);
  return (
    <>
      <AtlasHeader />
      <main className="shell">
        <PageTitle
          eyebrow="ACCOUNT ACCESS"
          title="创建你的账号。"
          text="注册后即可投稿地图与 Mod，并管理你的作品。"
        />
        <div className="auth-layout">
          <SignUpForm returnTo={returnTo} />
        </div>
      </main>
      <AtlasFooter />
    </>
  );
}
