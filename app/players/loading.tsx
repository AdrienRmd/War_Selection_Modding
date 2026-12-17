import { AtlasHeader } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import "./_ranking/ranking.css";

/** Squelette de /players à la forme exacte de la page (en-tête, compteurs,
 *  filtres, podium, 10 lignes). Coupé en reduced-motion par ds.css. */
export default function PlayersLoading() {
  return (
    <>
      <AtlasHeader />
      <main className="shell pl-page" aria-busy="true">
        <p className="ds-sr-only" role="status">
          <Tk k="common.loading" />
        </p>
        <div className="pl-ladder" aria-hidden="true">
          <div className="pl-hero pl-hero--survey">
            <span className="ds-skeleton" style={{ width: 140, height: 14 }} />
            <span className="ds-skeleton" style={{ width: "min(420px, 80%)", height: 56 }} />
            <span className="ds-skeleton" style={{ width: "min(640px, 100%)", height: 44 }} />
          </div>
          <div className="pl-stats">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className="ds-skeleton"
                style={{ height: 86, borderRadius: "var(--ds-radius-lg)" }}
              />
            ))}
          </div>
          <div className="pl-filter-row">
            <span
              className="ds-skeleton"
              style={{ width: 300, height: 48, borderRadius: "var(--ds-radius-pill)" }}
            />
            <span
              className="ds-skeleton"
              style={{
                width: "min(420px, 100%)",
                height: 44,
                borderRadius: "var(--ds-radius-pill)",
              }}
            />
          </div>
          <div className="pl-podium-list">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="ds-skeleton"
                style={{ height: i === 1 ? 250 : 220, borderRadius: "var(--ds-radius-lg)" }}
              />
            ))}
          </div>
          <div className="pl-table-wrap ds-card">
            {Array.from({ length: 10 }, (_, i) => (
              <div key={i} className="pl-skel-row">
                <span className="ds-skeleton" style={{ width: 34, height: 28 }} />
                <span className="ds-skeleton" style={{ width: 28, height: 33 }} />
                <span className="ds-skeleton" style={{ width: "min(220px, 40%)", height: 18 }} />
                <span
                  className="ds-skeleton"
                  style={{ width: 56, height: 18, marginLeft: "auto" }}
                />
                <span className="ds-skeleton" style={{ width: 120, height: 18 }} />
              </div>
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
