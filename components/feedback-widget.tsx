"use client";
/** Widget feedback global (migration 0027) — bouton flottant discret sur
 *  TOUTES les pages (monté dans le layout racine, comme UpdateBanner),
 *  feuille plein écran sur mobile / carte centrée sur desktop, Esc ou clic
 *  hors pour fermer, scroll verrouillé. Même formulaire que /feedback.
 *  Styles : app/feedback.css (jetons --ds-* uniquement). */
import { useEffect, useRef, useState } from "react";
import { MessageSquarePlus, X } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import { FeedbackForm } from "@/components/feedback-form";

export function FeedbackWidget() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Esc : fermer ; scroll de fond verrouillé tant que la feuille est ouverte.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        className="feedback-fab"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={t("feedback.widget.triggerLong")}
        title={t("feedback.widget.triggerLong")}
      >
        <MessageSquarePlus size={18} aria-hidden="true" />
        <span className="feedback-fab-label">{t("feedback.widget.trigger")}</span>
      </button>
      {open && (
        <div className="feedback-overlay" onClick={() => setOpen(false)}>
          <div
            className="feedback-sheet ds-card"
            role="dialog"
            aria-modal="true"
            aria-label={t("feedback.widget.dialogLabel")}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="feedback-sheet-head">
              <h2 className="feedback-sheet-title">{t("feedback.widget.triggerLong")}</h2>
              <button
                ref={closeRef}
                type="button"
                className="feedback-sheet-close"
                onClick={() => setOpen(false)}
                aria-label={t("feedback.widget.close")}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="feedback-sheet-body">
              <FeedbackForm autoFocus />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
