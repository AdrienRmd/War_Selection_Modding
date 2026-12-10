"use client";
/** Suivi d'un feedback par référence (page /feedback) : champ ID court →
 *  GET /api/feedback/<id> ; trouvé → navigation vers la page de suivi,
 *  sinon message localisé. IDs normalisés (minuscules, sans espaces). */
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import { Button } from "@/components/ui/button";

export function FeedbackTrack() {
  const t = useT();
  const [id, setId] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState(false);

  async function open(e: React.FormEvent) {
    e.preventDefault();
    const clean = id.trim().toLowerCase();
    if (!clean || checking) return;
    setChecking(true);
    setError(false);
    try {
      const r = await fetch(`/api/feedback/${encodeURIComponent(clean)}`);
      if (r.ok) {
        window.open(`/feedback/${encodeURIComponent(clean)}`, "_top");
        return;
      }
      setError(true);
    } catch {
      setError(true);
    } finally {
      setChecking(false);
    }
  }

  return (
    <form className="feedback-track" onSubmit={open}>
      <p className="feedback-track-lead">{t("feedback.page.trackLead")}</p>
      <div className="feedback-track-form">
        <input
          type="text"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setError(false);
          }}
          placeholder={t("feedback.page.trackPlaceholder")}
          maxLength={12}
          aria-label={t("feedback.page.trackPlaceholder")}
          spellCheck={false}
          autoCapitalize="none"
        />
        <Button type="submit" className="button" disabled={checking || !id.trim()}>
          <ArrowRight size={14} aria-hidden="true" />
          {t("feedback.page.trackButton")}
        </Button>
      </div>
      {error && (
        <p className="notice error feedback-track-error" role="alert">
          {t("feedback.page.trackError")}
        </p>
      )}
    </form>
  );
}
