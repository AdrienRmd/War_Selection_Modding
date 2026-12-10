"use client";
import { useId, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CheckCircle2, ChevronDown, Plus, Search, X } from "lucide-react";
import { T, useI18n } from "@/components/i18n";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  MAX_MAP_MOD_LENGTH,
  MAX_MAP_MODS,
  availableModSuggestions,
  moveModItem,
  parseModList,
  serializeModList,
  validateModList,
} from "@/lib/map-mods";

type Row = { id: number; value: string };

/** Éditeur « Mods requis et ordre de chargement » : une entrée par mod,
 *  l'ordre affiché = ordre de chargement. Chaque entrée propose les mods
 *  publiés du site (datalist native, noms fournis par la page serveur — aucun
 *  fetch client) ou accepte une saisie libre. Menu déroulant dédié
 *  « 从本站选择 » : liste cherchable des mods publiés non déjà pris, un clic
 *  ajoute en fin de liste (multi-sélection, le menu reste ouvert).
 *  Réordonnancement par flèches (boutons, accessibles au clavier),
 *  suppression par entrée, 20 entrées max, 80 caractères par entrée. La
 *  valeur part dans le formulaire via un champ caché `name` (lignes jointes
 *  par « \n », format stocké `maps.mods`). */
export function MapModsField({
  name = "mods",
  defaultValue,
  suggestions,
  onChange,
  label = "所需 Mod 与加载顺序",
}: {
  name?: string;
  defaultValue: string;
  suggestions: readonly string[];
  onChange?: (serialized: string) => void;
  /** Clé i18n (chinoise) de la légende — le formulaire de soumission y
   *  ajoute la mention « （选填） » sans toucher le libellé d'affichage. */
  label?: string;
}) {
  const { t } = useI18n();
  const uid = useId();
  const listId = `${uid}-mods`;
  // Identifiants stables des entrées (clé React + focus) : index initiaux,
  // puis négatifs décroissants pour les ajouts — jamais de collision.
  const nextId = useRef(-1);
  const [rows, setRows] = useState<Row[]>(() =>
    parseModList(defaultValue).map((value, id) => ({ id, value })),
  );
  const root = useRef<HTMLFieldSetElement>(null);
  const known = useMemo(() => new Set(suggestions), [suggestions]);
  const serialized = serializeModList(rows.map((r) => r.value));
  const problem = validateModList(rows.map((r) => r.value));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const picked = useMemo(
    () => availableModSuggestions(suggestions, rows.map((r) => r.value), pickerQuery),
    [suggestions, rows, pickerQuery],
  );

  const focusLater = (key: string) =>
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>(`[data-focus="${key}"]`)?.focus(),
    );
  const commit = (next: Row[]) => {
    setRows(next);
    onChange?.(serializeModList(next.map((r) => r.value)));
  };
  const add = () => {
    if (rows.length >= MAX_MAP_MODS) return;
    const id = nextId.current--;
    commit([...rows, { id, value: "" }]);
    focusLater(`input-${id}`);
  };
  const remove = (index: number) => {
    const next = rows.filter((_, i) => i !== index);
    commit(next);
    const neighbour = next[Math.min(index, next.length - 1)];
    focusLater(neighbour ? `input-${neighbour.id}` : "add");
  };
  const pickFromSite = (name: string) => {
    if (rows.length >= MAX_MAP_MODS) return;
    const id = nextId.current--;
    commit([...rows, { id, value: name }]);
  };
  const move = (index: number, delta: -1 | 1) => {
    const row = rows[index];
    const next = moveModItem(rows, index, delta);
    commit(next);
    // Le focus suit l'entrée déplacée ; en butée, il passe sur l'autre flèche.
    const at = index + delta;
    const edge = (delta < 0 && at === 0) || (delta > 0 && at === next.length - 1);
    focusLater(`${edge ? (delta < 0 ? "down" : "up") : delta < 0 ? "up" : "down"}-${row.id}`);
  };
  return (
    <fieldset className="map-mods-field" ref={root}>
      <legend>
        <T text={label} />
        <span className="map-mods-count" aria-live="polite">
          {rows.length} / {MAX_MAP_MODS}
        </span>
      </legend>
      <small className="field-hint">
        <T text={"每行一个 Mod，按加载顺序排列；可从本站 Mod 中选择，或直接输入名称。"} />
      </small>
      <input type="hidden" name={name} value={serialized} />
      <datalist id={listId}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      {rows.length ? (
        <ol className="map-mods-rows">
          {rows.map((row, i) => {
            const n = i + 1;
            const tooLong = [...row.value.trim()].length > MAX_MAP_MOD_LENGTH;
            const fromSite = known.has(row.value.trim());
            return (
              <li key={row.id} className="map-mods-row" data-invalid={tooLong || undefined}>
                <span className="map-mods-index" aria-hidden="true">
                  {n}
                </span>
                <div className="map-mods-input">
                  <Input
                    data-focus={`input-${row.id}`}
                    list={listId}
                    value={row.value}
                    maxLength={Math.max(MAX_MAP_MOD_LENGTH, row.value.length)}
                    autoComplete="off"
                    aria-label={t(`Mod 第 ${n} 项`)}
                    aria-invalid={tooLong || undefined}
                    placeholder={t("输入或选择 Mod 名称")}
                    onChange={(e) =>
                      commit(
                        rows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)),
                      )
                    }
                  />
                  {fromSite && (
                    <span className="map-mods-site" title={t("本站 Mod")}>
                      <CheckCircle2 size={14} aria-hidden="true" /> <T text={"本站 Mod"} />
                    </span>
                  )}
                </div>
                <div className="map-mods-actions">
                  <Button
                    data-focus={`up-${row.id}`}
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={i === 0}
                    aria-label={t(`上移 Mod 第 ${n} 项`)}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp size={16} />
                  </Button>
                  <Button
                    data-focus={`down-${row.id}`}
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={i === rows.length - 1}
                    aria-label={t(`下移 Mod 第 ${n} 项`)}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown size={16} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t(`删除 Mod 第 ${n} 项`)}
                    onClick={() => remove(i)}
                  >
                    <X size={16} />
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="map-mods-empty">
          <T text={"尚未添加 Mod。地图不需要 Mod 时可留空。"} />
        </p>
      )}
      {problem && (
        <small className="field-warning" role="alert">
          {problem.code === "too_many"
            ? t(`最多 ${problem.max} 个 Mod。`)
            : t(`第 ${problem.index + 1} 个 Mod 超过 ${problem.max} 个字符。`)}
        </small>
      )}
      <div className="map-mods-add-row">
        <Button
          data-focus="add"
          type="button"
          variant="outline"
          className="map-mods-add"
          disabled={rows.length >= MAX_MAP_MODS}
          onClick={add}
        >
          <Plus size={16} /> <T text={"添加 Mod"} />
        </Button>
        {suggestions.length > 0 && (
          <Popover open={pickerOpen} onOpenChange={(open) => {
            setPickerOpen(open);
            if (!open) setPickerQuery("");
          }}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="map-mods-add"
                disabled={rows.length >= MAX_MAP_MODS}
                aria-label={t("从本站选择")}
              >
                <Search size={16} /> <T text={"从本站选择"} />
                <ChevronDown size={14} aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="map-mods-picker" align="start">
              <Input
                autoFocus
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder={t("搜索本站 Mod…")}
                aria-label={t("搜索本站 Mod…")}
                autoComplete="off"
              />
              <div className="map-mods-picker-list" role="listbox"
                aria-label={t("从本站选择")}>
                {picked.length ? (
                  picked.map((name) => (
                    <button
                      key={name}
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="map-mods-picker-item"
                      onClick={() => pickFromSite(name)}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                      {name}
                    </button>
                  ))
                ) : (
                  <p className="map-mods-picker-empty">
                    <T text={"没有匹配的本站 Mod。"} />
                  </p>
                )}
              </div>
              <small className="map-mods-picker-hint">
                <T text={"点击即添加到列表末尾，可继续选择或关闭菜单。"} />
              </small>
            </PopoverContent>
          </Popover>
        )}
      </div>
    </fieldset>
  );
}

/** Message d'erreur bloquant (soumission/édition), ou null si valide. */
export function modListProblem(serialized: string): string | null {
  const problem = validateModList(parseModList(serialized));
  if (!problem) return null;
  return problem.code === "too_many"
    ? `最多 ${problem.max} 个 Mod。`
    : `第 ${problem.index + 1} 个 Mod 超过 ${problem.max} 个字符。`;
}
