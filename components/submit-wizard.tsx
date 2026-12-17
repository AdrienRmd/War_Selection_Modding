"use client";
/** Assistant de soumission multi-étapes (15/12/2026) — une question à la
 *  fois, progression visible, retour sans perte.
 *
 *  Décisions structurantes :
 *  - TOUS les panneaux restent montés (masqués par l'attribut `hidden`) :
 *    aucune remontée de saisie lors des allers-retours (les champs non
 *    contrôlés — dont les inputs fichier — conservent leur valeur, et le
 *    FormData final contient l'ensemble des champs comme avant) ;
 *  - validation PAR étape aux contraintes natives des champs (`required`,
 *    `minLength`…) : message natif posé sur le premier champ invalide,
 *    seulement au clic « Continuer » ou à l'envoi — jamais à l'ouverture
 *    (convention site). Le parent garde ses garde-fous serveur inchangés ;
 *  - transition glissement + fondu ~240 ms en keyframes CSS (`.sw-in-fwd` /
 *    `.sw-in-back`, page pages-ds.css) : coupées sous
 *    `prefers-reduced-motion: reduce` et `html[data-motion="off"]` — état
 *    final direct. Aucune couleur : jetons --ds-* uniquement ;
 *  - focus clavier : après chaque bascule, focus sur l'en-tête de l'étape
 *    (h2 tabIndex -1, annoncé par les lecteurs d'écran) ou sur le champ
 *    invalide signalé. Pas de focus volé au montage initial.
 *
 *  - m24-submit (17/12/2026) : rail d'étapes vivant (pastilles reliées,
 *    ligne remplie via --sw-fill), contenu échelonné à l'arrivée, secousse
 *    douce sur champ invalide (nudge), boutons à micro-interactions —
 *    couche CSS « m24 » de pages-ds.css, même garde mouvement.
 *
 *  L'action finale (bouton submit du formulaire parent) est rendue par
 *  l'assistant en dernière étape : l'envoi part du même <form>, même API,
 *  mêmes garde-fous — aucune modification serveur. */
import { useEffect, useId, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/components/i18n-catalog";
import { isMotionOK } from "@/components/motion/use-motion-ok";

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** Commandes exposées au formulaire parent (ref). */
export interface SubmitWizardHandle {
  /** Valide toutes les étapes dans l'ordre ; à la première étape invalide,
   *  y bascule et signale le champ (focus + message natif). false = ne pas
   *  envoyer. Appelé par le parent avant SES propres garde-fous. */
  validateAll: () => boolean;
  /** Bascule sur l'étape contenant le champ `name` (ex. "map_code") et le
   *  focus — utilisé par le parent pour orienter l'auteur vers le champ en
   *  erreur. true si le champ a été trouvé. */
  revealField: (name: string) => boolean;
  /** Bascule directe sur l'étape `step` (bornée), sans validation — reprise
   *  d'un brouillon (m15, formulaire mod). */
  goTo: (step: number) => void;
}

export interface WizardStep {
  /** Identifiant stable (clé React). */
  id: string;
  /** Libellé court dans la barre de progression (déjà traduit). */
  label: string;
  /** Titre de l'étape — h2 du panneau, cible du focus après bascule. */
  heading: string;
  /** Ligne d'accompagnement sous le titre (optionnelle). */
  intro?: string;
  /** Champs de l'étape. */
  content: ReactNode;
}

/** Premier champ invalide d'un panneau (contraintes natives), null si tout
 *  est valide. Pur : ne dépend d'aucun état du composant. */
const invalidIn = (panel: HTMLElement | null): Control | null => {
  if (!panel) return null;
  for (const node of panel.querySelectorAll("input, select, textarea")) {
    const control = node as Control;
    if (control instanceof HTMLInputElement && control.type === "hidden") continue;
    if (!control.checkValidity()) return control;
  }
  return null;
};

/** m24-submit (17/12/2026) — signal d'erreur « en douceur » : secousse
 *  horizontale brève (classe `.sw-shake`, ~320 ms) sur le libellé qui porte
 *  le champ invalide, liseré `aria-invalid` (retiré à la saisie) et message
 *  natif.
 *  Secousse coupée sous reduced-motion / data-motion="off" (isMotionOK). */
const nudge = (control: Control | null) => {
  if (!control) return;
  // Liseré d'erreur (CSS [aria-invalid]) jusqu'à la prochaine saisie — aussi
  // annoncé par les lecteurs d'écran ; posé même sans mouvement.
  // Un aria-invalid déjà présent est piloté par React (format d'équipes,
  // code mod) : on n'y touche pas.
  if (!control.hasAttribute("aria-invalid")) {
    control.setAttribute("aria-invalid", "true");
    control.addEventListener("input", () => control.removeAttribute("aria-invalid"), {
      once: true,
    });
  }
  if (!isMotionOK()) return;
  const target = (control.closest("label") as HTMLElement | null) ?? control;
  target.classList.remove("sw-shake");
  void target.offsetWidth; // relance l'animation si déjà posée
  target.classList.add("sw-shake");
  target.addEventListener("animationend", () => target.classList.remove("sw-shake"), {
    once: true,
  });
};

export function SubmitWizard({
  steps,
  finalAction,
  banner,
  className = "",
  onStep,
  ref,
}: {
  steps: WizardStep[];
  /** Bouton d'envoi du formulaire parent (rendu en dernière étape). */
  finalAction: ReactNode;
  /** Message d'alerte du formulaire parent (garde-fous d'envoi, gabarit
   *  « notice error » existant) rendu EN TÊTE de l'assistant, au-dessus de
   *  la progression : visible quelle que soit l'étape affichée. Ne le mettez
   *  jamais dans le contenu d'une étape — un panneau masqué cacherait
   *  l'erreur quand l'envoi est refusé et que l'assistant ramène à l'étape
   *  fautive (correctif post-revue qualité, 15/12/2026). */
  banner?: ReactNode;
  /** Classe additionnelle sur la racine (ex. "atlas-form panel"). */
  className?: string;
  /** Notifié à chaque bascule d'étape (index cible). */
  onStep?: (step: number) => void;
  ref?: Ref<SubmitWizardHandle>;
}) {
  const t = useT();
  const uid = useId();
  const total = steps.length;
  const last = total - 1;
  const [step, setStep] = useState(0);
  /** Direction de la dernière bascule (+1 avant, -1 arrière) — choisit le
   *  sens de la transition. "none" jusqu'à la première navigation : la
   *  première étape ne s'anime pas au chargement de la page. */
  const [anim, setAnim] = useState<"none" | "fwd" | "back">("none");
  const panels = useRef<(HTMLElement | null)[]>([]);
  const headings = useRef<(HTMLElement | null)[]>([]);
  /** Champ à signaler (focus + message natif) juste après une bascule. */
  const pendingReport = useRef<Control | null>(null);
  /** Vrai dès la première navigation : le focus post-bascule ne vole jamais
   *  le focus au chargement de la page. */
  const navigated = useRef(false);

  const goTo = (target: number, report?: Control | null) => {
    const next = Math.max(0, Math.min(last, target));
    if (next === step) {
      report?.focus();
      report?.reportValidity();
      nudge(report ?? null);
      return;
    }
    navigated.current = true;
    pendingReport.current = report ?? null;
    setAnim(next > step ? "fwd" : "back");
    setStep(next);
    onStep?.(next);
  };

  /** « Continuer » : valide l'étape courante (contraintes natives) — message
   *  et focus sur le premier champ invalide, on reste sur place. */
  const advance = () => {
    const invalid = invalidIn(panels.current[step]);
    if (invalid) {
      invalid.focus();
      invalid.reportValidity();
      nudge(invalid);
      return;
    }
    goTo(step + 1);
  };

  // Dernière version de goTo pour les commandes exposées au parent (la
  // fonction se ferme sur l'étape courante) — mise à jour après chaque rendu.
  const goToRef = useRef(goTo);
  useEffect(() => {
    goToRef.current = goTo;
  });
  useImperativeHandle(
    ref,
    () => ({
      validateAll: () => {
        for (let i = 0; i <= last; i++) {
          const invalid = invalidIn(panels.current[i]);
          if (invalid) {
            goToRef.current(i, invalid);
            return false;
          }
        }
        return true;
      },
      revealField: (name: string) => {
        for (let i = 0; i <= last; i++) {
          const field = panels.current[i]?.querySelector(`[name="${name}"]`) as Control | null;
          if (field) {
            goToRef.current(i, field);
            return true;
          }
        }
        return false;
      },
      goTo: (step: number) => goToRef.current(step),
    }),
    [last],
  );

  // Après une bascule : signaler le champ invalide (focus + message natif),
  // sinon poser le focus sur l'en-tête de l'étape arrivée (les panneaux
  // restent montés : le nœud existe dès le commit, il est visible).
  useEffect(() => {
    if (!navigated.current) return;
    const report = pendingReport.current;
    pendingReport.current = null;
    if (report) {
      report.focus();
      report.reportValidity();
      nudge(report);
    } else headings.current[step]?.focus();
  }, [step]);

  // Entrée dans un champ monoligne d'une étape intermédiaire = « Continuer »
  // (on évite la soumission implicite du <form> natif, qui enverrait la
  // carte avant la fin de l'assistant). Pas de captation sur les zones de
  // texte, boutons, fichiers, ni sur la dernière étape.
  const onPanelKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || step >= last) return;
    const el = e.target as HTMLElement;
    if (!(el instanceof HTMLInputElement) || el.type === "file" || e.defaultPrevented) return;
    e.preventDefault();
    advance();
  };

  return (
    <div
      className={`submit-wizard${className ? " " + className : ""}`}
      onKeyDown={onPanelKeyDown}
      data-step={step + 1}
      data-dir={anim}
    >
      {banner}
      <div className="sw-progress" role="group" aria-label={t("submit.progress")}>
        {/* m24 : rail d'étapes — pastilles reliées par une ligne qui se
            remplit (--sw-fill = part du parcours franchie). */}
        <ol
          className="sw-steps"
          style={
            {
              "--sw-n": total,
              "--sw-fill": total > 1 ? step / (total - 1) : 1,
            } as React.CSSProperties
          }
        >
          {steps.map((s, i) => {
            const state = i < step ? "done" : i === step ? "current" : "todo";
            const inner = (
              <>
                <span className="sw-step-num" aria-hidden="true">
                  {state === "done" ? <Check size={13} /> : i + 1}
                </span>
                <span className="sw-step-label">{s.label}</span>
              </>
            );
            return (
              <li key={s.id} className="sw-step" data-state={state}>
                {state === "current" ? (
                  <span className="sw-step-btn" aria-current="step">
                    {inner}
                  </span>
                ) : (
                  <button type="button" className="sw-step-btn" onClick={() => goTo(i)}>
                    {inner}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
        <div className="sw-progress-foot">
          <p className="sw-count">{t("submit.stepOf", { n: step + 1, total })}</p>
          <div className="sw-meter" aria-hidden="true">
            <span style={{ width: `${((step + 1) / total) * 100}%` }} />
          </div>
        </div>
      </div>
      <div className="sw-panels">
        {steps.map((s, i) => {
          const headingId = `${uid}-${s.id}`;
          return (
            <section
              key={s.id}
              ref={(el) => {
                panels.current[i] = el;
              }}
              className={`sw-panel${i === step && anim !== "none" ? ` sw-in-${anim}` : ""}`}
              hidden={i !== step}
              data-step={i + 1}
              aria-labelledby={headingId}
            >
              <div className="form-section-heading sw-heading">
                <span aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <h2
                    id={headingId}
                    tabIndex={-1}
                    ref={(el) => {
                      headings.current[i] = el;
                    }}
                  >
                    {s.heading}
                  </h2>
                  {s.intro && <p>{s.intro}</p>}
                </div>
              </div>
              {s.content}
            </section>
          );
        })}
      </div>
      <div className="sw-footer">
        <Button
          type="button"
          className="button sw-back"
          onClick={() => goTo(step - 1)}
          disabled={step === 0}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {t("submit.back")}
        </Button>
        {step < last ? (
          <Button
            type="button"
            className="button primary sw-next"
            onClick={(e) => {
              // preventDefault : à la dernière étape, CE bouton est démonté
              // pendant le dispatch de son propre clic (remplacé par le
              // bouton d'envoi). Chrome recalcule alors l'action par défaut
              // du clic sur l'élément qui occupe les mêmes coordonnées — le
              // <button type="submit"> fraîchement monté — et soumettrait le
              // formulaire sans que personne n'ait cliqué « envoyer ».
              // Annuler l'action par défaut coupe court à ce retargeting.
              e.preventDefault();
              advance();
            }}
          >
            {t("submit.next")}
            <ArrowRight size={16} aria-hidden="true" />
          </Button>
        ) : (
          finalAction
        )}
      </div>
    </div>
  );
}
