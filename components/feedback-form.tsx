"use client";
/** Formulaire de feedback visiteur (migration 0027, 10/12/2026) — sans
 *  compte : nom libre + type + texte + captures PNG/JPEG (≤ 5 × 5 Mo).
 *  Utilisé par la page /feedback ET par le widget flottant (toutes pages).
 *  Anti-abus : honeypot « website » (champ ignoré des humains) + quotas IP
 *  servis par l'API (60 s / 5·24 h) — erreurs mappées par statut HTTP en
 *  messages localisés (catalogue feedback.form.*). Mobile : L11 — champs
 *  en 16 px minimum (app/feedback.css), upload natif (galerie/appareil
 *  photo via accept, sans forcer capture=). */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Camera, CheckCircle2, Loader2, Send, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { Button } from "@/components/ui/button";
import type { CatalogKey } from "@/lib/i18n/catalog";

const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

type Kind = "suggestion" | "question";

/** Capture retenue : fichier + URL d'aperçu locale (révoquée à la
 *  suppression / au démontage — jamais dans un effet avec setState). */
interface KeptImage {
  file: File;
  url: string;
}

export function FeedbackForm({
  onDone,
  autoFocus = false,
}: {
  /** Widget : appelé après succès (la modale peut rester ouverte sur
   *  l'écran de confirmation). */
  onDone?: (id: string) => void;
  autoFocus?: boolean;
}) {
  const t = useT();
  const { locale } = useI18n();
  const uid = useId();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>("suggestion");
  const [body, setBody] = useState("");
  const [images, setImages] = useState<KeptImage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<CatalogKey | null>(null);
  const [successId, setSuccessId] = useState<string | null>(null);

  // Révocation des aperçus restants au démontage seulement (fuite mémoire
  // sinon) : la liste courante est lue via une ref — un effet dépendant de
  // `images` révoquerait les aperçus encore affichés à chaque ajout.
  const imagesRef = useRef<KeptImage[]>([]);
  useEffect(() => {
    imagesRef.current = images;
  }, [images]);
  useEffect(
    () => () => {
      imagesRef.current.forEach((img) => URL.revokeObjectURL(img.url));
    },
    [],
  );

  const addFiles = useCallback(
    (files: FileList | null) => {
      if (!files) return;
      setError(null);
      const accepted: File[] = [];
      for (const f of Array.from(files)) {
        if (images.length + accepted.length >= MAX_IMAGES) {
          setError("feedback.form.errorTooBig");
          break;
        }
        if (f.size > MAX_IMAGE_BYTES) {
          setError("feedback.form.errorTooBig");
          continue;
        }
        accepted.push(f);
      }
      setImages((prev) => {
        const room = Math.max(0, MAX_IMAGES - prev.length);
        return [...prev, ...accepted.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }))];
      });
    },
    [images.length],
  );

  const removeImage = useCallback((index: number) => {
    setImages((prev) => {
      const removed = prev[index];
      if (removed) URL.revokeObjectURL(removed.url);
      return prev.filter((_, j) => j !== index);
    });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setError(null);
    const fd = new FormData();
    fd.set("name", name);
    fd.set("kind", kind);
    fd.set("body", body);
    fd.set("locale", locale);
    fd.set("website", (document.getElementById(`${uid}-hp`) as HTMLInputElement | null)?.value ?? "");
    for (const kept of images) fd.append("image", kept.file);
    setSending(true);
    try {
      const r = await fetch("/api/feedback", { method: "POST", body: fd });
      if (r.status === 201) {
        const d = (await r.json()) as { id?: string };
        if (d.id) {
          setSuccessId(d.id);
          onDone?.(d.id);
          return;
        }
      }
      setError(
        r.status === 429
          ? "feedback.form.errorRate"
          : r.status === 413
            ? "feedback.form.errorTooBig"
            : r.status === 400
              ? "feedback.form.errorInvalid"
              : r.status === 503
                ? "feedback.form.errorStorage"
                : "feedback.form.errorNetwork",
      );
    } catch {
      setError("feedback.form.errorNetwork");
    } finally {
      setSending(false);
    }
  }

  function reset() {
    setSuccessId(null);
    setName("");
    setKind("suggestion");
    setBody("");
    images.forEach((img) => URL.revokeObjectURL(img.url));
    setImages([]);
    setError(null);
  }

  if (successId) {
    return (
      <div className="feedback-success ds-card" role="status">
        <p className="feedback-success-icon" aria-hidden="true">
          <CheckCircle2 size={28} />
        </p>
        <h3 className="feedback-success-title">{t("feedback.form.successTitle")}</h3>
        <p className="feedback-success-lead">{t("feedback.form.successLead")}</p>
        <p className="feedback-success-id">
          <code>{successId}</code>
        </p>
        <div className="feedback-success-actions">
          <Button size="sm" className="button" onClick={() => window.open(`/feedback/${successId}`, "_top")}>
            {t("feedback.form.successTrack")}
          </Button>
          <Button size="sm" variant="outline" onClick={reset}>
            {t("feedback.form.successNew")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form className="feedback-form" onSubmit={submit}>
      {/* Honeypot : hors flux, sans label, ignoré par keyboard/AT. */}
      <input
        id={`${uid}-hp`}
        name="website"
        type="text"
        className="feedback-hp"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
      />
      <div className="feedback-field">
        <label htmlFor={`${uid}-name`}>{t("feedback.form.nameLabel")}</label>
        <input
          id={`${uid}-name`}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("feedback.form.namePlaceholder")}
          maxLength={60}
          required
          autoFocus={autoFocus}
        />
      </div>
      <fieldset className="feedback-field feedback-kind">
        <legend>{t("feedback.form.kindLabel")}</legend>
        <div className="feedback-kind-options" role="radiogroup" aria-label={t("feedback.form.kindLabel")}>
          {(["suggestion", "question"] as const).map((k) => (
            <label key={k} className="feedback-kind-option">
              <input
                type="radio"
                name={`${uid}-kind`}
                value={k}
                checked={kind === k}
                onChange={() => setKind(k)}
              />
              <span>{t(`feedback.form.kind${k === "suggestion" ? "Suggestion" : "Question"}` as CatalogKey)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="feedback-field">
        <label htmlFor={`${uid}-body`}>{t("feedback.form.bodyLabel")}</label>
        <textarea
          id={`${uid}-body`}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t("feedback.form.bodyPlaceholder")}
          rows={6}
          maxLength={5000}
          required
        />
      </div>
      <div className="feedback-field">
        <span className="feedback-images-label" id={`${uid}-images-label`}>
          {t("feedback.form.imagesLabel")}
        </span>
        {images.length > 0 && (
          <ul className="feedback-previews" aria-label={t("feedback.form.imagesLabel")}>
            {images.map((img, i) => (
              <li key={`${img.file.name}-${i}`}>
                {/* Aperçu décoratif : le nom du fichier porte l'info. */}
                <img src={img.url} alt="" loading="lazy" />
                <button
                  type="button"
                  className="feedback-preview-remove"
                  onClick={() => removeImage(i)}
                  aria-label={t("feedback.form.imagesRemove")}
                  title={t("feedback.form.imagesRemove")}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
                <span className="feedback-preview-name">{img.file.name}</span>
              </li>
            ))}
          </ul>
        )}
        {/* Input DANS le label : :focus-within rend le focus clavier visible
            (input masqué visuellement). Sur mobile, le sélecteur natif propose
            galerie OU appareil photo (sans forcer capture=) ; le serveur n'accepte que PNG/JPEG
            (iOS convertit HEIC → JPEG à l'envoi). */}
        <label className="feedback-images-choose">
          <Camera size={16} aria-hidden="true" />
          <span>{t("feedback.form.imagesChoose")}</span>
          {images.length > 0 && <span className="feedback-images-count">{t("feedback.form.imagesCount", { n: images.length })}</span>}
          <input
            id={`${uid}-file`}
            type="file"
            accept="image/png,image/jpeg"
            multiple
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
            aria-describedby={`${uid}-images-label`}
          />
        </label>
        <p className="feedback-images-hint">{t("feedback.form.imagesHint")}</p>
      </div>
      {error && (
        <p className="notice error feedback-error" role="alert">
          {t(error)}
        </p>
      )}
      <div className="feedback-actions">
        <Button type="submit" size="lg" className="button" disabled={sending}>
          {sending ? <Loader2 size={14} className="feedback-spin" aria-hidden="true" /> : <Send size={14} aria-hidden="true" />}
          {sending ? t("feedback.form.sending") : t("feedback.form.submit")}
        </Button>
      </div>
    </form>
  );
}
