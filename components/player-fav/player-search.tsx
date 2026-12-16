"use client";
/** Recherche de joueur par pseudo en jeu (GET /api/players/search) — sert
 *  la liaison de compte et l'ajout de favoris. Débounce 250 ms, requêtes
 *  périmées ignorées, champ 16 px (pas de zoom iOS), résultats en boutons
 *  ≥ 44 px. Le nom renvoyé par l'API est transmis TEL QUEL (CJK intact). */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import { normalizeSearchQuery, PLAYER_NAME_MAX, type PlayerRef } from "@/lib/player-favorites";

export function PlayerSearch({
  onSelect,
  selected,
  action,
  autoFocus = false,
}: {
  onSelect: (player: PlayerRef) => void;
  /** Nom actuellement sélectionné (surlignage). */
  selected?: string | null;
  /** Contenu à droite de chaque résultat (ex. « Ajouté »). */
  action?: (player: PlayerRef) => ReactNode;
  autoFocus?: boolean;
}) {
  const t = useT();
  const id = useId();
  const [q, setQ] = useState("");
  const [items, setItems] = useState<PlayerRef[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const seq = useRef(0);

  // Requête vide : rien n'est lancé et l'affichage ignore l'état précédent
  // (dérivé au rendu). « loading » est posé par le gestionnaire de saisie.
  useEffect(() => {
    const query = normalizeSearchQuery(q);
    const mine = ++seq.current;
    if (!query) return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/players/search?q=${encodeURIComponent(query)}`);
        const data = (await res.json()) as { items?: PlayerRef[] };
        if (mine !== seq.current) return;
        if (!res.ok) throw new Error(String(res.status));
        setItems(Array.isArray(data.items) ? data.items : []);
        setStatus("done");
      } catch {
        if (mine === seq.current) setStatus("error");
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  const query = normalizeSearchQuery(q);
  const shownStatus = query ? status : "idle";
  const shownItems = query ? items : [];
  return (
    <div className="pf pf-search">
      <label className="pf-label" htmlFor={`${id}-q`}>
        {t("playerFav.search.label")}
      </label>
      <div className="pf-field">
        <Search size={16} aria-hidden="true" className="pf-field-icon" />
        <input
          id={`${id}-q`}
          type="search"
          value={q}
          maxLength={PLAYER_NAME_MAX}
          placeholder={t("playerFav.search.placeholder")}
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          aria-describedby={`${id}-hint ${id}-status`}
          onChange={(e) => {
            setQ(e.target.value);
            if (normalizeSearchQuery(e.target.value)) setStatus("loading");
          }}
        />
      </div>
      <p className="pf-hint" id={`${id}-hint`}>
        {t("playerFav.search.hint")}
      </p>
      <p className="pf-status" id={`${id}-status`} role="status" aria-live="polite">
        {shownStatus === "loading"
          ? t("playerFav.search.loading")
          : shownStatus === "error"
            ? t("playerFav.search.error")
            : shownStatus === "done"
              ? shownItems.length === 0
                ? t("playerFav.search.none", { q: query })
                : t(
                    shownItems.length === 1
                      ? "playerFav.search.resultsOne"
                      : "playerFav.search.results",
                    { n: shownItems.length },
                  )
              : ""}
      </p>
      {shownItems.length > 0 ? (
        <ul className="pf-results">
          {shownItems.map((p) => (
            <li key={p.name} className="pf-result">
              <button
                type="button"
                className="pf-result-pick"
                aria-pressed={selected === p.name}
                onClick={() => onSelect(p)}
              >
                <span className="pf-name" translate="no">
                  {p.name}
                </span>
                {p.games !== null ? (
                  <span className="pf-meta ds-num">
                    {t("playerFav.page.games", { n: p.games })}
                  </span>
                ) : null}
              </button>
              {action ? action(p) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
