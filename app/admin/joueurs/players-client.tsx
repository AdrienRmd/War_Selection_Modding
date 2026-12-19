"use client";
/** Îlots client de /admin/joueurs (0031) : formulaire de recherche (GET
 *  natif — fonctionne sans JS) et sélecteur de rôle (PATCH). Les options
 *  affichées viennent de assignableRoles() côté serveur : simple confort,
 *  la route revérifie tout. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/i18n-catalog";
import type { CatalogKey } from "@/lib/i18n/catalog";
import type { PlayerSort, Role } from "@/lib/roles";

const ERROR_CODES = [
  "forbidden",
  "self",
  "founder_locked",
  "conflict",
  "invalid",
  "not_found",
  "origin",
  "unavailable",
] as const;

export function PlayersSearch({ q, sort }: { q: string; sort: PlayerSort }) {
  const t = useT();
  return (
    <form className="adm-players-search" method="get" action="/admin/joueurs" role="search">
      <label className="ann-field">
        <span>{t("admin.desk.players.searchLabel")}</span>
        <input
          type="search"
          name="q"
          defaultValue={q}
          maxLength={80}
          placeholder={t("admin.desk.players.searchPlaceholder")}
          autoComplete="off"
        />
      </label>
      <label className="ann-field ann-field--inline">
        <span>{t("admin.desk.players.sortLabel")}</span>
        <select name="sort" defaultValue={sort}>
          <option value="name_asc">{t("admin.desk.players.sortAsc")}</option>
          <option value="name_desc">{t("admin.desk.players.sortDesc")}</option>
          <option value="seen_desc">{t("admin.desk.players.sortSeenDesc")}</option>
          <option value="seen_asc">{t("admin.desk.players.sortSeenAsc")}</option>
        </select>
      </label>
      <div className="adm-players-actions">
        <button type="submit" className="button primary">
          {t("admin.desk.players.searchSubmit")}
        </button>
        {q && (
          <a
            className="button"
            href={sort === "name_asc" ? "/admin/joueurs" : `/admin/joueurs?sort=${sort}`}
          >
            {t("admin.desk.players.clear")}
          </a>
        )}
      </div>
    </form>
  );
}

export function RoleControl({
  userId,
  name,
  role,
  assignable,
  envFounder,
  self,
}: {
  userId: string;
  name: string;
  role: Role;
  assignable: Role[];
  envFounder: boolean;
  self: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [value, setValue] = useState<Role>(role);
  const [state, setState] = useState<{
    kind: "idle" | "saving" | "saved" | "error";
    code?: string;
  }>({
    kind: "idle",
  });
  const label = (r: Role) => t(`admin.desk.players.roles.${r}` as CatalogKey);

  if (!assignable.length) {
    const hint = envFounder
      ? t("admin.desk.players.envFounder")
      : self
        ? t("admin.desk.players.errors.self")
        : t("admin.desk.players.locked");
    return (
      <span className="adm-role-badge" data-role={role} title={hint}>
        {label(role)}
        <span className="ds-sr-only"> — {hint}</span>
      </span>
    );
  }

  async function apply() {
    if (state.kind === "saving" || value === role) return;
    setState({ kind: "saving" });
    try {
      const r = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: value }),
      });
      const d = (await r.json().catch(() => ({}))) as { code?: string };
      if (!r.ok) {
        setState({ kind: "error", code: d.code });
        return;
      }
      setState({ kind: "saved" });
      router.refresh();
    } catch {
      setState({ kind: "error" });
    }
  }

  const errorKey = (ERROR_CODES as readonly string[]).includes(state.code ?? "")
    ? (`admin.desk.players.errors.${state.code}` as CatalogKey)
    : ("admin.desk.players.errors.generic" as CatalogKey);
  const selectId = `role-${userId}`;
  return (
    <div className="adm-role-control" data-state={state.kind}>
      <label className="ds-sr-only" htmlFor={selectId}>
        {t("admin.desk.players.roleFor", { name })}
      </label>
      <select
        id={selectId}
        value={value}
        data-role={value}
        onChange={(e) => {
          setValue(e.target.value as Role);
          setState({ kind: "idle" });
        }}
        disabled={state.kind === "saving"}
      >
        {assignable.map((r) => (
          <option key={r} value={r}>
            {label(r)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="button"
        onClick={() => void apply()}
        disabled={state.kind === "saving" || value === role}
      >
        {state.kind === "saving" ? t("admin.desk.players.saving") : t("admin.desk.players.apply")}
      </button>
      {state.kind === "saved" && (
        <p className="adm-role-msg" role="status">
          {t("admin.desk.players.saved")}
        </p>
      )}
      {state.kind === "error" && (
        <p className="adm-role-msg notice error" role="alert">
          {t(errorKey)}
        </p>
      )}
    </div>
  );
}
