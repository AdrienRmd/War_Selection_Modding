import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import { Tk } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import { PageHero } from "@/components/pages-ds/page-hero";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { CreatorApplicationForm } from "@/components/creator-application-form";
import { pageMetadata } from "@/lib/page-metadata";
import { ShieldCheck } from "lucide-react";
import { DiscordIcon } from "@/components/auth/discord-button";
import { DISCORD_LOGIN_CN, discordStartPath } from "@/lib/discord-auth";
import "../../pages-ds.css";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return pageMetadata("creatorApply");
}

const RETURN_TO = "/createurs/candidature";

/** Page /createurs/candidature — formulaire « devenir créateur ».
 *  Visiteur NON connecté (décision 08/11) : au lieu d'une redirection
 *  brute vers /signin, un état dédié explique les 2 étapes (1. compte,
 *  2. examen par les administrateurs) avec retour vers la candidature.
 *  Discord uniquement (09/12/2026) : un seul bouton, GET direct vers la route
 *  start Discord avec return_to (le premier passage crée le compte) — passer
 *  par /account anonyme perdrait le retour (requireChatGPTUser("/account")).
 *  Connecté : formulaire inchangé. */
export default async function CreatorApplyPage() {
  const user = await getChatGPTUser();
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page pg-page-plain">
        <PageHero
          eyebrow={<Tk k="pages.creators.applyEyebrow" />}
          title={<Tk k="pages.creators.applyTitle" />}
          lead={<Tk k="pages.creators.applyLead" />}
        />
        {user ? (
          <Reveal index={1}>
            <CreatorApplicationForm defaultName={user.displayName} />
          </Reveal>
        ) : (
          <Reveal index={1}>
          <section className="pg-card pg-apply-card">
            <h2>
              <T text="两步即可申请" />
            </h2>
            <ol className="pg-steps">
              <li>
                <span className="pg-step-num" aria-hidden="true">1</span>
                <div className="pg-step-body">
                  <p className="pg-step-title">
                    <T text="使用 Discord 登录" />
                  </p>
                  <p className="pg-muted">
                    <T text="需要一个 WS ATLAS 账号来提交和管理你的创作者档案。" />
                  </p>
                </div>
              </li>
              <li>
                <span className="pg-step-num" aria-hidden="true">2</span>
                <div className="pg-step-body">
                  <p className="pg-step-title">
                    <T text="填写并提交申请" />
                  </p>
                  <p className="pg-muted">
                    <T text="管理员会审核名称、简介、社交链接与作品，通过后你的公开页面随即上线。" />
                  </p>
                </div>
              </li>
            </ol>
            <p className="pg-own">
              <ShieldCheck size={14} aria-hidden="true" />
              <T text="所有申请都由人工审核，通常需要几天时间。" />
            </p>
            <div className="pg-row">
              <a
                className="pg-btn pg-btn--primary"
                href={discordStartPath(RETURN_TO)}
                data-auth-provider="discord"
              >
                <DiscordIcon size={16} />
                <T text={DISCORD_LOGIN_CN} />
              </a>
            </div>
          </section>
          </Reveal>
        )}
      </main>
      <AtlasFooter />
    </>
  );
}
