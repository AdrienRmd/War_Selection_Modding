import { AtlasHeader, AtlasFooter, PageTitle } from "@/components/atlas-shell";
import { T } from "@/components/i18n";
import { SteamChart } from "@/components/steam-chart";
import { SteamLiveStats } from "@/components/steam-live";
import { SteamTableToggle } from "@/components/steam-table-toggle";
import type { Metadata } from "next";
import { pageMetadata, requestLocale } from "@/lib/page-metadata";
import { translate } from "@/lib/i18n";
import { STEAM_APP_ID, monthOf } from "@/lib/steam";
import { readSteamData } from "@/lib/steam-server";
import "../steam.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("steam");
}

/** Page /steam — joueurs simultanés Steam de War Selection (appid 1022450).
 *  Données : seed mensuel (historique importé) + relevés de l'API Steam
 *  officielle collectés toutes les 10 min (timer systemd user → D1). */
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
  const summary = data?.summary ?? null;
  const dash = "—";
  // Mois en cours : calculé sur les seuls relevés déjà collectés → « partiel »,
  // sans gain affiché (une comparaison sur quelques heures serait trompeuse).
  const currentMonth = data ? monthOf(data.nowSec) : "";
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

        <SteamLiveStats initial={summary} />

        {data && (data.samples.length > 0 || data.months.length > 0) ? (
          <>
            <section className="steam-panel">
              <SteamChart samples={data.samples} months={data.months} nowSec={data.nowSec} />
            </section>

            <section className="steam-panel">
              <div className="steam-panel-head">
                <h2>
                  <T text="每月统计" />
                </h2>
                <p>
                  {translate("${n} 个月 · 最新在前", locale).replace(
                    "${n}",
                    String(data.months.length),
                  )}
                </p>
              </div>
              <SteamTableToggle hiddenCount={Math.max(0, data.months.length - VISIBLE_MONTHS)}>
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
                              <span className="steam-month">
                                {monthFmt.format(new Date(`${m.month}-01T00:00:00Z`))}
                              </span>
                              {partial ? (
                                <span className="steam-current-tag">
                                  <T text="本月（采集中）" />
                                  <span className="steam-partial-badge">
                                    <T text="部分" />
                                  </span>
                                </span>
                              ) : null}
                            </th>
                            <td className="num">
                              {partial ? <span className="steam-approx">≈ </span> : null}
                              {n1.format(m.avg)}
                              {partial && partialHours ? (
                                <span className="steam-partial-note">
                                  {translate("${n} 个样本 · ${h} 小时", locale)
                                    .replace("${n}", String(partialSamples.length))
                                    .replace("${h}", String(partialHours))}
                                </span>
                              ) : null}
                            </td>
                            {partial ? (
                              <>
                                <td
                                  className="num muted"
                                  title={translate("本月尚未结束，不计算增减。", locale)}
                                >
                                  {dash}
                                </td>
                                <td
                                  className="num muted"
                                  title={translate("本月尚未结束，不计算增减。", locale)}
                                >
                                  {dash}
                                </td>
                              </>
                            ) : (
                              <>
                                <td className={"num" + tone(m.gain)}>
                                  {m.gain === null ? dash : signed1.format(m.gain)}
                                </td>
                                <td className={"num" + tone(m.gainPct)}>
                                  {m.gainPct === null ? dash : `${pct.format(m.gainPct)} %`}
                                </td>
                              </>
                            )}
                            <td className="num">
                              {partial ? <span className="steam-approx">≥ </span> : null}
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
            {translate("月度历史为导入数据；实时数据每 10 分钟通过 Steam 官方 API 采集。", locale)}
          </p>
        </footer>
      </main>
      <AtlasFooter />
    </>
  );
}
