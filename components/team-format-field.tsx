"use client";
/** Champ « Format des équipes » (0034, m14-mapformat) — formulaire de
 *  soumission (étape 02) et éditeur de carte. Contrôlé ; la validité native
 *  (setCustomValidity) porte le message localisé, de sorte que l'assistant
 *  (SubmitWizard.validateAll / invalidIn) bloque l'étape comme pour tout
 *  autre champ. Règles : lib/team-format.ts (identiques côté serveur). */
import { useEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { useT } from "@/components/i18n-catalog";
import {
  TEAM_FORMAT_MAX_LENGTH,
  checkTeamFormat,
  expectedTeamFormat,
  type TeamFormatProblem,
} from "@/lib/team-format";

type CatalogT = ReturnType<typeof useT>;

/** Message localisé d'un refus (client, ou code `team_format_*` renvoyé
 *  par l'API). */
export function teamFormatErrorText(tk: CatalogT, problem: TeamFormatProblem, players: number) {
  if (problem === "players") {
    const format = expectedTeamFormat(players);
    return format
      ? tk("submit.teamFormat.errors.players", { n: players, format })
      : tk("submit.teamFormat.errors.playersNone", { n: players });
  }
  return tk(`submit.teamFormat.errors.${problem}`);
}

/** Code d'erreur API → problème connu (sinon null). */
export function teamFormatProblemFromCode(code: unknown): TeamFormatProblem | null {
  return code === "team_format_pattern" ||
    code === "team_format_unequal" ||
    code === "team_format_players"
    ? (code.slice("team_format_".length) as TeamFormatProblem)
    : null;
}

export function TeamFormatField({
  value,
  onChange,
  players,
  name = "team_format",
}: {
  value: string;
  onChange: (value: string) => void;
  /** Nombre maximal de joueurs courant du formulaire. */
  players: number;
  name?: string;
}) {
  const tk = useT();
  const input = useRef<HTMLInputElement>(null);
  const check = checkTeamFormat(value, players);
  const problem = check.ok ? "" : teamFormatErrorText(tk, check.problem, players);
  useEffect(() => {
    input.current?.setCustomValidity(problem);
  }, [problem]);
  const expected = expectedTeamFormat(players);
  const valid = Number.isInteger(players) && players >= 1;
  return (
    <label data-field="team_format">
      {tk("submit.teamFormat.label")}{" "}
      <Input
        ref={input}
        name={name}
        value={value}
        maxLength={TEAM_FORMAT_MAX_LENGTH}
        autoComplete="off"
        spellCheck={false}
        placeholder={tk("submit.teamFormat.placeholder")}
        aria-invalid={problem ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {problem ? (
        <small className="field-warning" role="alert">
          {problem}
        </small>
      ) : (
        <small className="field-hint" data-team-format-hint="">
          {valid
            ? expected
              ? tk("submit.teamFormat.hint", { n: players, format: expected })
              : tk("submit.teamFormat.hintNone", { n: players })
            : tk("submit.teamFormat.optional")}
        </small>
      )}
    </label>
  );
}
