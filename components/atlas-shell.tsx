import Link from "@/components/site-link";
import { ArrowUpRight } from "lucide-react";
import { LanguageSwitcher, T } from "@/components/i18n";
import { Tk } from "@/components/i18n-catalog";
import { AtlasNav } from "@/components/atlas-nav";
import { AccountMenu } from "@/components/account-menu";
import { SiteFooter } from "@/components/site-footer";
import { identity } from "@/lib/atlas-server";
import { VIEWER_ATTR, viewerTag } from "@/lib/vote-sync";
import { chatGPTSignInPath, chatGPTSignOutPath } from "@/app/chatgpt-auth";

/** Shell WS ATLAS (refonte M0, 05/12/2026) : barre de navigation en verre
 *  (seul usage du glassmorphism avec panneaux/tooltips), pilule ambre
 *  WS ATLAS · REPLAY en tête, menu repliable < 1100 px. Styles : app/ds/ds.css
 *  (.atlas-shell-*). Les exports AtlasHeader / AtlasFooter / PageTitle sont
 *  conservés (37 pages consommatrices). */
export async function AtlasHeader() {
  // 0031 — l'entrée /admin apparaît aussi pour les modérateurs (poste filtré).
  const { user, moderator } = await identity();
  return (
    <>
      <a className="ds-skip" href="#ds-content">
        <Tk k="common.skipToContent" />
      </a>
      <LanguageSwitcher />
      {/* Empreinte du lecteur (jamais l'id brut) : lie le filet de vote
          localStorage au compte (lib/vote-sync.ts, revue R1). */}
      {user ? <span hidden {...{ [VIEWER_ATTR]: viewerTag(user.userId) }} /> : null}
      {/* data-auth (QA R1 n°1, P0) : l'état connecté pilote le budget de
          largeur de la nav en CSS — le menu compte (avatar + pseudo) fait
          ~150 px contre 88 px pour « Se connecter » ; libellé « Labo de
          bataille » raccourci et pseudo borné tant que la place manque. */}
      <header className="atlas-shell-header" data-ds-shell="" data-auth={user ? "in" : "out"}>
        <div className="atlas-shell-bar">
          <Link className="atlas-shell-brand" href="/" aria-label="WS ATLAS">
            <img className="atlas-emblem" src="/atlas-emblem-96.png" alt="" width={36} height={36} />
            <span className="atlas-shell-wordmark">
              WS <b>ATLAS</b>
              <small>WAR SELECTION · FIELD ARCHIVE</small>
            </span>
          </Link>
          <AtlasNav />
          <div className="atlas-shell-actions header-actions">
            {user ? (
              <AccountMenu
                displayName={user.displayName}
                avatarKey={user.avatarKey ?? null}
                admin={moderator}
                signOutHref={chatGPTSignOutPath()}
              />
            ) : (
              <a className="account-link atlas-shell-signin" href={chatGPTSignInPath("/")} target="_top">
                <Tk k="nav.signIn" />
              </a>
            )}
            <Link href="/submit" className="atlas-shell-submit">
              <span className="atlas-shell-submit-label">
                <Tk k="nav.submit" />
              </span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>
      <span id="ds-content" tabIndex={-1} className="ds-skip-target" />
    </>
  );
}
export function AtlasFooter() {
  return <SiteFooter />;
}
export function PageTitle({
  eyebrow,
  title,
  text,
}: {
  eyebrow: string;
  title: string;
  text: string;
}) {
  return (
    <div className="page-title">
      <p className="eyebrow">
        <T text={eyebrow} />
      </p>
      <h1>
        <T text={title} />
      </h1>
      <p className="muted">
        <T text={text} />
      </p>
    </div>
  );
}
