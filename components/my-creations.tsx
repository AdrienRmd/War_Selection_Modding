"use client";
/** « Mes créations » — version AUTEUR de /submissions (refonte 10/12/2026).
 *
 *  Liste EXCLUSIVEMENT les créations du compte connecté (scope owner des API
 *  /api/atlas/submissions et /api/mods/submissions, quel que soit le rôle ;
 *  la vue « gérer tout » reste sur /admin). Cartes au style du poste de
 *  modération (miniature cadrée, puces de statut + visibilité, filet de
 *  statut), actions contextuelles : Modifier, Passer en privé/public
 *  (migration 0024, confirmation), Retirer, page, téléchargement, suppression.
 *
 *  Libellés : catalogue typé `creations.*` (fr/en/zh). Les erreurs serveur
 *  sont rendues par code/statut HTTP via le catalogue, jamais en texte brut
 *  (pas de chinois dans l'interface fr/en). La sécurité reste côté serveur :
 *  ce composant n'est qu'une affordance (propriété revérifiée à chaque appel). */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Download, ExternalLink, EyeOff, Eye, Pencil, RefreshCw, Undo2 } from "lucide-react";
import Link from "@/components/site-link";
import { useI18n, useBilingual } from "@/components/i18n";
import { useT } from "@/components/i18n-catalog";
import { pickContent } from "@/lib/bilingual";
import { DeskThumb, DeskEmpty } from "@/components/admin/desk";
import { DeleteCreation } from "@/components/delete-creation";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { authorActions, visibilityOf, type Visibility } from "@/lib/visibility";
import { modKindLabel, type ModEntry } from "@/lib/mod-types";
import type { PublicMap } from "@/components/community-maps";
import type { CatalogKey } from "@/lib/i18n/catalog";

type Kind = "map" | "mod";
type StatusKey = "pending" | "approved" | "rejected" | "withdrawn";
const STATUSES: StatusKey[] = ["pending", "approved", "rejected", "withdrawn"];
type Filter = "all" | StatusKey | "private";

/** Vue unifiée d'une création (carte ou mod) pour la page auteur. */
export type Creation = {
  kind: Kind;
  id: string;
  title: string;
  eyebrow: string;
  summary: string;
  date: string;
  status: string;
  visibility: Visibility;
  origin: string;
  feedback: string;
  revision: number;
  cover: string | null;
  download: string | null;
};

type ErrorCode = "not_published" | "curated" | "forbidden" | "not_found";

/** Message catalogue d'une réponse en échec (code métier > statut HTTP). */
export function errorKey(status: number, code?: string): CatalogKey {
  if (code && ["not_published", "curated", "forbidden", "not_found"].includes(code))
    return `creations.errors.${code as ErrorCode}`;
  if (status === 401) return "creations.errors.signIn";
  if (status === 403) return "creations.errors.forbidden";
  if (status === 404) return "creations.errors.not_found";
  if (status === 409) return "creations.errors.conflict";
  if (status === 429) return "creations.errors.rateLimited";
  return "creations.errors.generic";
}

class ActionError extends Error {
  constructor(public key: CatalogKey) {
    super(key);
  }
}

async function call(url: string, method: string, body: unknown) {
  const r = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let code: string | undefined;
  try {
    code = ((await r.json()) as { code?: string }).code;
  } catch {
    /* corps non JSON : seul le statut compte */
  }
  if (!r.ok) throw new ActionError(errorKey(r.status, code));
}

export function MyCreations({ kind }: { kind: Kind }) {
  const t = useT();
  const { locale, t: legacy } = useI18n();
  const l = useBilingual();
  const [raw, setRaw] = useState<(PublicMap | ModEntry)[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [notice, setNotice] = useState("");

  const toCreation = useCallback(
    (raw: PublicMap | ModEntry): Creation => {
      if (kind === "map") {
        const m = raw as PublicMap;
        return {
          kind,
          id: m.id,
          title: m.title,
          eyebrow: [
            legacy(m.category),
            m.game_version.trim(),
            t("creations.card.playersShort", { n: m.players }),
            m.team_format ?? "",
          ]
            .filter(Boolean)
            .join(" · "),
          summary: m.summary,
          date: m.created_at,
          status: m.status || "pending",
          visibility: visibilityOf(m),
          origin: "community",
          feedback: m.feedback || "",
          revision: m.revision ?? 0,
          cover: m.has_cover ? `/api/atlas/files/${m.id}?type=cover` : null,
          download: m.has_file ? `/api/atlas/files/${m.id}` : null,
        };
      }
      const m = raw as ModEntry;
      return {
        kind,
        id: m.id,
        title: pickContent(m.title, m.title_en, locale) ?? m.title,
        eyebrow: [modKindLabel(m.kind, m.kind_custom, (p) => l(...p)), m.game_version.trim()]
          .filter(Boolean)
          .join(" · "),
        summary: pickContent(m.summary, m.summary_en, locale) ?? m.summary,
        date: m.created_at,
        status: m.status,
        visibility: visibilityOf(m),
        origin: m.origin,
        feedback: m.feedback || "",
        revision: m.revision,
        cover: null,
        download: m.has_file ? `/api/mods/files/${m.id}` : null,
      };
    },
    [kind, l, legacy, locale, t],
  );

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const r = await fetch(kind === "map" ? "/api/atlas/submissions" : "/api/mods/submissions", {
        signal,
      });
      if (!r.ok) throw new ActionError(errorKey(r.status));
      return ((await r.json()) as { items: (PublicMap | ModEntry)[] }).items;
    },
    [kind],
  );
  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      setRaw(await load());
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [load]);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal)
      .then((data) => {
        if (!c.signal.aborted) setRaw(data);
      })
      .catch(() => {
        if (!c.signal.aborted) setLoadError(true);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [load]);
  const items = useMemo(() => raw.map(toCreation), [raw, toCreation]);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: items.length,
      pending: 0,
      approved: 0,
      rejected: 0,
      withdrawn: 0,
      private: 0,
    };
    for (const it of items) {
      if ((STATUSES as string[]).includes(it.status)) c[it.status as StatusKey] += 1;
      if (it.status === "approved" && it.visibility === "private") c.private += 1;
    }
    return c;
  }, [items]);
  const shown = items.filter((it) =>
    filter === "all"
      ? true
      : filter === "private"
        ? it.status === "approved" && it.visibility === "private"
        : it.status === filter,
  );
  const filters: Filter[] = ["all", "pending", "approved", "private", "rejected", "withdrawn"];
  const filterLabel = (f: Filter) =>
    f === "all"
      ? t("creations.board.all")
      : f === "private"
        ? t("creations.visibility.private")
        : t(`creations.status.${f}`);

  return (
    <section className="mc-board" data-kind={kind} aria-busy={loading}>
      <div className="mc-toolbar">
        <div className="mc-filters" role="group" aria-label={t("creations.board.filtersLabel")}>
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              className="mc-filter"
              aria-pressed={filter === f}
              data-filter={f}
              data-count={counts[f]}
              onClick={() => setFilter(f)}
            >
              <span>{filterLabel(f)}</span>
              <strong>{counts[f]}</strong>
            </button>
          ))}
        </div>
        <div className="mc-toolbar-actions">
          <Button variant="outline" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw size={15} aria-hidden="true" /> {t("creations.board.refresh")}
          </Button>
          <Link href={kind === "map" ? "/submit" : "/submit/mod"} className="button primary">
            {kind === "map" ? t("creations.board.submitMap") : t("creations.board.submitMod")}
          </Link>
        </div>
      </div>
      <p className="mc-scope">{t("creations.board.scopeNote")}</p>
      <p className="mc-notice" role="status" aria-live="polite">
        {notice}
      </p>
      {loadError && (
        <p role="alert" className="notice error">
          {t("creations.board.loadError")}
        </p>
      )}
      {loading ? (
        <p role="status" className="mc-loading">
          {t("creations.board.loading")}
        </p>
      ) : shown.length ? (
        <ul
          className="mc-list"
          aria-label={kind === "map" ? t("creations.board.listLabelMap") : t("creations.board.listLabelMod")}
        >
          {shown.map((it) => (
            <li key={`${it.id}-${it.revision}`}>
              <CreationCard item={it} refresh={refresh} onNotice={setNotice} />
            </li>
          ))}
        </ul>
      ) : (
        !loadError &&
        (items.length ? (
          <p className="mc-empty-filter">{t("creations.board.emptyFiltered")}</p>
        ) : (
          <DeskEmpty
            kind={kind}
            title={kind === "map" ? t("creations.board.emptyMapTitle") : t("creations.board.emptyModTitle")}
            text={kind === "map" ? t("creations.board.emptyMapText") : t("creations.board.emptyModText")}
          />
        ))
      )}
    </section>
  );
}

function CreationCard({
  item: it,
  refresh,
  onNotice,
}: {
  item: Creation;
  refresh: () => Promise<void>;
  onNotice: (text: string) => void;
}) {
  const t = useT();
  const { locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CatalogKey | null>(null);
  const can = authorActions(it);
  const api = it.kind === "map" ? "/api/atlas" : "/api/mods";
  const page = it.kind === "map" ? `/maps/${it.id}` : `/mods/${it.id}`;
  const statusKey = (STATUSES as string[]).includes(it.status) ? (it.status as StatusKey) : null;
  const titleId = `mc-title-${it.kind}-${it.id}`;
  const hint: CatalogKey =
    it.status === "approved"
      ? it.visibility === "private"
        ? "creations.card.hint.private"
        : "creations.card.hint.public"
      : it.status === "rejected"
        ? "creations.card.hint.rejected"
        : it.status === "withdrawn"
          ? "creations.card.hint.withdrawn"
          : "creations.card.hint.pending";

  async function run(action: "private" | "public" | "withdrawn") {
    if (busy) return;
    setBusy(true);
    setError(null);
    onNotice("");
    try {
      if (action === "withdrawn") await call(`${api}/withdraw/${it.id}`, "POST", { revision: it.revision });
      else await call(`${api}/visibility/${it.id}`, "PATCH", { visibility: action, revision: it.revision });
      onNotice(t(`creations.done.${action}`, { title: it.title }));
      await refresh();
    } catch (e) {
      const key = e instanceof ActionError ? e.key : "creations.errors.generic";
      setError(key);
      if (key === "creations.errors.conflict") await refresh();
    } finally {
      setBusy(false);
    }
  }

  const date = new Date(it.date).toLocaleDateString(
    locale === "zh" ? "zh-CN" : locale === "fr" ? "fr-FR" : locale === "ru" ? "ru-RU" : "en-GB",
    { timeZone: "UTC" },
  );

  return (
    <article
      className="mc-card"
      data-status={it.status}
      data-visibility={it.visibility}
      data-creation-id={it.id}
      aria-labelledby={titleId}
    >
      <DeskThumb kind={it.kind} src={it.cover} alt="" label={it.kind === "mod" ? "MOD" : undefined} />
      <div className="mc-card-id">
        {it.eyebrow && <p className="mc-eyebrow">{it.eyebrow}</p>}
        <h3 id={titleId} className="mc-title">
          {it.title}
        </h3>
        <p className="mc-meta">
          {t("creations.card.submitted", { date })} · {t("creations.card.revision", { n: it.revision })}
          {it.origin !== "community" && <> · {t("creations.card.curated")}</>}
        </p>
      </div>
      <div className="mc-chips">
        <span className="adm-status" data-status={it.status}>
          {statusKey ? t(`creations.status.${statusKey}`) : it.status}
        </span>
        {it.status === "approved" && (
          <span className="mc-vis" data-visibility={it.visibility}>
            {it.visibility === "private" ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
            {t(`creations.visibility.${it.visibility}`)}
          </span>
        )}
      </div>
      {it.summary && <p className="mc-summary">{it.summary}</p>}
      <p className="mc-hint">{t(hint)}</p>
      {it.feedback && (
        <div className="mc-feedback">
          <strong>{t("creations.card.feedback")}</strong>
          <p className="preserve-text">{it.feedback}</p>
        </div>
      )}
      <div className="mc-actions">
        {can.edit && (
          <Link
            href={`${page}/edit`}
            className="button primary"
            aria-describedby={`mc-edit-note-${it.kind}-${it.id}`}
          >
            <Pencil size={15} aria-hidden="true" /> {t("creations.actions.edit")}
          </Link>
        )}
        {can.view && (
          <Link href={page} className="button">
            <ExternalLink size={15} aria-hidden="true" /> {t("creations.actions.view")}
          </Link>
        )}
        {it.download && (
          <a className="button" href={it.download}>
            <Download size={15} aria-hidden="true" /> {t("creations.actions.download")}
          </a>
        )}
        {(can.makePrivate || can.makePublic) && (
          <Confirm
            trigger={
              can.makePrivate ? (
                <>
                  <EyeOff size={15} aria-hidden="true" /> {t("creations.actions.makePrivate")}
                </>
              ) : (
                <>
                  <Eye size={15} aria-hidden="true" /> {t("creations.actions.makePublic")}
                </>
              )
            }
            action={can.makePrivate ? "make-private" : "make-public"}
            title={t(can.makePrivate ? "creations.confirm.privateTitle" : "creations.confirm.publicTitle", {
              title: it.title,
            })}
            text={t(can.makePrivate ? "creations.confirm.privateText" : "creations.confirm.publicText")}
            confirm={t(can.makePrivate ? "creations.confirm.privateConfirm" : "creations.confirm.publicConfirm")}
            disabled={busy}
            onConfirm={() => run(can.makePrivate ? "private" : "public")}
          />
        )}
        {can.withdraw && (
          <Confirm
            trigger={
              <>
                <Undo2 size={15} aria-hidden="true" /> {t("creations.actions.withdraw")}
              </>
            }
            action="withdraw"
            warn
            title={t("creations.confirm.withdrawTitle", { title: it.title })}
            text={t("creations.confirm.withdrawText")}
            confirm={t("creations.confirm.withdrawConfirm")}
            disabled={busy}
            onConfirm={() => run("withdrawn")}
          />
        )}
        {it.origin === "community" && (
          <span className="mc-danger">
            <DeleteCreation kind={it.kind} id={it.id} title={it.title} revision={it.revision} onDone={refresh} />
          </span>
        )}
      </div>
      {can.edit && (
        <p className="mc-edit-note" id={`mc-edit-note-${it.kind}-${it.id}`}>
          {t("creations.card.editNote")}
        </p>
      )}
      {busy && (
        <p role="status" className="mc-busy">
          {t("creations.actions.busy")}
        </p>
      )}
      {error && (
        <p role="alert" className="notice error">
          {t(error)}
        </p>
      )}
    </article>
  );
}

function Confirm({
  trigger,
  action,
  title,
  text,
  confirm,
  disabled,
  warn = false,
  onConfirm,
}: {
  trigger: ReactNode;
  action: string;
  title: string;
  text: string;
  confirm: string;
  disabled: boolean;
  warn?: boolean;
  onConfirm: () => void;
}) {
  const t = useT();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" className={warn ? "adm-act-warn" : undefined} disabled={disabled} data-action={action}>
          {trigger}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{text}</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("creations.actions.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} data-confirm={action}>
            {confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
