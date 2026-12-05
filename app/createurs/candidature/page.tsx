import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import { Tk } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import { PageHero } from "@/components/pages-ds/page-hero";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { CreatorApplicationForm } from "@/components/creator-application-form";
import { pageMetadata } from "@/lib/page-metadata";
import { LogIn, UserPlus, ShieldCheck } from "lucide-react";
import "../../pages-ds.css";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return pageMetadata("creatorApply");
}

const RETURN_TO = encodeURIComponent("/createurs/candidature");

/** Page /createurs/candidature — formulaire « devenir créateur ».
 *  Visiteur NON connecté (décision 08/11) : au lieu d'une redirection
 *  brute vers /signin, un état dédié explique les 2 étapes (1. compte,
 *  2. examen par les administrateurs) avec retour vers la candidature.
 *  Les boutons pointent vers /signin et /signup avec return_to — passer
 *  par /account anonyme perdrait le retour (requireChatGPTUser("/account")).
 *  Connecté : formulaire inchangé. */
export default async function CreatorApplyPage() {
  const user = await getChatGPTUser();
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        <PageHero
          eyebrow={<Tk k="pages.creators.applyEyebrow" />}
          title={<Tk k="pages.creators.applyTitle" />}
          lead={<Tk k="pages.creators.applyLead" />}
        />
        {user ? (
          <CreatorApplicationForm defaultName={user.displayName} />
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
                    <T text="创建账号或登录" />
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
              <a className="pg-btn pg-btn--primary" href={`/signin?return_to=${RETURN_TO}`}>
                <LogIn size={16} aria-hidden="true" />
                <T text="登录" />
              </a>
              <a className="pg-btn" href={`/signup?return_to=${RETURN_TO}`}>
                <UserPlus size={16} aria-hidden="true" />
                <T text="创建账号" />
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
