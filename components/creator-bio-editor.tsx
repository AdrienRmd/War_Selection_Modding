"use client";
/** « Ma présentation » — éditeur de bio créateur sur /submissions (m12-ui,
 *  17/12/2026). Self-service : le titulaire d'un profil créateur PUBLIÉ
 *  édite le texte affiché sur « Tous les créateurs ».
 *
 *  Contrat (lane m13-api) :
 *   - GET  /api/creators/me → 200 `{id, name, bio}` ; 404 = pas de profil
 *     publié → le bloc reste MASQUÉ (tout autre échec aussi : pas de bruit).
 *   - PATCH /api/creators/me `{bio}` → 200 `{ok:true, bio}` (bio assainie
 *     côté serveur, renvoyée et réaffichée telle quelle).
 *  Erreurs PATCH (401/413/429/4xx/réseau) : message catalogue discret sous
 *  le bouton, jamais le texte brut du serveur, jamais de crash. La limite
 *  500 est un confort d'édition : le serveur reste juge (sanitize + slice). */
import { useEffect, useId, useState } from "react";
import { Check, ExternalLink, UserRound } from "lucide-react";
import Link from "@/components/site-link";
import { Button } from "@/components/ui/button";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";

/** Miroir client de CREATOR_BIO_MAX (lib/creators-server.ts, module serveur). */
export const BIO_MAX = 500;

type Me = { id: string; name: string; bio: string };

/** Clé catalogue d'un échec de PATCH /api/creators/me. */
export function bioErrorKey(status: number): CatalogKey {
  if (status === 401) return "creations.bio.errors.signIn";
  if (status === 413 || status === 400) return "creations.bio.errors.tooLong";
  if (status === 429) return "creations.bio.errors.rateLimited";
  return "creations.bio.errors.generic";
}

/** Compte en points de code (comme `slice` côté serveur sur la plupart des
 *  textes ; les emoji comptent pour 1 dans l'interface). */
export function bioLength(text: string): number {
  return Array.from(text).length;
}

export function CreatorBioEditor() {
  const t = useT();
  const fieldId = useId();
  const hintId = `${fieldId}-hint`;
  const countId = `${fieldId}-count`;
  const [me, setMe] = useState<Me | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<CatalogKey | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const c = new AbortController();
    fetch("/api/creators/me", { signal: c.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) return; // 404 (pas de profil publié), 401… → bloc masqué
        const d = (await r.json()) as Partial<Me>;
        if (c.signal.aborted || typeof d.id !== "string") return;
        const profile = { id: d.id, name: String(d.name ?? ""), bio: String(d.bio ?? "") };
        setMe(profile);
        setDraft(profile.bio);
      })
      .catch(() => {
        /* réseau / JSON invalide : bloc masqué */
      });
    return () => c.abort();
  }, []);

  if (!me) return null;

  const length = bioLength(draft);
  const over = length > BIO_MAX;
  const dirty = draft.trim() !== me.bio.trim();

  async function save() {
    if (!me || saving || over) return;
    if (!dirty) {
      setError(null);
      setSaved(false);
      return;
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const r = await fetch("/api/creators/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bio: draft }),
      });
      if (!r.ok) {
        setError(bioErrorKey(r.status));
        return;
      }
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; bio?: unknown };
      const bio = typeof d.bio === "string" ? d.bio : draft.trim();
      setMe({ ...me, bio });
      setDraft(bio);
      setSaved(true);
    } catch {
      setError("creations.bio.errors.generic");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="mc-bio"
      aria-labelledby={`${fieldId}-title`}
      data-state={over ? "over" : dirty ? "dirty" : "clean"}
    >
      <header className="mc-bio-head">
        <span className="mc-bio-badge" aria-hidden="true">
          <UserRound size={18} />
        </span>
        <div className="mc-bio-heading">
          <h2 id={`${fieldId}-title`} className="mc-bio-title">
            {t("creations.bio.title")}
          </h2>
          <p className="mc-bio-name">{me.name}</p>
        </div>
        <Link className="mc-bio-profile" href={`/createurs/${me.id}`}>
          {t("creations.bio.viewProfile")} <ExternalLink size={14} aria-hidden="true" />
        </Link>
      </header>
      <p id={hintId} className="mc-bio-hint">
        {t("creations.bio.hint", { max: BIO_MAX })}
      </p>
      <form
        className="mc-bio-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <textarea
          id={fieldId}
          aria-label={t("creations.bio.label")}
          className="mc-bio-input"
          value={draft}
          rows={5}
          placeholder={t("creations.bio.placeholder")}
          aria-describedby={`${hintId} ${countId}`}
          aria-invalid={over || undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setSaved(false);
            setError(null);
          }}
        />
        <div className="mc-bio-foot">
          <span
            id={countId}
            className="mc-bio-count"
            data-over={over || undefined}
            aria-live="polite"
          >
            {t("creations.bio.count", { n: length, max: BIO_MAX })}
          </span>
          <p className="mc-bio-feedback" role={error ? "alert" : "status"} aria-live="polite">
            {error ? (
              t(error, { max: BIO_MAX })
            ) : over ? (
              t("creations.bio.errors.tooLong", { max: BIO_MAX })
            ) : saved ? (
              <>
                <Check size={14} aria-hidden="true" /> {t("creations.bio.saved")}
              </>
            ) : null}
          </p>
          <Button type="submit" disabled={saving || over || !dirty} aria-busy={saving}>
            {saving ? t("creations.bio.saving") : t("creations.bio.save")}
          </Button>
        </div>
      </form>
    </section>
  );
}
