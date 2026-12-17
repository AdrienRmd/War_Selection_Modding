import { requireChatGPTUser } from "@/app/chatgpt-auth";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import { PageHero } from "@/components/pages-ds/page-hero";
import { CreationSwitch } from "@/components/creation-tabs";
import { ModEditor } from "@/components/mod-editor";
import { identity } from "@/lib/atlas-server";
import "../../pages-ds.css";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("submitMod");
}

export default async function SubmitMod() {
  await requireChatGPTUser("/submit/mod");
  const { admin } = await identity();
  return (
    <>
      <AtlasHeader />
      <main className="shell">
        {/* m19-herorevert (17/12/2026) : titre simple, sans décor ni balayage
            (retour à l'état d'avant le 12/12, demande Adrien). */}
        <PageHero
          eyebrow={<T text="共建资料库 / MOD 投稿" />}
          title={<T text="分享你的 Mod，让新玩法被发现。" />}
          lead={<T text="提供真实分享码、清晰使用说明与授权信息，审核通过后加入社区资料库。" />}
        />
        <CreationSwitch active="mods" />
        <ModEditor admin={admin} />
      </main>
      <AtlasFooter />
    </>
  );
}
