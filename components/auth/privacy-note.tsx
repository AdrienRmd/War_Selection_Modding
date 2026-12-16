import { ShieldCheck } from "lucide-react";
import { T } from "@/components/i18n";
import Link from "@/components/site-link";

// Encart confidentialité sous le bouton Discord de /signin (09/12/2026).
// Wording HONNÊTE, aligné sur ce que le code stocke réellement
// (lib/discord-auth-server.ts : USER_COLUMNS + discord_username, gotrue_id,
// locale, avatar en R2) — détail complet dans /privacy (lib/legal.ts).
// Contact du responsable de traitement = formulaire du site (/feedback,
// messages privés) — demande RGPD du 16/12/2026 : aucune donnée nominative.
export const PRIVACY_CONTACT_PATH = "/feedback";

export function AuthPrivacyNote() {
  return (
    <aside className="auth-privacy" aria-labelledby="auth-privacy-title">
      <p className="auth-privacy-title" id="auth-privacy-title">
        <ShieldCheck size={16} aria-hidden="true" />
        <T text="不收集多余的数据" />
      </p>
      <ul>
        <li>
          <T text="仅保存账号所需的信息：Discord 账号 ID、用户名、头像，以及 Discord 提供的已验证邮箱（如有，不公开）。" />
        </li>
        <li>
          <T text="无追踪、无广告、无统计脚本；数据不出售，也不与第三方共享（登录只经过 Discord 与 War Selection 联赛的认证服务）。" />
        </li>
        <li>
          <T text="你可以随时在账号页删除账号及其数据。" />
        </li>
      </ul>
      <p className="auth-privacy-rights">
        <T text="依据 GDPR，你享有访问、更正与删除个人数据的权利。数据处理负责人：" />{" "}
        <Link href={PRIVACY_CONTACT_PATH}>
          <T text="WS ATLAS 团队（联系表单）" />
        </Link>
        {" · "}
        <Link href="/privacy">
          <T text="阅读隐私政策" />
        </Link>
      </p>
    </aside>
  );
}
