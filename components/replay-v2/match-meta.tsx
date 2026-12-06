"use client";
/** En-tête de métadonnées de partie (mission M12) : durée, date locale,
 *  région, hall d'entrée, version du jeu, code de relecture copiable.
 *  Un champ absent du replay est masqué (rien d'inventé). */
import { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, Copy, DoorOpen, Globe2, Hash, Package, Timer } from "lucide-react";
import { useI18n } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { regionKey } from "@/components/home/format";
import type { CatalogKey } from "@/lib/i18n/catalog";
import type { MatchSheet } from "./model";
import { LOCALE_TAG, fmtClock } from "./format";

/** Libellé de région : clé connue du catalogue, sinon valeur brute capitalisée. */
export function regionLabel(
  region: string | null | undefined,
  t: (k: CatalogKey) => string,
): string | null {
  if (!region) return null;
  const key = regionKey(region);
  if (key !== "home.regions.unknown") return t(key);
  return region.charAt(0).toUpperCase() + region.slice(1);
}

export function MatchMeta({ sheet }: { sheet: MatchSheet }) {
  const t = useT();
  const { locale } = useI18n();
  const [copy, setCopy] = useState<"idle" | "ok" | "fail">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const meta = sheet.meta;
  const played = sheet.startedAt
    ? new Intl.DateTimeFormat(LOCALE_TAG[locale], { dateStyle: "long", timeStyle: "short" }).format(
        sheet.startedAt * 1000,
      )
    : null;
  const region = regionLabel(meta?.region, t);
  const lobby = meta
    ? meta.lobby === "matchmaking"
      ? t("replay.ui.meta.lobbyMatchmaking")
      : meta.creator
        ? t("replay.ui.meta.lobbyCustomBy", { name: meta.creator })
        : t("replay.ui.meta.lobbyCustom")
    : null;

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(sheet.code);
      setCopy("ok");
    } catch {
      setCopy("fail");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopy("idle"), 2000);
  };

  const items: Array<{
    key: string;
    icon: React.ReactNode;
    label: string;
    value: React.ReactNode;
    wide?: boolean;
  }> = [
    {
      key: "duration",
      icon: <Timer size={15} aria-hidden="true" />,
      label: t("replay.ui.meta.duration"),
      value: <span className="ds-num">{fmtClock(sheet.durationS)}</span>,
    },
  ];
  if (played)
    items.push({
      key: "played",
      icon: <CalendarDays size={15} aria-hidden="true" />,
      label: t("replay.ui.meta.played"),
      value: <time dateTime={new Date(sheet.startedAt! * 1000).toISOString()}>{played}</time>,
    });
  if (region)
    items.push({
      key: "region",
      icon: <Globe2 size={15} aria-hidden="true" />,
      label: t("replay.ui.meta.region"),
      value: region,
    });
  if (lobby)
    items.push({
      key: "lobby",
      icon: <DoorOpen size={15} aria-hidden="true" />,
      label: t("replay.ui.meta.lobby"),
      value: lobby,
    });
  if (meta?.gameVersion)
    items.push({
      key: "version",
      icon: <Package size={15} aria-hidden="true" />,
      label: t("replay.ui.meta.version"),
      value: <span className="ds-mono rv-meta-version">{meta.gameVersion}</span>,
      wide: true,
    });

  return (
    <section className="rv-meta ds-card" aria-label={t("replay.ui.meta.title")}>
      <dl className="rv-meta-list">
        {items.map((it) => (
          <div key={it.key} className={`rv-meta-item${it.wide ? " is-wide" : ""}`} data-k={it.key}>
            <dt>
              {it.icon}
              {it.label}
            </dt>
            <dd>{it.value}</dd>
          </div>
        ))}
        <div className="rv-meta-item rv-meta-code" data-k="code">
          <dt>
            <Hash size={15} aria-hidden="true" />
            {t("replay.ui.meta.code")}
          </dt>
          <dd>
            <span className="ds-mono rv-meta-codeval">{sheet.code}</span>
            <button
              type="button"
              className="rv-meta-copy"
              onClick={onCopy}
              data-state={copy}
              aria-label={t("replay.ui.meta.copyCode", { code: sheet.code })}
              title={t("replay.ui.meta.copyCode", { code: sheet.code })}
            >
              {copy === "ok" ? (
                <Check size={14} aria-hidden="true" />
              ) : (
                <Copy size={14} aria-hidden="true" />
              )}
              <span>
                {copy === "ok"
                  ? t("replay.ui.meta.copied")
                  : copy === "fail"
                    ? t("replay.ui.match.copyFailed")
                    : t("replay.ui.meta.copy")}
              </span>
            </button>
            <span className="ds-sr-only" role="status" aria-live="polite">
              {copy === "ok" ? t("replay.ui.meta.copied") : ""}
            </span>
          </dd>
        </div>
      </dl>
    </section>
  );
}
