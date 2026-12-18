"use client";
/** Champ « Population » (0036, m25-population) — formulaire de soumission
 *  (étape 04, juste après le code de partage) et éditeur de carte. Contrôlé ;
 *  la validité native (setCustomValidity) porte le message localisé, de sorte
 *  que l'assistant (SubmitWizard.validateAll) bloque l'étape comme pour tout
 *  autre champ. Texte libre court : lib/map-population.ts (mêmes règles
 *  côté serveur). */
import { useEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { useT } from "@/components/i18n-catalog";
import {
  POPULATION_MAX_LENGTH,
  checkPopulation,
  type PopulationProblem,
} from "@/lib/map-population";

type CatalogT = ReturnType<typeof useT>;

/** Message localisé d'un refus (client, ou code `population_*` de l'API). */
export function populationErrorText(tk: CatalogT, problem: PopulationProblem) {
  return tk(`submit.population.errors.${problem}`, { max: POPULATION_MAX_LENGTH });
}

export function PopulationField({
  value,
  onChange,
  name = "population",
}: {
  value: string;
  onChange: (value: string) => void;
  name?: string;
}) {
  const tk = useT();
  const input = useRef<HTMLInputElement>(null);
  const check = checkPopulation(value);
  const problem = check.ok ? "" : populationErrorText(tk, check.problem);
  useEffect(() => {
    input.current?.setCustomValidity(problem);
  }, [problem]);
  return (
    <label data-field="population">
      {tk("submit.population.label")}{" "}
      <Input
        ref={input}
        name={name}
        value={value}
        maxLength={POPULATION_MAX_LENGTH}
        autoComplete="off"
        spellCheck={false}
        placeholder={tk("submit.population.placeholder")}
        aria-invalid={problem ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {problem ? (
        <small className="field-warning" role="alert">
          {problem}
        </small>
      ) : (
        <small className="field-hint">
          {tk("submit.population.hint", { max: POPULATION_MAX_LENGTH })}
        </small>
      )}
    </label>
  );
}
