"use client";
import { T } from "@/components/i18n";
import { discordStartPath } from "@/lib/discord-auth";

// Connexion Discord (09/12/2026) — action PRINCIPALE de /signin et /signup.
// Simple lien GET plein navigation (la route start pose le cookie PKCE puis
// redirige vers Discord) : pas de fetch, fonctionne sans JS hydraté.
// Charte DS : la couleur de marque Discord est volontairement absente ; le
// logo est monochrome (currentColor) et le bouton n'emploie que des jetons
// --ds-* (app/ds/ds.css, bloc « Auth — Discord »).

/** Logo Discord monochrome (glyphe seul), hérite de la couleur du texte. */
export function DiscordIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      className="auth-discord-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

/**
 * Nom accessible = texte visible du lien (pas d'aria-label qui le répète,
 * revue 09/12) ; l'aide éventuelle est reliée par aria-describedby.
 *
 * Bloc d'accès Discord : bouton principal (+ explication optionnelle) puis
 * séparateur « ou » annonçant le formulaire email secondaire placé dessous.
 */
export function DiscordAuthBlock({
  returnTo,
  label,
  hint,
}: {
  returnTo?: string;
  /** Clé zh du libellé du bouton. */
  label: string;
  /** Clé zh d'une phrase d'explication sous le bouton (facultative). */
  hint?: string;
}) {
  const hintId = hint ? "auth-discord-hint" : undefined;
  return (
    <div className="auth-discord">
      <a
        className="auth-discord-button"
        href={discordStartPath(returnTo)}
        aria-describedby={hintId}
        data-auth-provider="discord"
      >
        <DiscordIcon />
        <span>
          <T text={label} />
        </span>
      </a>
      {hint && (
        <p className="auth-discord-hint" id={hintId}>
          <T text={hint} />
        </p>
      )}
      <div className="auth-divider" role="separator" aria-orientation="horizontal">
        <span>
          <T text={"或"} />
        </span>
      </div>
    </div>
  );
}
