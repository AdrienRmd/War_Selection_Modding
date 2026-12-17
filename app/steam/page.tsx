import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { Tk } from "@/components/i18n-catalog";
import { Reveal } from "@/components/motion";
import { SteamChart } from "@/components/steam-chart";
import { SteamTableToggle } from "@/components/steam-table-toggle";
import { LiveBoard, type LiveTrend } from "@/components/pages-ds/live-board";
import type { Metadata } from "next";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { makeT } from "@/lib/i18n/catalog";
import { STEAM_APP_ID, monthOf, type SteamMonth } from "@/lib/steam";
import { readSteamData } from "@/lib/steam-server";
import "../pages-ds.css";

/** Horloge serveur (page force-dynamic, rendu RSC à chaque requête). */
const nowEpochSec = () => Math.floor(Date.now() / 1000);

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("steam");
}

/** Tendance du mois en cours (moyenne partielle) vs dernier mois complet.
 *  Pure lecture des données déjà affichées ; null si l'un manque. */
function monthTrend(months: SteamMonth[], currentMonth: string): LiveTrend | null {
  const cur = months.find((m) => m.month === currentMonth);
  const prev = [...months]
    .filter((m) => m.month < currentMonth)
    .sort((a, b) => (a.month < b.month ? 1 : -1))[0];
  if (!cur || !prev || !(prev.avg > 0)) return null;
  return { pct: ((cur.avg - prev.avg) / prev.avg) * 100, against: prev.month };
}

/** Page /steam — « Live » (refonte M5b) : état du jeu, joueurs simultanés
 *  Steam de War Selection (appid 1022450), lien Steam conservé.
 *  Données : seed mensuel (historique importé) + relevés de l'API Steam
 *  officielle collectés toutes les 10 min (timer systemd user → D1). */
export default async function Steam() {
  const locale = await requestLocale();
  const t = makeT(locale);
  const data = await readSteamData();
  const intl = locale === "zh" ? "zh-CN" : locale === "en" ? "en-GB" : locale === "ru" ? "ru-RU" : "fr-FR";
  const n0 = new Intl.NumberFormat(intl, { maximumFractionDigits: 0 });
  const n1 = new Intl.NumberFormat(intl, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const signed1 = new Intl.NumberFormat(intl, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  });
  const pct = new Intl.NumberFormat(intl, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: "exceptZero",
  });
  const monthFmt = new Intl.DateTimeFormat(intl, {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
  });
  const summary = data?.summary ?? null;
  const dash = "—";
  // Mois en cours : calculé sur les seuls relevés déjà collectés → « partiel »,
  // sans gain affiché (une comparaison sur quelques heures serait trompeuse).
  const nowSec = data?.nowSec ?? nowEpochSec();
  const currentMonth = monthOf(nowSec);
  const isPartial = (m: { month: string; source: string }) =>
    m.source === "samples" && m.month === currentMonth;
  const partialSamples = data
    ? data.samples.filter((s) => s.source !== "seed" && monthOf(s.ts) === currentMonth)
    : [];
  const partialHours =
    partialSamples.length > 1
      ? Math.max(1, Math.round((partialSamples.at(-1)!.ts - partialSamples[0]!.ts) / 3600))
      : 0;
  const VISIBLE_MONTHS = 24;
  const tone = (v: number | null) => (v === null || v === 0 ? undefined : v > 0 ? "up" : "down");
  const steamUrl = `https://store.steampowered.com/app/${STEAM_APP_ID}/`;
  const trend = data ? monthTrend(data.months, currentMonth) : null;

  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page pg-live">
        <LiveBoard initial={summary} nowSec={nowSec} steamUrl={steamUrl} trend={trend} />

        {data && (data.samples.length > 0 || data.months.length > 0) ? (
          <>
            <Reveal index={1}>
              <section className="pg-panel">
                <SteamChart samples={data.samples} months={data.months} nowSec={data.nowSec} />
              </section>
            </Reveal>

            <Reveal index={1}>
              <section className="pg-panel" aria-labelledby="pg-live-monthly">
              <div className="pg-panel-head">
                <div className="pg-panel-titles">
                  <h2 id="pg-live-monthly">
                    <Tk k="pages.live.monthly" />
                  </h2>
                  <p>
                    <Tk k="pages.live.monthlySub" vars={{ n: data.months.length }} />
                  </p>
                </div>
              </div>
              <SteamTableToggle hiddenCount={Math.max(0, data.months.length - VISIBLE_MONTHS)}>
                <div className="pg-table-scroll">
                  <table className="pg-table">
                    <thead>
                      <tr>
                        <th scope="col">
                          <Tk k="pages.live.colMonth" />
                        </th>
                        <th scope="col" className="num">
                          <Tk k="pages.live.colAvg" />
                        </th>
                        <th scope="col" className="num pg-col-gain">
                          <Tk k="pages.live.colGain" />
                        </th>
                        <th scope="col" className="num">
                          <Tk k="pages.live.colGainPct" />
                        </th>
                        <th scope="col" className="num">
                          <Tk k="pages.live.colPeak" />
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.months.map((m, i) => {
                        const partial = isPartial(m);
                        return (
                          <tr
                            key={m.month}
                            className={
                              [partial ? "current" : "", i >= VISIBLE_MONTHS ? "older" : ""]
                                .filter(Boolean)
                                .join(" ") || undefined
                            }
                          >
                            <th scope="row">
                              <span className="pg-month">
                                {monthFmt.format(new Date(`${m.month}-01T00:00:00Z`))}
                              </span>
                              {partial ? (
                                <span className="pg-current-tag">
                                  <Tk k="pages.live.current" />
                                  <span className="pg-partial-badge">
                                    <Tk k="pages.live.partial" />
                                  </span>
                                </span>
                              ) : null}
                            </th>
                            <td className="num">
                              {partial ? <span className="pg-approx">≈ </span> : null}
                              {n1.format(m.avg)}
                              {partial && partialHours ? (
                                <span className="pg-partial-note">
                                  <Tk
                                    k="pages.live.partialSamples"
                                    vars={{ n: partialSamples.length, h: partialHours }}
                                  />
                                </span>
                              ) : null}
                            </td>
                            {partial ? (
                              <>
                                <td className="num muted pg-col-gain" title={t("pages.live.partialNoGain")}>
                                  {dash}
                                </td>
                                <td className="num muted" title={t("pages.live.partialNoGain")}>
                                  {dash}
                                </td>
                              </>
                            ) : (
                              <>
                                <td className="num pg-col-gain" data-tone={tone(m.gain)}>
                                  {m.gain === null ? dash : signed1.format(m.gain)}
                                </td>
                                <td className="num" data-tone={tone(m.gainPct)}>
                                  {m.gainPct === null ? dash : `${pct.format(m.gainPct)} %`}
                                </td>
                              </>
                            )}
                            <td className="num">
                              {partial ? <span className="pg-approx">≥ </span> : null}
                              {n0.format(m.peak)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </SteamTableToggle>
              </section>
            </Reveal>
          </>
        ) : (
          <div className="pg-empty">
            <h2>
              <Tk k="pages.live.empty" />
            </h2>
          </div>
        )}

        <footer className="pg-attribution">
          <p>
            <Tk k="pages.live.attribution" />{" "}
            <a href={steamUrl} target="_blank" rel="noopener noreferrer" className="pg-link">
              store.steampowered.com/app/{STEAM_APP_ID}
            </a>
          </p>
          <p>
            <Tk k="pages.live.method" />
          </p>
        </footer>
      </main>
      <AtlasFooter />
    </>
  );
}
