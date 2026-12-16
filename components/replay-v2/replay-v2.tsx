"use client";
/** Racine de l'UI replay-v2 (mission M3) — trois vues pilotées par l'URL :
 *  /replay                  → landing (recherche + flux vivant)
 *  /replay/X                → match (roster noté) ; rewrite → /replay?code=X
 *  /replay/X?p=pseudo       → fiche de combat (page « ego », partageable)
 *  Navigation client par history.pushState (retour navigateur géré). */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { useT } from "@/components/i18n-catalog";
import { canonicalReplayHref, prefetchFromLocation, useBenchmarks, useReplay } from "./data";
import { findPlayer } from "./model";
import { rateMatch } from "./rate";
import { CodeForm, ReplayLanding } from "./landing";
import { MatchRoster } from "./match-roster";
import { BattleSheet } from "./battle-sheet";
import { sheetHref } from "./format";
import { readVs, withVs } from "./compare-selection";
import { isCanonicalReplayCode, replayCodeFromLocation } from "@/lib/replay-url";

// Revue M8 P2 : le chargement du code de l'URL démarre à l'évaluation du
// module (avant l'hydratation) ; useReplay reprend la même promesse.
prefetchFromLocation();

interface Route {
  code: string | null;
  player: string | null;
}

function readRoute(): Route {
  const q = new URLSearchParams(window.location.search);
  return {
    code: replayCodeFromLocation(window.location.pathname, window.location.search),
    player: q.get("p")?.slice(0, 60) || null,
  };
}

function SheetSkeleton() {
  return (
    <div className="rv-skeleton-page" aria-hidden="true">
      <div className="ds-skeleton" style={{ height: 44, width: "min(420px, 80%)" }} />
      <div className="ds-skeleton" style={{ height: 340 }} />
      <div className="ds-skeleton" style={{ height: 48, width: "min(640px, 100%)" }} />
      <div className="ds-skeleton" style={{ height: 300 }} />
    </div>
  );
}

export function ReplayV2({
  initialCode,
  initialPlayer,
}: {
  initialCode: string | null;
  initialPlayer: string | null;
}) {
  const t = useT();
  const [route, setRoute] = useState<Route>({ code: initialCode, player: initialPlayer });
  const { state, retry } = useReplay(route.code);
  const sheet = state.status === "ready" ? state.sheet : null;
  const bench = useBenchmarks(sheet?.mode ?? null, sheet?.season ?? null);
  const ratedAll = useMemo(() => (sheet ? rateMatch(sheet, bench) : null), [sheet, bench]);
  const mainRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPop = () => setRoute(readRoute());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = useCallback((next: Route) => {
    const href = next.code ? sheetHref(next.code, next.player) : "/replay";
    window.history.pushState(null, "", href);
    setRoute(next);
    window.scrollTo({ top: 0 });
    // Focus sur le nouveau contenu (lecteurs d'écran / clavier).
    requestAnimationFrame(() => mainRef.current?.focus({ preventScroll: true }));
  }, []);

  // Code canonique (préfixe rep- retiré, badge de mode) reporté dans l'URL —
  // seulement si l'état porte le code de la route (revue M8 C1 : sinon un
  // état périmé A réécrivait l'URL d'un code B fraîchement saisi).
  useEffect(() => {
    const href = canonicalReplayHref(state, route);
    // m15 : la sélection « Se mesurer à » (?vs=) survit à la canonisation.
    if (href) window.history.replaceState(null, "", withVs(href, readVs(window.location.search)));
  }, [state, route]);

  // SEO 16/12 : arrivée par la forme query (/replay?code=X, liens anciens,
  // formulaire GET) avec un code déjà canonique → URL propre /replay/X.
  useEffect(() => {
    if (window.location.pathname !== "/replay" || !isCanonicalReplayCode(route.code)) return;
    const href = withVs(sheetHref(route.code, route.player), readVs(window.location.search));
    window.history.replaceState(window.history.state, "", href + window.location.hash);
  }, [route]);

  // Titre du document : suit la vue (partage, historique).
  useEffect(() => {
    if (!sheet) return;
    const p = findPlayer(sheet, route.player);
    document.title = p
      ? `${t("replay.ui.sheet.region", { name: p.name })} · WS ATLAS`
      : `${t("replay.ui.match.title", { code: sheet.code })} · WS ATLAS`;
  }, [sheet, route.player, t]);

  let body: React.ReactNode;
  if (!route.code) {
    body = <ReplayLanding onOpen={(code) => go({ code, player: null })} />;
  } else if (state.status === "error") {
    body = (
      <div className="rv-error-page">
        <div className="rv-error ds-card" role="alert">
          <TriangleAlert size={20} aria-hidden="true" />
          <p>{t(state.error.key, state.error.vars)}</p>
          {state.error.key !== "replay.ui.errors.invalidCode" &&
          state.error.key !== "replay.ui.errors.notFound" ? (
            <button type="button" className="rv-btn rv-btn--ghost" onClick={retry}>
              <RotateCcw size={16} aria-hidden="true" />
              {t("replay.ui.errors.retry")}
            </button>
          ) : null}
        </div>
        <CodeForm onSubmit={(code) => go({ code, player: null })} />
      </div>
    );
  } else if (!sheet || !ratedAll) {
    body = (
      <div aria-busy="true">
        <p className="rv-loading" role="status">
          {t("replay.ui.match.loading")}
        </p>
        <SheetSkeleton />
      </div>
    );
  } else {
    const player = findPlayer(sheet, route.player);
    body = player ? (
      <BattleSheet
        sheet={sheet}
        player={player}
        ratedAll={ratedAll}
        benchN={bench ? Math.max(0, ...Object.values(bench.metrics).map((q) => q?.n ?? 0)) : 0}
        onBack={() => go({ code: sheet.code, player: null })}
        onOpen={(name) => go({ code: sheet.code, player: name })}
      />
    ) : (
      <MatchRoster
        sheet={sheet}
        ratedAll={ratedAll}
        onOpen={(name) => go({ code: sheet.code, player: name })}
        notice={route.player ? t("replay.ui.match.playerNotFound", { name: route.player }) : null}
      />
    );
  }

  return (
    <div className="rv-root">
      {route.code ? (
        <div className="rv-topbar">
          <a
            href="/replay"
            className="rv-topbar-home ds-eyebrow"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              go({ code: null, player: null });
            }}
          >
            {t("replay.ui.landing.eyebrow")}
          </a>
          <CodeForm
            compact
            key={route.code}
            busy={state.status === "loading"}
            onSubmit={(code) => go({ code, player: null })}
          />
        </div>
      ) : null}
      <div ref={mainRef} tabIndex={-1} className="rv-main">
        {body}
      </div>
    </div>
  );
}
