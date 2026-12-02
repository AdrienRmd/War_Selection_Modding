import { AtlasHeader, AtlasFooter, PageTitle } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import { SteamChart } from "@/components/steam-chart";
import type { Metadata } from "next";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { translate } from "@/lib/i18n";
import { STEAM_APP_ID } from "@/lib/steam";
import { readSteamData } from "@/lib/steam-server";
import "../steam.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("steam");
}

/** Page /steam — joueurs simultanés Steam de War Selection (appid 1022450).
 *  Données : seed mensuel (historique importé) + relevés de l'API Steam
 *  officielle collectés toutes les 2 h (scripts/steam-collect.ts → D1). */
export default async function Steam() {
  const locale = await requestLocale();
  const data = await readSteamData();
  const intl = locale === "zh" ? "zh-CN" : locale === "en" ? "en-GB" : "fr-FR";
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
  const stampFmt = new Intl.DateTimeFormat(intl, {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const summary = data?.summary;
  const dash = "—";
  const tone = (v: number | null) => (v === null || v === 0 ? "" : v > 0 ? " up" : " down");

  return (
    <>
      <AtlasHeader />
      <main className="shell steam-page">
        <PageTitle
          eyebrow="STEAM CHARTS · APP 1022450"
          title="Steam 在线玩家"
          text="War Selection 在 Steam 上的同时在线玩家：实时人数、24 小时峰值、历史纪录与每月趋势。"
        />

        <dl className="steam-stats">
          <div className="steam-stat live">
            <dt>
              <span className="steam-live-dot" aria-hidden="true" />
              <T text="当前在线" />
            </dt>
            <dd>{summary?.current ? n0.format(summary.current.players) : dash}</dd>
            {summary?.current ? (
              <p className="steam-stat-note">
                <T text="最近采样" /> · {stampFmt.format(new Date(summary.current.ts * 1000))}
              </p>
            ) : null}
          </div>
          <div className="steam-stat">
            <dt>
              <T text="24 小时峰值" />
            </dt>
            <dd>{summary?.peak24h != null ? n0.format(summary.peak24h) : dash}</dd>
          </div>
          <div className="steam-stat">
            <dt>
              <T text="历史最高" />
            </dt>
            <dd>{summary?.record != null ? n0.format(summary.record) : dash}</dd>
          </div>
        </dl>

        {data && (data.samples.length > 0 || data.months.length > 0) ? (
          <>
            <section className="steam-panel">
              <SteamChart samples={data.samples} months={data.months} nowSec={data.nowSec} />
            </section>

            <section className="steam-panel">
              <h2>
                <T text="每月统计" />
              </h2>
              <div className="steam-table-scroll">
                <table className="steam-table">
                  <thead>
                    <tr>
                      <th scope="col">
                        <T text="月份" />
                      </th>
                      <th scope="col" className="num">
                        <T text="平均玩家" />
                      </th>
                      <th scope="col" className="num">
                        <T text="增减" />
                      </th>
                      <th scope="col" className="num">
                        <T text="增减 %" />
                      </th>
                      <th scope="col" className="num">
                        <T text="峰值" />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.months.map((m) => (
                      <tr key={m.month} className={m.source === "samples" ? "current" : undefined}>
                        <th scope="row">
                          {monthFmt.format(new Date(`${m.month}-01T00:00:00Z`))}
                          {m.source === "samples" ? (
                            <span className="steam-current-tag">
                              <T text="本月（采集中）" />
                            </span>
                          ) : null}
                        </th>
                        <td className="num">{n1.format(m.avg)}</td>
                        <td className={"num" + tone(m.gain)}>
                          {m.gain === null ? dash : signed1.format(m.gain)}
                        </td>
                        <td className={"num" + tone(m.gainPct)}>
                          {m.gainPct === null ? dash : `${pct.format(m.gainPct)} %`}
                        </td>
                        <td className="num">{n0.format(m.peak)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : (
          <div className="empty-surface">
            <h2>
              <T text="暂无 Steam 数据。" />
            </h2>
          </div>
        )}

        <footer className="steam-attribution">
          <p>
            <T text="数据由 Steam 提供 — 与 Valve 无关联。" />{" "}
            <a
              href={`https://store.steampowered.com/app/${STEAM_APP_ID}/`}
              target="_blank"
              rel="noopener noreferrer"
              className="name-link"
            >
              store.steampowered.com/app/{STEAM_APP_ID}
            </a>
          </p>
          <p>
            {translate("月度历史为导入数据；实时数据每 2 小时通过 Steam 官方 API 采集。", locale)}
          </p>
        </footer>
      </main>
      <AtlasFooter />
    </>
  );
}
