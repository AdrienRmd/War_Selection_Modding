"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  FileArchive,
  History,
  ImageIcon,
  RotateCcw,
  Save,
  ShieldCheck,
} from "lucide-react";
import Link from "@/components/site-link";
import { useBilingual } from "@/components/i18n";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  emptyMod,
  kindLabels,
  KIND_CUSTOM_MAX,
  MOD_FORM_OMITTED,
  modCodeProblem,
  modKindLabel,
  usageLabels,
  usageStates,
  type ModBody,
  type ModEntry,
} from "@/lib/mod-types";
import { DeleteCreation } from "@/components/delete-creation";
import { LivePreview, ModPreviewCard } from "@/components/live-preview";
import { SubmitWizard, type SubmitWizardHandle } from "@/components/submit-wizard";
import { useT } from "@/components/i18n-catalog";
import { MOD_COVER_ACCEPT, MOD_FILE_ACCEPT, MOD_FILE_MAX_BYTES, coverFileProblem, modFileKind } from "@/lib/mod-files";
import {
  MOD_DRAFT_DEBOUNCE_MS,
  browserDraftStorage,
  clearModDraft,
  loadModDraft,
  saveModDraft,
  type ModDraft,
} from "@/lib/mod-draft";

/** Champs traduits automatiquement en anglais (même liste que
 *  scripts/translate-en.mjs, KINDS.mod.fields). */
const translatedFields = ["title", "summary", "description", "instructions", "compatibility"] as const;

export function ModEditor({ initial, admin = false }: { initial?: ModEntry; admin?: boolean }) {
  const l = useBilingual();
  const tk = useT();
  const [data, setData] = useState<ModBody>(() => ({ ...emptyMod, ...initial }));
  // 0028 — type libre (option « Autre ») : colonne dédiée, hors body JSON.
  const [kindCustom, setKindCustom] = useState(initial?.kind_custom ?? "");
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const submissionId = useRef<string | null>(null);
  const submitting = useRef(false);
  const wizard = useRef<SubmitWizardHandle>(null);
  const curated = !!initial && initial.origin !== "community" && admin;
  // m15 (17/12/2026) — couverture OBLIGATOIRE (même règle que le serveur) :
  // nouvelle soumission, ou re-soumission par son auteur d'un mod
  // communautaire qui n'en a pas encore. Fiches éditoriales et retouches
  // admin exemptées ; une couverture existante est conservée si le champ
  // reste vide.
  const coverRequired =
    !initial?.has_cover && (!initial || (initial.origin === "community" && !admin));
  const [coverName, setCoverName] = useState("");
  const [coverPreview, setCoverPreview] = useState("");
  useEffect(
    () => () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview);
    },
    [coverPreview],
  );
  // 15/12/2026 — assistant multi-étapes pour les NOUVELLES soumissions
  // (demande joueur : « une question à la fois »). L'édition d'un dossier
  // existant (initial) garde le formulaire d'un bloc : contexte de retouche,
  // bannière d'enregistrement et zone de suppression visibles en entier.
  const wizardMode = !initial;
  // m15 — brouillon auto-sauvegardé (assistant uniquement) : localStorage de
  // l'appareil (lib/mod-draft.ts), jamais le serveur. `draftOffer` = brouillon
  // trouvé à l'ouverture, en attente du choix Reprendre / Recommencer ; tant
  // que le choix n'est pas fait, aucune écriture (le brouillon reste intact).
  const [draftOffer, setDraftOffer] = useState<ModDraft | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const stepRef = useRef(0);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftClosed = useRef(false);
  useEffect(() => {
    if (!wizardMode) return;
    // Lecture différée en macrotâche (règle react-hooks/set-state-in-effect,
    // cf. update-banner) : localStorage n'existe qu'au client, après hydratation.
    const timer = setTimeout(() => {
      const found = loadModDraft(browserDraftStorage());
      if (found) setDraftOffer(found);
      else setDraftReady(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [wizardMode]);
  const writeDraft = (nextData = data, nextKind = kindCustom) => {
    if (!wizardMode || !draftReady || draftClosed.current) return;
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    const now = Date.now();
    if (saveModDraft(browserDraftStorage(), nextData, nextKind, stepRef.current, now))
      setDraftSavedAt(now);
  };
  // Débounce ~1 s pendant la saisie.
  useEffect(() => {
    if (!wizardMode || !draftReady || !dirty || draftClosed.current) return;
    draftTimer.current = setTimeout(() => writeDraft(), MOD_DRAFT_DEBOUNCE_MS);
    return () => {
      if (draftTimer.current) clearTimeout(draftTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- writeDraft lit l'état courant
  }, [data, kindCustom, dirty, draftReady, wizardMode]);
  const resumeDraft = () => {
    if (!draftOffer) return;
    setData({ ...emptyMod, ...draftOffer.data });
    setKindCustom(draftOffer.kindCustom);
    stepRef.current = draftOffer.step;
    setDirty(true);
    setDraftReady(true);
    setDraftSavedAt(draftOffer.savedAt);
    const step = draftOffer.step;
    setDraftOffer(null);
    // Après le rendu des valeurs restaurées : revenir à l'étape enregistrée.
    setTimeout(() => wizard.current?.goTo(step), 0);
  };
  const discardDraft = () => {
    clearModDraft(browserDraftStorage());
    setDraftOffer(null);
    setDraftReady(true);
    setDraftSavedAt(null);
  };
  // 11/12/2026 — code mod-… obligatoire dans le formulaire (sauf fiches
  // éditoriales maintenues par l'admin : certaines, ex. outils, n'en ont pas).
  // Le serveur garde la règle « code OU URL OU fichier » (rétrocompatibilité).
  const codeRequired = !curated;
  const [codeTouched, setCodeTouched] = useState(false);
  const codeMessage = (problem: ReturnType<typeof modCodeProblem>) =>
    problem === "missing"
      ? l("请至少填写一个有效的 mod-… 分享码。", "Enter at least one valid mod-… code.")
      : problem === "invalid"
        ? l(
            "每行须包含一个 mod-… 分享码（3–80 个字母或数字），可在前面加名称。",
            "Each line must contain one mod-… code (3–80 letters or digits), optionally preceded by a label.",
          )
        : "";
  // Validation immédiate : format dès la saisie, absence après le premier
  // passage dans le champ (pas d'erreur rouge sur un formulaire vierge).
  const codeProblem = modCodeProblem(data.mod_code, codeRequired);
  const codeError =
    codeProblem === "invalid" || (codeProblem === "missing" && codeTouched)
      ? codeMessage(codeProblem)
      : "";
  const change = <K extends keyof ModBody>(key: K, value: ModBody[K]) => {
    setData((current) => ({ ...current, [key]: value }));
    setDirty(true);
  };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    // Assistant : navigation libre entre étapes → on revalide TOUTES les
    // étapes (contraintes natives) avant l'envoi ; à la première étape
    // invalide on y bascule avec le message du champ concerné.
    if (wizard.current && !wizard.current.validateAll()) return;
    const form = new FormData(event.currentTarget);
    // Installation / compatibilité : retirés du formulaire, jamais envoyés
    // (le serveur conserve les valeurs existantes, affichées sur la fiche).
    const omitted: readonly string[] = MOD_FORM_OMITTED;
    for (const key of Object.keys(emptyMod) as (keyof ModBody)[])
      if (!omitted.includes(key)) form.set(key, data[key].trim());
    // L'anglais n'est plus saisi ici : la traduction est assurée par le site
    // (scripts/translate-en.mjs, 02:00 UTC). Un champ EN existant est
    // conservé tel quel, sauf si son original a changé : il est alors vidé
    // pour être retraduit au prochain passage (jamais d'anglais périmé).
    for (const key of translatedFields)
      if (!omitted.includes(key) && initial && data[key].trim() !== (initial[key] ?? "").trim()) form.set(`${key}_en`, "");
    form.set("kind_custom", data.kind === "other" ? kindCustom.trim() : "");
    form.set("revision", String(initial?.revision ?? 0));
    form.set("rights", String(rights));
    const file = form.get("file");
    const hasFile = file instanceof File && file.size > 0;
    if (hasFile && (!modFileKind(file.name) || file.size > MOD_FILE_MAX_BYTES)) {
      setError(
        l(
          "请选择 10 MB 以内的 .lua、.zip 或 .png 文件。",
          "Choose a .lua, .zip or .png file no larger than 10 MB.",
        ),
      );
      wizard.current?.revealField("file");
      return;
    }
    // m15 — couverture : obligatoire (nouvelle soumission), PNG/JPEG ≤ 2 Mo.
    const cover = form.get("cover");
    const coverIssue =
      cover instanceof File && cover.size > 0
        ? coverFileProblem(cover)
        : coverRequired
          ? "missing"
          : null;
    if (coverIssue) {
      setError(
        coverIssue === "missing"
          ? l(
              "请上传封面图片（PNG 或 JPEG，最大 2 MB）。",
              "Add a cover image (PNG or JPEG, up to 2 MB).",
            )
          : coverIssue === "size"
            ? l("封面不能超过 2 MB。", "The cover must be 2 MB or smaller.")
            : l("封面仅支持 PNG 或 JPEG 图片。", "The cover must be a PNG or JPEG image."),
      );
      if (wizard.current) wizard.current.revealField("cover");
      else {
        const field = event.currentTarget.elements.namedItem("cover");
        if (field instanceof HTMLElement) field.focus();
      }
      return;
    }
    const codeCheck = modCodeProblem(data.mod_code, codeRequired);
    if (codeCheck) {
      setCodeTouched(true);
      setError(codeMessage(codeCheck));
      // Assistant : basculer sur l'étape du champ (il peut être masqué) ;
      // édition classique : focus direct (champ visible).
      if (wizard.current) wizard.current.revealField("mod_code");
      else {
        const field = event.currentTarget.elements.namedItem("mod_code");
        if (field instanceof HTMLElement) field.focus();
      }
      return;
    }
    if (!initial && !data.mod_code.trim() && !data.source_url.trim() && !hasFile) {
      setError(
        l(
          "请至少提供一个 Mod 分享码、来源链接或文件。",
          "Provide at least one mod code, source URL, or file.",
        ),
      );
      return;
    }
    if (!rights) {
      setError(
        l(
          "请先确认分享授权与公开范围。",
          "Please confirm sharing permission and the publication scope.",
        ),
      );
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const headers: Record<string, string> = {};
      if (!initial) {
        submissionId.current ??= crypto.randomUUID();
        headers["X-Submission-Id"] = submissionId.current;
      }
      const response = await fetch(
        initial ? `/api/mods/${encodeURIComponent(initial.id)}` : "/api/mods",
        {
          method: initial ? "PATCH" : "POST",
          headers,
          body: form,
        },
      );
      const result = (await response.json()) as {
        error?: string;
        item?: { id: string; status?: string };
      };
      if (!response.ok)
        throw new Error(
          result.error ||
            l(
              "保存失败，内容仍保留，请重试。",
              "Saving failed. Your content is still here; please try again.",
            ),
        );
      if (!result.item?.id)
        throw new Error(
          l(
            "服务器未返回作品编号，请刷新“我的投稿”确认结果后再试。",
            "No entry ID was returned. Check My submissions before retrying.",
          ),
        );
      // m15 — envoi réussi : brouillon local purgé, plus aucune écriture.
      if (wizardMode) {
        draftClosed.current = true;
        if (draftTimer.current) clearTimeout(draftTimer.current);
        clearModDraft(browserDraftStorage());
      }
      const published = curated && (result.item.status ?? initial?.status) === "approved";
      window.location.assign(
        published ? `/mods/${encodeURIComponent(result.item.id)}` : "/submissions",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : l(
              "保存未完成，内容仍保留，请重试。",
              "Saving did not finish. Your content is still here; please try again.",
            ),
      );
      submitting.current = false;
      setBusy(false);
    }
  }

  /* — Champs partagés entre l'assistant (nouvelle soumission) et le
   * formulaire d'édition : mêmes éléments, mêmes noms, mêmes garde-fous —
   * l'API ne change pas, seule la répartition en étapes varie. */
  const titleField = (
    <label>
      {l("Mod 名称（必填）", "Mod title (required)")}
      <Input
        name="title"
        required
        minLength={3}
        maxLength={100}
        value={data.title}
        onChange={(e) => change("title", e.target.value)}
      />
    </label>
  );
  const authorField = (
    <label>
      {l("作者 / 团队名（必填）", "Author / team (required)")}
      <Input
        name="author"
        required
        minLength={2}
        maxLength={80}
        value={data.author}
        onChange={(e) => change("author", e.target.value)}
      />
    </label>
  );
  const kindField = (
    <label>
      {l("Mod 类型", "Mod type")}
      <Select value={data.kind} onValueChange={(value) => change("kind", value)}>
        <SelectTrigger aria-label={l("Mod 类型", "Mod type")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(kindLabels).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {l(...label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
  const kindCustomField = data.kind === "other" && (
    <label>
      {l("自定义类型（选填）", "Your own type (optional)")}
      <Input
        name="kind_custom"
        maxLength={KIND_CUSTOM_MAX}
        value={kindCustom}
        onChange={(e) => {
          setKindCustom(e.target.value);
          setDirty(true);
        }}
        placeholder={l("例如：地图包、音效", "e.g. Map pack, sound effects")}
      />
    </label>
  );
  const usageField = (
    <label>
      {l("使用状态", "Usage status")}
      <Select value={data.usage_status} onValueChange={(value) => change("usage_status", value)}>
        <SelectTrigger aria-label={l("使用状态", "Usage status")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {usageStates.map((value) => (
            <SelectItem key={value} value={value}>
              {l(...usageLabels[value])}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
  const summaryField = (
    <label>
      {l("简短介绍（必填，10–300 字）", "Summary (required, 10–300 characters)")}
      <Textarea
        name="summary"
        rows={3}
        required
        minLength={10}
        maxLength={300}
        value={data.summary}
        onChange={(e) => change("summary", e.target.value)}
      />
    </label>
  );
  const descriptionField = (
    <label>
      {l(
        "详细介绍（必填，20–12,000 字）",
        "Detailed description (required, 20–12,000 characters)",
      )}
      <Textarea
        name="description"
        rows={9}
        required
        minLength={20}
        maxLength={12000}
        value={data.description}
        onChange={(e) => change("description", e.target.value)}
        placeholder={l(
          "介绍功能、适用场景、修改内容与已知问题。",
          "Describe features, intended use, changes, and known issues.",
        )}
      />
    </label>
  );
  const codeField = (
    <label>
      {codeRequired
        ? l("游戏内 Mod 分享码（必填）", "In-game mod codes (required)")
        : l("游戏内 Mod 分享码（选填）", "In-game mod codes (optional)")}
      <Textarea
        name="mod_code"
        rows={4}
        maxLength={2000}
        required={codeRequired}
        aria-invalid={codeError ? true : undefined}
        aria-describedby={codeError ? "mod-code-error mod-code-hint" : "mod-code-hint"}
        value={data.mod_code}
        onChange={(e) => change("mod_code", e.target.value)}
        onBlur={() => setCodeTouched(true)}
        placeholder={l(
          "玩法 Mod：mod-…\n视觉 Mod：mod-…",
          "Gameplay mod: mod-…\nVisual mod: mod-…",
        )}
      />
      <span className="mod-code-hint" id="mod-code-hint">
        {l(
          "每行一个 mod-… 分享码，可在分享码前附上名称或用途标签；请勿填写示例码。",
          "One mod-… code per line; an optional name or usage label may precede the code. Do not submit example codes.",
        )}
      </span>
      {codeError && (
        <span className="mod-code-error" id="mod-code-error" role="alert">
          {codeError}
        </span>
      )}
    </label>
  );
  const sourceField = (
    <label>
      {l("来源链接（选填）", "Source URL (optional)")}
      <Input
        name="source_url"
        type="url"
        maxLength={500}
        value={data.source_url}
        onChange={(e) => change("source_url", e.target.value)}
        placeholder="https://…"
      />
    </label>
  );
  const licenseField = (
    <label>
      {l("授权 / 许可证（选填）", "Permission / license (optional)")}
      <Input
        name="license"
        maxLength={200}
        value={data.license}
        onChange={(e) => change("license", e.target.value)}
        placeholder={l(
          "许可证名称或作者授权说明",
          "License name or author permission details",
        )}
      />
    </label>
  );
  const coverBox = (
    <>
      <label className="upload-box" data-filled={coverName ? "" : undefined}>
        {coverPreview ? (
          <img className="mod-cover-preview" src={coverPreview} alt="" />
        ) : (
          <ImageIcon size={28} />
        )}
        <strong>
          {coverName ||
            (coverRequired
              ? l("上传封面图片（必填）", "Upload a cover image (required)")
              : initial?.has_cover
                ? l("替换封面图片", "Replace cover image")
                : l("添加封面图片", "Add a cover image"))}
        </strong>
        <span>{l("PNG / JPEG · 最大 2 MB", "PNG / JPEG · Up to 2 MB")}</span>
        <Input
          name="cover"
          type="file"
          accept={MOD_COVER_ACCEPT}
          required={coverRequired}
          onChange={(e) => {
            const picked = e.target.files?.[0];
            setCoverName(picked?.name || "");
            setCoverPreview(
              picked && /^image\/(png|jpeg)$/.test(picked.type) ? URL.createObjectURL(picked) : "",
            );
            setDirty(true);
          }}
        />
      </label>
      {initial?.has_cover && (
        <p className="caption">
          {l(
            "已有封面；不选择新图片将保留原封面。",
            "A cover is already attached; leave the field empty to keep it.",
          )}
        </p>
      )}
    </>
  );
  const fileBox = (
    <>
      <label className="upload-box" data-filled={fileName ? "" : undefined}>
        <FileArchive size={28} />
        <strong>
          {fileName ||
            l(
              initial ? "替换 Mod 文件（选填）" : "上传 Mod 文件（选填）",
              initial ? "Replace mod file (optional)" : "Upload mod file (optional)",
            )}
        </strong>
        <span>{l(".lua / .zip / .png · 最大 10 MB", ".lua / .zip / .png · Up to 10 MB")}</span>
        <Input
          name="file"
          type="file"
          accept={MOD_FILE_ACCEPT}
          onChange={(e) => {
            setFileName(e.target.files?.[0]?.name || "");
            setDirty(true);
          }}
        />
      </label>
      {initial && (
        <p className="caption">
          {initial.has_file
            ? `${l("当前文件：", "Current file: ")}${initial.file_name}`
            : l("当前没有下载文件。", "No download file is currently attached.")}{" "}
          {l(
            "不选择新文件，将保留原文件。",
            "Leave the file field empty to keep the existing file.",
          )}
        </p>
      )}
      <p className="caption">
        {l(
          "请勿上传可执行安装器、账号信息、私人资料或未授权素材。文件检查不等于自动病毒扫描。",
          "Do not upload executable installers, account details, private information, or unauthorized assets. File checks are not an automatic virus scan.",
        )}
      </p>
    </>
  );
  const rightsLine = (
    <label className="check-line rights">
      <Checkbox
        checked={rights}
        onCheckedChange={(value) => setRights(value === true)}
        aria-label={l("确认分享授权", "Confirm sharing permission")}
      />
      <span>
        {l(
          "我拥有或已获授权分享上述内容，同意审核通过后公开资料、作者名、分享码及上传文件。我已阅读",
          "I own or have permission to share this content and agree to publish its details, author name, codes, and uploaded file after approval. I have read the ",
        )}
        <Link
          className="text-link inline-link"
          href="/guidelines"
          target="_blank"
          rel="noopener noreferrer"
        >
          {l("投稿规范", "submission guidelines")}
        </Link>
        {l("。", ".")}
      </span>
    </label>
  );
  const submitButton = (
    <Button className="button primary" type="submit" disabled={busy || !rights}>
      {busy
        ? l("正在保存…", "Saving…")
        : curated
          ? l("保存并更新档案", "Save and publish changes")
          : initial
            ? l("保存并重新提交审核", "Save and resubmit")
            : l("提交审核", "Submit for review")}
      <ArrowUpRight size={16} />
    </Button>
  );

  /* — Récapitulatif final (étape 05 de l'assistant) : valeurs contrôlées
   * (data), vide = mention dédiée — jamais de champ muet. */
  const value = (v: string) => (v.trim() ? v.trim() : tk("submit.recap.empty"));
  const brief = (v: string, max = 90) => {
    const s = v.trim().replace(/\s+/g, " ");
    return s.length > max ? `${s.slice(0, max)}…` : s;
  };
  const codeCount = data.mod_code
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean).length;
  const recapRow = (label: string, dd: React.ReactNode) => (
    <div>
      <dt>{label}</dt>
      <dd>{dd}</dd>
    </div>
  );
  const modRecap = (
    <div className="sw-recap">
      <h3 className="sw-recap-title">{tk("submit.recap.title")}</h3>
      <p className="sw-recap-intro">{tk("submit.recap.intro")}</p>
      <p className="sw-recap-hint">{tk("submit.recap.hint")}</p>
      <dl>
        {recapRow(tk("submit.recap.nameMod"), value(data.title))}
        {recapRow(tk("submit.recap.author"), value(data.author))}
        {recapRow(tk("submit.recap.kind"), modKindLabel(data.kind, kindCustom, (pair) => l(...pair)))}
        {recapRow(tk("submit.recap.usage"), l(...usageLabels[data.usage_status]))}
        {recapRow(tk("submit.recap.summary"), value(data.summary))}
        {recapRow(tk("submit.recap.description"), value(brief(data.description)))}
        {recapRow(
          tk("submit.recap.modCode"),
          codeCount ? tk("submit.recap.codes", { n: codeCount }) : tk("submit.recap.empty"),
        )}
        {recapRow(tk("submit.recap.source"), value(data.source_url))}
        {recapRow(tk("submit.recap.license"), value(data.license))}
        {recapRow(tk("submit.recap.cover"), value(coverName))}
        {recapRow(tk("submit.recap.modFile"), value(fileName))}
      </dl>
    </div>
  );

  // — Assistant : nouvelle soumission de Mod (/submit/mod) —
  if (wizardMode)
    return (
      <form className="map-editor" noValidate onSubmit={save}>
        <div className="editor-banner">
          <span>
            <Save size={18} />
            {dirty
              ? l("有尚未保存的修改", "You have unsaved changes")
              : l("建立新的 Mod 档案", "Create a new mod dossier")}
          </span>
          <div>
            <Link className="button" href="/submissions">
              {l("我的投稿", "My submissions")}
              <ArrowUpRight size={16} />
            </Link>
          </div>
        </div>
        {draftOffer && (
          <div className="notice mod-draft-offer draft-offer" role="status">
            <History size={18} aria-hidden="true" className="draft-offer-icon" />
            <p>
              {tk("submit.modDraft.found", { date: new Date(draftOffer.savedAt).toLocaleString() })}
            </p>
            <div className="review-buttons">
              <Button type="button" className="button primary" onClick={resumeDraft}>
                {tk("submit.modDraft.resume")}
              </Button>
              <Button type="button" className="button" onClick={discardDraft}>
                <RotateCcw size={16} aria-hidden="true" />
                {tk("submit.modDraft.restart")}
              </Button>
            </div>
          </div>
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <div className="mod-editor-layout">
          <SubmitWizard
            ref={wizard}
            className="atlas-form panel"
            onStep={(step) => {
              // Sauvegarde immédiate à chaque changement d'étape.
              stepRef.current = step;
              if (dirty) writeDraft();
            }}
            steps={[
              {
                id: "identity",
                label: tk("submit.modSteps.name"),
                heading: l("Mod 基本资料", "Mod essentials"),
                intro: l(
                  "请填写实际功能、测试情况与玩家需要知道的限制。",
                  "Describe actual features, testing, and the limitations players need to know.",
                ),
                content: <div className="mod-form-grid">{titleField}{authorField}</div>,
              },
              {
                id: "profile",
                label: tk("submit.modSteps.profile"),
                heading: tk("submit.modHeadings.setup"),
                intro: tk("submit.modHeadings.setupIntro"),
                content: (
                  <div className="mod-form-grid">
                    {kindField}
                    {kindCustomField}
                    {usageField}
                  </div>
                ),
              },
              {
                id: "brief",
                label: tk("submit.modSteps.brief"),
                heading: tk("submit.modHeadings.brief"),
                intro: tk("submit.modHeadings.briefIntro"),
                content: (
                  <>
                    {summaryField}
                    {descriptionField}
                  </>
                ),
              },
              {
                id: "share",
                label: tk("submit.modSteps.share"),
                heading: tk("submit.modHeadings.share"),
                intro: tk("submit.modHeadings.shareIntro"),
                content: (
                  <>
                    {codeField}
                    {coverBox}
                    {sourceField}
                    {licenseField}
                    {fileBox}
                  </>
                ),
              },
              {
                id: "confirm",
                label: tk("submit.modSteps.confirm"),
                heading: tk("submit.modHeadings.confirm"),
                intro: tk("submit.modHeadings.confirmIntro"),
                content: (
                  <>
                    {modRecap}
                    {rightsLine}
                  </>
                ),
              },
            ]}
            finalAction={submitButton}
          />
          <aside className="detail-aside">
            <LivePreview>
              <ModPreviewCard
                data={data}
                kindCustom={kindCustom}
                origin="community"
                codeRequired={codeRequired}
              />
            </LivePreview>
            <section className="panel">
              <ShieldCheck size={28} />
              <h3>{l("审核通过后公开", "Published after review")}</h3>
              <p>
                {l(
                  "新投稿和社区作品修改会进入待审核状态；审核通过前不会公开更新。",
                  "New submissions and community edits enter review. Updates are not public until approved.",
                )}
              </p>
              <p className="caption">
                {tk("submit.modDraft.note")}
                {draftSavedAt !== null &&
                  ` ${tk("submit.modDraft.saved", { time: new Date(draftSavedAt).toLocaleTimeString() })}`}
              </p>
            </section>
          </aside>
        </div>
      </form>
    );

  // — Édition d'un dossier existant : formulaire d'un bloc (inchangé) —
  return (
    <>
      <form className="map-editor" onSubmit={save}>
      <div className="editor-banner">
        <span>
          <Save size={18} />
          {dirty
            ? l("有尚未保存的修改", "You have unsaved changes")
            : initial
              ? l("正在编辑 Mod 档案", "Editing a mod dossier")
              : l("建立新的 Mod 档案", "Create a new mod dossier")}
        </span>
        <div>
          <Link
            className="button"
            href={curated ? `/mods/${encodeURIComponent(initial.id)}` : "/submissions"}
          >
            {curated ? l("查看 Mod", "View mod") : l("我的投稿", "My submissions")}
            <ArrowUpRight size={16} />
          </Link>
          {submitButton}
        </div>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <div className="mod-editor-layout">
        <section className="atlas-form panel">
          <div className="form-section-heading">
            <span>01</span>
            <div>
              <h2>{l("Mod 基本资料", "Mod essentials")}</h2>
              <p>
                {l(
                  "请填写实际功能、测试情况与玩家需要知道的限制。",
                  "Describe actual features, testing, and the limitations players need to know.",
                )}
              </p>
            </div>
          </div>
          <div className="mod-form-grid">
            {titleField}
            {authorField}
            {kindField}
            {kindCustomField}
            {usageField}
          </div>
          {summaryField}
          {descriptionField}
          {codeField}
        </section>
        <aside className="detail-aside">
          <LivePreview>
            <ModPreviewCard
              data={data}
              kindCustom={kindCustom}
              origin={initial?.origin ?? "community"}
              codeRequired={codeRequired}
            />
          </LivePreview>
          <section className="atlas-form panel">
            <div className="form-section-heading">
              <FileArchive size={24} />
              <div>
                <h2>{l("文件与来源", "Files and attribution")}</h2>
                <p>
                  {l(
                    "只分享你有权公开的内容。",
                    "Share only content you have permission to publish.",
                  )}
                </p>
              </div>
            </div>
            {coverBox}
            {sourceField}
            {licenseField}
            {fileBox}
          </section>
          <section className="panel">
            <ShieldCheck size={28} />
            <h3>
              {curated
                ? l("管理员维护的精选档案", "Admin-maintained curated entry")
                : l("审核通过后公开", "Published after review")}
            </h3>
            <p>
              {curated
                ? l(
                    "精选档案的资料修改立即生效；保存前请核对分享码、说明与文件。",
                    "Curated metadata changes take effect immediately. Check codes, instructions, and files before saving.",
                  )
                : l(
                    "新投稿和社区作品修改会进入待审核状态；审核通过前不会公开更新。",
                    "New submissions and community edits enter review. Updates are not public until approved.",
                  )}
            </p>
            <p className="caption">
              {l(
                "版本冲突时不会覆盖他人的修改。离开此页前请保存，未保存内容不会自动同步。",
                "Revision conflicts will not overwrite someone else's changes. Save before leaving; unsaved content is not synced.",
              )}
            </p>
          </section>
          {initial?.feedback && (
            <section className="panel">
              <h3>{l("审核反馈", "Review feedback")}</h3>
              <p className="mod-detail-copy">{initial.feedback}</p>
            </section>
          )}
          <section className="panel">
            {rightsLine}
            <Button className="button primary mt-5" type="submit" disabled={busy || !rights}>
              {busy
                ? l("正在保存…", "Saving…")
                : curated
                  ? l("保存并更新档案", "Save and publish changes")
                  : initial
                    ? l("保存并重新提交审核", "Save and resubmit")
                    : l("提交审核", "Submit for review")}
              <ArrowUpRight size={16} />
            </Button>
          </section>
        </aside>
      </div>
      </form>
      {/* SB4 — zone danger : soumissions communautaires uniquement. Les
          entrées éditoriales (origin != "community") sont du contenu du
          site — le serveur les refuse de toute façon. */}
      {initial && initial.origin === "community" && (
        <section className="panel deletion-zone">
          <h3>{l("永久删除此 Mod", "Delete this mod permanently")}</h3>
          <p className="meta muted">
            {l(
              "删除后无法恢复：档案、文件与审核记录一并清除。",
              "Deletion cannot be undone: the record, its file and review history are removed.",
            )}
          </p>
          <div className="review-buttons">
            <DeleteCreation
              kind="mod"
              id={initial.id}
              title={data.title}
              revision={initial.revision}
              onDone={() => window.location.assign("/submissions")}
            />
          </div>
        </section>
      )}
    </>
  );
}
