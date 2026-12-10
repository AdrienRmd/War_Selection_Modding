"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, ImagePlus, Undo2, UserRound, X } from "lucide-react";
import { T, useI18n } from "@/components/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DiscordIcon } from "@/components/auth/discord-button";
import { AccountSectionHead } from "@/components/account/section-head";
import {
  AVATAR_IMPORT_RESULT_PARAM,
  avatarImportMessage,
  DISCORD_AVATAR_IMPORT_PATH,
} from "@/lib/discord-auth";
import { displayNameIssue, initialsOf, type AccountLocale } from "@/lib/profile";

// Profil du compte (refonte 09/12/2026) :
//  - bloc identité : avatar rond (aperçu immédiat du fichier choisi), pseudo,
//    @pseudo Discord et badge « connecté avec Discord » ;
//  - actions avatar : téléverser / importer depuis Discord (flux OAuth mode
//    « avatar » : POST fetch same-origin → { url } → location.assign, cf.
//    startDiscordAvatarImport) / retirer ;
//  - pseudo avec aide discrète (règles en hint relié par aria-describedby,
//    erreur inline seulement après saisie) ;
//  - langue du compte en segmented control (radios natifs, clavier OK).
// Le client recopie les règles serveur (lib/profile.ts, source unique) pour un
// retour immédiat, mais le serveur revalide tout — jamais confiance au client.

const LOCALE_OPTIONS: ReadonlyArray<{ value: AccountLocale; label: string; lang: string }> = [
  { value: "zh", label: "中文", lang: "zh-CN" },
  { value: "en", label: "English", lang: "en" },
  { value: "fr", label: "Français", lang: "fr" },
];
const NAME_MAX = 40;
const AVATAR_ENDPOINT = "/api/account/avatar";
const AVATAR_IMPORT_FAILED_PATH = `/account?${AVATAR_IMPORT_RESULT_PARAM}=failed`;

/** Cible de navigation renvoyée par POST /api/auth/discord/avatar : chemin
 *  relatif du site (« /… », jamais « //… ») ou URL https absolue (gotrue).
 *  Tout le reste → null (repli /account?avatar=failed). */
export function avatarImportTarget(body: unknown): string | null {
  const url =
    body && typeof body === "object" && "url" in body ? (body as { url: unknown }).url : null;
  if (typeof url !== "string" || !url) return null;
  if (url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\")) return url;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** Fix B1 (09/12/2026) : la CSP `form-action 'self'` bloquait (Chrome) le 302
 *  vers gotrue d'un POST de formulaire. On appelle la route en fetch
 *  same-origin (Origin envoyé, cookie atlas_oauth posé par la réponse), puis
 *  on navigue par script — non soumis à form-action. Toujours une navigation :
 *  401 → /signin?return_to, erreur/réponse inattendue → /account?avatar=failed. */
export async function startDiscordAvatarImport(
  fetchImpl: typeof fetch,
  assign: (url: string) => void,
): Promise<void> {
  let target: string | null = null;
  try {
    const res = await fetchImpl(DISCORD_AVATAR_IMPORT_PATH, {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    target = avatarImportTarget(await res.json().catch(() => null));
  } catch {
    target = null;
  }
  assign(target ?? AVATAR_IMPORT_FAILED_PATH);
}

export function ProfileForm({
  initial,
}: {
  initial: {
    displayName: string;
    hasAvatar: boolean;
    locale: string | null;
    discordUsername: string | null;
    admin?: boolean;
  };
}) {
  const router = useRouter();
  const { locale: uiLocale, setLocale } = useI18n();
  const ids = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [name, setName] = useState(initial.displayName);
  const [nameTouched, setNameTouched] = useState(false);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [avatarBroken, setAvatarBroken] = useState(false);
  // Cache-buster de l'aperçu : /api/account/avatar est servi en
  // « private, max-age=60 » ; après un import ou un enregistrement on force
  // le rechargement de l'image (la route ignore la query).
  const [avatarVersion, setAvatarVersion] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<ReturnType<typeof avatarImportMessage>>(null);
  const [accountLocale, setAccountLocale] = useState<AccountLocale | null>(
    initial.locale === "zh" || initial.locale === "en" || initial.locale === "fr"
      ? initial.locale
      : null,
  );

  // Retour du flux « importer depuis Discord » (/account?avatar=…) : message
  // affiché une fois, puis paramètre retiré de l'URL (rechargement neutre).
  // setState différé en macrotâche (règle react-hooks/set-state-in-effect,
  // même convention que components/update-banner.tsx).
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(AVATAR_IMPORT_RESULT_PARAM)) return;
    const notice = avatarImportMessage(url.searchParams.get(AVATAR_IMPORT_RESULT_PARAM));
    // URL nettoyée DANS le timer : sous StrictMode (double effet en dev), le
    // premier passage annulé laisse le paramètre au second.
    const timer = setTimeout(() => {
      url.searchParams.delete(AVATAR_IMPORT_RESULT_PARAM);
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      if (!notice) return;
      setImportNotice(notice);
      if (notice.result === "ok") {
        setAvatarBroken(false);
        setAvatarVersion(String(Date.now()));
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Retour arrière depuis gotrue (bfcache) : la page est restaurée avec
  // importing=true → on réactive le bouton d'import.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setImporting(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // Libère l'URL blob de l'aperçu local.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const nameIssue = nameTouched ? displayNameIssue(name.trim()) : null;
  const hasAvatar = initial.hasAvatar || importNotice?.result === "ok";
  const avatarSrc = preview
    ? preview
    : hasAvatar && !removeAvatar && !avatarBroken
      ? `${AVATAR_ENDPOINT}${avatarVersion ? `?v=${avatarVersion}` : ""}`
      : null;

  function onFileChange() {
    const file = fileRef.current?.files?.[0] || null;
    setRemoveAvatar(false);
    setSaved(false);
    setError("");
    if (!file) return setPreview(null);
    if (file.type !== "image/png" && file.type !== "image/jpeg") {
      setPreview(null);
      return setError("头像只接受 PNG 或 JPEG 图片。");
    }
    if (file.size > 2 * 1024 * 1024) {
      setPreview(null);
      return setError("头像不能超过 2 MB。");
    }
    setPreview(URL.createObjectURL(file));
  }

  function clearFile() {
    if (fileRef.current) fileRef.current.value = "";
    setPreview(null);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const displayName = String(data.get("displayName") || "").trim();
    const avatar = fileRef.current?.files?.[0] || null;
    const removing = removeAvatar && !avatar;
    const localeChanged = accountLocale !== initial.locale;
    setNameTouched(true);
    if (!avatar && !removing && displayName === initial.displayName && !localeChanged) {
      setError("没有需要更新的内容。");
      return;
    }
    const issue = displayNameIssue(displayName);
    if (issue) return setError(issue);
    if (avatar) {
      if (avatar.type !== "image/png" && avatar.type !== "image/jpeg")
        return setError("头像只接受 PNG 或 JPEG 图片。");
      if (avatar.size > 2 * 1024 * 1024) return setError("头像不能超过 2 MB。");
    }
    setBusy(true);
    setError("");
    setSaved(false);
    data.set("displayName", displayName);
    if (removing) data.set("removeAvatar", "true");
    if (accountLocale) data.set("locale", accountLocale);
    try {
      const r = await fetch("/api/account/profile", { method: "PATCH", body: data });
      const d = (await r.json().catch(() => ({}))) as {
        error?: string;
        user?: { displayName: string; locale?: string | null };
      };
      if (!r.ok) {
        setError(d.error || "修改失败，请稍后重试。");
        setBusy(false);
        return;
      }
      setName(d.user?.displayName ?? displayName);
      setSaved(true);
      setRemoveAvatar(false);
      clearFile();
      if (avatar) {
        setAvatarBroken(false);
        setAvatarVersion(String(Date.now()));
      }
      setBusy(false);
      // Le choix de langue s'applique aussi immédiatement sur cet appareil
      // (cookie via setLocale) et suivra le compte sur les nouveaux appareils.
      if (accountLocale && accountLocale !== uiLocale) setLocale(accountLocale);
      // Re-rendu serveur de l'en-tête (nouveau pseudo / avatar).
      router.refresh();
    } catch {
      setError("修改失败，请稍后重试。");
      setBusy(false);
    }
  }

  const nameHintId = `${ids}-name-hint`;
  const nameErrorId = `${ids}-name-error`;
  const avatarHintId = `${ids}-avatar-hint`;
  const localeHintId = `${ids}-locale-hint`;

  return (
    <section className="panel account-section profile-card" aria-labelledby={`${ids}-title`}>
      <AccountSectionHead
        id={`${ids}-title`}
        icon={<UserRound size={18} />}
        title="个人资料"
        text="头像、显示名称与界面语言。"
      />

      {/* — Identité + avatar : encart compact (refonte 10/12/2026). — */}
      <div className="profile-identity-card">
        <div className="profile-identity">
          <div
            className="profile-avatar"
            data-pending={preview || removeAvatar ? "true" : undefined}
          >
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt=""
                width={88}
                height={88}
                onError={() => {
                  if (!preview) setAvatarBroken(true);
                }}
              />
            ) : (
              <span className="profile-initials" aria-hidden="true">
                {initialsOf(name)}
              </span>
            )}
          </div>
          <div className="profile-who">
            <p className="profile-name">{name.trim() || initial.displayName}</p>
            {initial.discordUsername && (
              <p className="profile-handle" translate="no">
                @{initial.discordUsername}
              </p>
            )}
            <div className="profile-badges">
              <span className="profile-badge" data-auth-provider="discord">
                <DiscordIcon size={14} />
                <T text="已通过 Discord 连接" />
              </span>
              {initial.admin && (
                <span className="profile-badge profile-badge-accent">
                  <T text="管理员" />
                </span>
              )}
            </div>
          </div>
        </div>

        {/* — Actions avatar — import Discord par fetch + navigation script
          (pas de <form> : CSP form-action 'self', cf. startDiscordAvatarImport). */}
        <div className="profile-avatar-actions" role="group" aria-describedby={avatarHintId}>
          <label className="profile-action">
            <ImagePlus size={16} aria-hidden="true" />
            <T text="上传头像" />
            <input
              ref={fileRef}
              className="ds-sr-only"
              name="avatar"
              type="file"
              accept="image/png,image/jpeg"
              form={`${ids}-profile`}
              onChange={onFileChange}
            />
          </label>
          <button
            className="profile-action"
            type="button"
            disabled={importing}
            aria-busy={importing || undefined}
            data-action="discord-avatar-import"
            onClick={() => {
              if (importing) return;
              setImporting(true);
              void startDiscordAvatarImport(fetch, (url) => window.location.assign(url));
            }}
          >
            <Download size={16} aria-hidden="true" />
            <T text="从 Discord 导入" />
          </button>
          {preview ? (
            <button
              className="profile-action profile-action-quiet"
              type="button"
              onClick={clearFile}
            >
              <X size={16} aria-hidden="true" />
              <T text="取消" />
            </button>
          ) : (
            hasAvatar && (
              <button
                className="profile-action profile-action-quiet"
                type="button"
                aria-pressed={removeAvatar}
                onClick={() => {
                  setRemoveAvatar((v) => !v);
                  setSaved(false);
                }}
              >
                {removeAvatar ? (
                  <Undo2 size={16} aria-hidden="true" />
                ) : (
                  <X size={16} aria-hidden="true" />
                )}
                <T text={removeAvatar ? "保留头像" : "移除头像"} />
              </button>
            )
          )}
        </div>
        <p className="profile-hint" id={avatarHintId}>
          {preview ? (
            <T text="新头像将在保存后生效。" />
          ) : removeAvatar ? (
            <T text="头像将在保存后移除。" />
          ) : (
            <T text="PNG 或 JPEG，不超过 2 MB；重新上传会替换当前头像。" />
          )}
        </p>
        {importNotice && (
          <div
            className={`notice${importNotice.result === "ok" ? "" : " error"}`}
            role={importNotice.result === "ok" ? "status" : "alert"}
          >
            <T text={importNotice.message} />
          </div>
        )}
      </div>

      {/* — Profil éditable — */}
      <form id={`${ids}-profile`} className="profile-form" onSubmit={submit} noValidate>
        <div className="profile-field">
          <div className="profile-field-head">
            <label htmlFor={`${ids}-name`}>
              <T text="显示名称" />
            </label>
            <span className="profile-counter" aria-hidden="true">
              {name.trim().length}/{NAME_MAX}
            </span>
          </div>
          <Input
            id={`${ids}-name`}
            name="displayName"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
            onBlur={() => setNameTouched(true)}
            required
            minLength={2}
            maxLength={NAME_MAX}
            autoComplete="nickname"
            aria-invalid={nameIssue ? true : undefined}
            aria-describedby={nameIssue ? `${nameErrorId} ${nameHintId}` : nameHintId}
          />
          {nameIssue && (
            <p className="profile-field-error" id={nameErrorId}>
              <T text={nameIssue} />
            </p>
          )}
          <p className="profile-hint" id={nameHintId}>
            <T text="公开显示在你的投稿与创作者页面上。" />{" "}
            <T text="2 到 40 个字符：文字、数字、空格和 _ . - 符号。" />
          </p>
        </div>

        <fieldset className="profile-field profile-locale" aria-describedby={localeHintId}>
          <legend>
            <T text="界面语言" />
          </legend>
          <div className="segmented">
            {LOCALE_OPTIONS.map((option) => (
              <label key={option.value} className="segmented-option" lang={option.lang}>
                <input
                  type="radio"
                  name="accountLocale"
                  value={option.value}
                  checked={accountLocale === option.value}
                  onChange={() => {
                    setAccountLocale(option.value);
                    setSaved(false);
                  }}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
          <p className="profile-hint" id={localeHintId}>
            <T text="语言偏好会保存到账号，在新设备上登录后自动应用；当前设备仍以本机选择为准。" />
          </p>
        </fieldset>

        {error && (
          <div className="notice error" role="alert">
            <T text={error} />
          </div>
        )}
        {saved && (
          <div className="notice" role="status">
            <T text="资料已更新。" />
          </div>
        )}
        <div className="profile-submit">
          <Button className="button primary" type="submit" disabled={busy}>
            <T text={busy ? "正在保存…" : "保存修改"} />
          </Button>
        </div>
      </form>
    </section>
  );
}
