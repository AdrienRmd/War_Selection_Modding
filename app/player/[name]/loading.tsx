import { AtlasHeader } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import "../../players/_ranking/ranking.css";

/** Squelette du profil joueur : carte d'identité + insigne, tuiles de
 *  carrière, dernières parties et records (forme exacte de la page). */
export default function PlayerLoading() {
  return (
    <>
      <AtlasHeader />
      <main className="shell pl-page pl-page--profile" aria-busy="true">
        <p className="ds-sr-only" role="status">
          <Tk k="common.loading" />
        </p>
        <div className="pl-profile" aria-hidden="true">
          <span className="ds-skeleton" style={{ width: 110, height: 20 }} />
          <div className="pl-id ds-card">
            <div className="pl-id-main">
              <span className="ds-skeleton" style={{ width: 120, height: 14 }} />
              <span className="ds-skeleton" style={{ width: "min(360px, 90%)", height: 40 }} />
              <span className="ds-skeleton" style={{ width: "min(420px, 100%)", height: 52 }} />
            </div>
            <div className="pl-id-rank">
              <span
                className="ds-skeleton"
                style={{ width: 92, height: 107, borderRadius: "var(--ds-radius-lg)" }}
              />
              <div className="pl-id-rank-text">
                <span className="ds-skeleton" style={{ width: 160, height: 30 }} />
                <span className="ds-skeleton" style={{ width: "90%", height: 16 }} />
                <span className="ds-skeleton" style={{ width: "100%", height: 6 }} />
              </div>
            </div>
          </div>
          <div className="pl-tiles">
            {Array.from({ length: 7 }, (_, i) => (
              <span
                key={i}
                className="ds-skeleton"
                style={{ height: 82, borderRadius: "var(--ds-radius-lg)" }}
              />
            ))}
          </div>
          <div className="pl-split">
            <div className="pl-games">
              {Array.from({ length: 6 }, (_, i) => (
                <span
                  key={i}
                  className="ds-skeleton"
                  style={{ height: 58, borderRadius: "var(--ds-radius-lg)" }}
                />
              ))}
            </div>
            <div className="pl-records">
              {Array.from({ length: 4 }, (_, i) => (
                <span
                  key={i}
                  className="ds-skeleton"
                  style={{ height: 64, borderRadius: "var(--ds-radius-lg)" }}
                />
              ))}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
