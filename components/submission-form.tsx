"use client";
import { T, useI18n } from "@/components/i18n";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/site-link";
import {
  UploadCloud,
  CheckCircle2,
  ArrowUpRight,
  ShieldCheck,
  FileArchive,
  RotateCcw,
  History,
} from "lucide-react";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { mapCodeLooksPlausible, normalizeMapCode } from "@/lib/map-code";
import { MapModsField, modListProblem } from "@/components/map-mods-field";
import { LivePreview, MapPreviewCard, type MapDraft } from "@/components/live-preview";
import { SubmitWizard, type SubmitWizardHandle } from "@/components/submit-wizard";
import { useT } from "@/components/i18n-catalog";
import {
  TeamFormatField,
  teamFormatErrorText,
  teamFormatProblemFromCode,
} from "@/components/team-format-field";
import { TeamFormatBadge } from "@/components/team-format-badge";
import { checkTeamFormat } from "@/lib/team-format";
import { PopulationField, populationErrorText } from "@/components/population-field";
import { checkPopulation, populationProblemFromCode } from "@/lib/map-population";
import {
  MAP_COVER_ACCEPT,
  MAP_PACKAGE_ACCEPT,
  mapCoverProblem,
  mapPackageProblem,
} from "@/lib/map-files";
import {
  MAP_DRAFT_DEBOUNCE_MS,
  browserMapDraftStorage,
  clearMapDraft,
  emptyMapDraft,
  loadMapDraft,
  saveMapDraft,
  type MapDraft as SavedMapDraft,
  type MapDraftFields,
} from "@/lib/map-draft";

/** Assistant multi-étapes (15/12/2026, demande joueur) : une question à la
 *  fois — 01 nom + auteur (prérempli SB7-a), 02 joueurs max + type, 03
 *  description + mods requis, 04 code de partage + fichiers, 05
 *  récapitulatif + autorisation + envoi. Aucun champ retiré ; un seul
 *  ajouté (17/12/2026, m14) : « Format des équipes » (team_format, étape 02,
 *  optionnel, validé client ET serveur — lib/team-format.ts).
 *  m25 (17/12/2026) : « Population » (population, étape 04 juste après le
 *  code de partage ; texte libre court « 185% », optionnel, validé client ET
 *  serveur — lib/map-population.ts).
 *  m15b (17/12/2026) : paquet ZIP OU PNG (lib/map-files.ts), couverture
 *  OBLIGATOIRE (client + serveur 400 cover_required), brouillon local
 *  auto-sauvegardé (lib/map-draft.ts, même UX que le formulaire mod) :
 *  même <form>, mêmes noms de champs, mêmes garde-fous serveur (l'API
 *  /api/atlas/submissions est inchangée) — les panneaux restent montés
 *  (hidden), la saisie survit aux allers-retours. L'aperçu live (aside,
 *  chantier F) suit la saisie comme avant. */
const MAP_STEPS = 5;
/** Circuit de curation (libellé numéroté, explication) — clés i18n existantes. */
const CURATION_STEPS: ReadonlyArray<readonly [string, string]> = [
  ["01 · 玩家投稿", "地图文件、封面与说明进入待审核区。"],
  ["02 · 管理员检阅", "核对分享权限、检查文件、实机测试和说明一致性。"],
  ["03 · 发布或退回", "通过后展示给玩家；需要修改时附具体意见。"],
];
export function SubmissionForm({
  initialAuthor = "",
  modSuggestions = [],
}: {
  initialAuthor?: string;
  /** Noms des mods publiés du site (fournis par la page serveur). */
  modSuggestions?: readonly string[];
}) {
  const { t } = useI18n();
  const tk = useT();
  const [category, setCategory] = useState("历史战役"),
    [rights, setRights] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false),
    [fileName, setFileName] = useState(""),
    [coverName, setCoverName] = useState(""),
    [mapCode, setMapCode] = useState(""),
    [players, setPlayers] = useState("30"),
    [teamFormat, setTeamFormat] = useState(""),
    [population, setPopulation] = useState(""),
    [coverUrl, setCoverUrl] = useState("");
  const formEl = useRef<HTMLFormElement>(null);
  const wizard = useRef<SubmitWizardHandle>(null);
  /* m15b — brouillon auto-sauvegardé (localStorage de l'appareil, jamais le
   * serveur ; lib/map-draft.ts). `draftOffer` = brouillon trouvé à
   * l'ouverture, en attente du choix Reprendre / Recommencer ; tant que le
   * choix n'est pas fait, aucune écriture (le brouillon reste intact).
   * `seed` = valeurs initiales des champs non contrôlés ; une reprise
   * remonte l'assistant (clé `formKey`) avec ces valeurs. */
  const [seed, setSeed] = useState<MapDraftFields>({ ...emptyMapDraft, author: initialAuthor });
  const [formKey, setFormKey] = useState(0);
  const [draftOffer, setDraftOffer] = useState<SavedMapDraft | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const draftReady = useRef(false);
  const draftClosed = useRef(false);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepRef = useRef(0);
  const categoryRef = useRef("历史战役");
  useEffect(() => {
    // Lecture différée en macrotâche (règle react-hooks/set-state-in-effect) :
    // localStorage n'existe qu'au client, après hydratation.
    const timer = setTimeout(() => {
      const found = loadMapDraft(browserMapDraftStorage(), Date.now(), initialAuthor);
      if (found) setDraftOffer(found);
      else draftReady.current = true;
    }, 0);
    return () => {
      clearTimeout(timer);
      if (draftTimer.current) clearTimeout(draftTimer.current);
    };
  }, [initialAuthor]);
  const collectDraft = (form: HTMLFormElement): MapDraftFields => {
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "");
    return {
      title: text("title"),
      author: text("author"),
      players: text("players"),
      team_format: text("team_format"),
      category: categoryRef.current,
      summary: text("summary"),
      description: text("description"),
      mods: text("mods"),
      map_code: text("map_code"),
      population: text("population"),
    };
  };
  const writeDraft = () => {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    if (!draftReady.current || draftClosed.current || !formEl.current) return;
    const now = Date.now();
    if (
      saveMapDraft(
        browserMapDraftStorage(),
        collectDraft(formEl.current),
        stepRef.current,
        now,
        initialAuthor,
      )
    )
      setDraftSavedAt(now);
  };
  // Débounce ~1 s pendant la saisie.
  const scheduleDraft = () => {
    if (!draftReady.current || draftClosed.current) return;
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(writeDraft, MAP_DRAFT_DEBOUNCE_MS);
  };
  const resumeDraft = () => {
    if (!draftOffer) return;
    const { data, step, savedAt } = draftOffer;
    setSeed(data);
    setPlayers(data.players);
    setTeamFormat(data.team_format);
    setMapCode(data.map_code);
    setPopulation(data.population);
    setCategory(data.category);
    categoryRef.current = data.category;
    setFormKey((k) => k + 1);
    stepRef.current = step;
    draftReady.current = true;
    setDraftSavedAt(savedAt);
    setDraftOffer(null);
    // Après le rendu des valeurs restaurées : aperçu à jour, puis retour à
    // l'étape enregistrée.
    setTimeout(() => {
      readNow();
      wizard.current?.goTo(step);
    }, 0);
  };
  const discardDraft = () => {
    clearMapDraft(browserMapDraftStorage());
    setDraftOffer(null);
    draftReady.current = true;
    setDraftSavedAt(null);
  };
  /* Chantier F — aperçu live : le formulaire est en champs natifs, on relit
   * les valeurs au fil de la frappe (délégation d'événement sur le <form>,
   * léger délai anti-rebond) ; catégorie/couverture suivent leurs états.
   * readNow : relecture immédiate à l'arrivée sur le récapitulatif (dernière
   * étape de l'assistant) pour que celui-ci soit à jour sans attendre le
   * délai anti-rebond. */
  const [draft, setDraft] = useState<MapDraft>({
    title: "",
    author: initialAuthor,
    category: "历史战役",
    summary: "",
    description: "",
    gameVersion: "",
    players: "30",
    mods: "",
    coverUrl: "",
    mapCode: "",
  });
  const readTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const coverUrlRef = useRef("");
  const readDraft = (form: HTMLFormElement): MapDraft => {
    const data = new FormData(form);
    return {
      title: String(data.get("title") || ""),
      author: String(data.get("author") || ""),
      category,
      summary: String(data.get("summary") || ""),
      description: String(data.get("description") || ""),
      // Version du jeu retirée du formulaire (12/12/2026) : l'aperçu
      // (MapDraft, partagé) garde le champ, toujours vide ici.
      gameVersion: "",
      players: String(data.get("players") || ""),
      mods: String(data.get("mods") || ""),
      coverUrl: coverUrlRef.current,
      mapCode: String(data.get("map_code") || ""),
    };
  };
  const readNow = () => {
    if (formEl.current) setDraft(readDraft(formEl.current));
  };
  const scheduleRead = (form: HTMLFormElement) => {
    if (readTimer.current) clearTimeout(readTimer.current);
    readTimer.current = setTimeout(() => setDraft(readDraft(form)), 120);
  };
  const onCoverChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setCoverName(file?.name || "");
    if (coverUrlRef.current) URL.revokeObjectURL(coverUrlRef.current);
    coverUrlRef.current = file ? URL.createObjectURL(file) : "";
    setCoverUrl(coverUrlRef.current);
  };
  const id = useRef<string | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    // Assistant : navigation libre entre étapes → on revalide TOUTES les
    // étapes (contraintes natives) avant l'envoi ; à la première étape
    // invalide on y bascule avec le message du champ concerné.
    if (wizard.current && !wizard.current.validateAll()) return;
    const data = new FormData(e.currentTarget);
    data.set("category", category);
    data.set("rights", String(rights));
    const file = data.get("file");
    const cover = data.get("cover");
    // SB5 : code de partage OU paquet (ZIP / PNG, m15b) — au moins l'un des
    // deux. Le serveur revalide (le contournement par requête directe est
    // couvert par les tests) ; ce contrôle ne sert qu'au message immédiat.
    const hasCode = normalizeMapCode(String(data.get("map_code") || "")) !== "";
    const hasFile = file instanceof File && file.size > 0;
    if (!hasCode && !hasFile) {
      setError("请填写游戏内分享码，或上传地图 ZIP / PNG 文件（至少一项）。");
      wizard.current?.revealField("map_code");
      return;
    }
    if (hasFile && mapPackageProblem(file as File)) {
      setError("请选择 10 MB 以内的地图 ZIP 或 PNG 文件。");
      wizard.current?.revealField("file");
      return;
    }
    // m15b — couverture OBLIGATOIRE (même règle que le serveur).
    const coverIssue = mapCoverProblem(cover instanceof File ? cover : null);
    if (coverIssue) {
      setError(
        coverIssue === "missing"
          ? "请上传地图封面图片（PNG 或 JPEG，最大 2 MB）。"
          : coverIssue === "size"
            ? "封面不能超过 2 MB。"
            : "封面仅支持 PNG 或 JPEG 图片。",
      );
      wizard.current?.revealField("cover");
      return;
    }
    const modsProblem = modListProblem(String(data.get("mods") || ""));
    if (modsProblem) {
      setError(modsProblem);
      wizard.current?.revealField("mods");
      return;
    }
    // 0034 — même règle que le serveur (filet si la validité native a été
    // contournée) : motif XvX/XvsX, X égaux, 2X = joueurs max.
    const playersNow = Number(data.get("players"));
    const teamCheck = checkTeamFormat(String(data.get("team_format") || ""), playersNow);
    if (!teamCheck.ok) {
      setError(teamFormatErrorText(tk, teamCheck.problem, playersNow));
      wizard.current?.revealField("team_format");
      return;
    }
    // 0036 — population : texte libre court (même règle que le serveur).
    const populationCheck = checkPopulation(String(data.get("population") || ""));
    if (!populationCheck.ok) {
      setError(populationErrorText(tk, populationCheck.problem));
      wizard.current?.revealField("population");
      return;
    }
    if (!rights) {
      setError("请确认投稿授权与公开范围。");
      return;
    }
    setBusy(true);
    setError("");
    id.current ||= crypto.randomUUID();
    try {
      const r = await fetch("/api/atlas/submissions", {
        method: "POST",
        headers: { "X-Submission-Id": id.current },
        body: data,
      });
      const d = (await r.json()) as { error?: string; code?: string };
      const teamProblem = teamFormatProblemFromCode(d.code);
      if (!r.ok && teamProblem) {
        setError(teamFormatErrorText(tk, teamProblem, playersNow));
        wizard.current?.revealField("team_format");
        return;
      }
      const populationProblem = populationProblemFromCode(d.code);
      if (!r.ok && populationProblem) {
        setError(populationErrorText(tk, populationProblem));
        wizard.current?.revealField("population");
        return;
      }
      if (!r.ok) {
        if (d.code === "cover_required") wizard.current?.revealField("cover");
        throw new Error(d.error);
      }
      // m15b — envoi réussi : brouillon local purgé, plus aucune écriture.
      draftClosed.current = true;
      if (draftTimer.current) clearTimeout(draftTimer.current);
      clearMapDraft(browserMapDraftStorage());
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "提交失败，内容仍保留，请重试。");
    } finally {
      setBusy(false);
    }
  }
  if (done)
    return (
      <div className="success-surface">
        <CheckCircle2 size={52} />
        <p className="eyebrow">
          <T text="SUBMISSION RECEIVED" />
        </p>
        <h2>
          <T text={"已收到，等待管理员检阅。"} />
        </h2>
        <p>
          <T text={"地图和封面尚未公开。你可以在“我的投稿”查看审核状态与修改意见。"} />
        </p>
        <Link className="button primary" href="/submissions">
          <T text={"查看我的投稿"} /> <ArrowUpRight size={18} />
        </Link>
      </div>
    );
  /* Récapitulatif final (étape 05) : lecture du brouillon (aperçu live). */
  const value = (v: string) => (v.trim() ? v.trim() : tk("submit.recap.empty"));
  const brief = (v: string, max = 90) => {
    const s = v.trim().replace(/\s+/g, " ");
    return s.length > max ? `${s.slice(0, max)}…` : s;
  };
  const modNames = draft.mods
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const teamCheckNow = checkTeamFormat(teamFormat, Number(players));
  const teamFormatShown = teamCheckNow.ok ? teamCheckNow.value : null;
  const populationCheckNow = checkPopulation(population);
  const populationShown = populationCheckNow.ok ? populationCheckNow.value : null;
  const recapRow = (label: string, dd: React.ReactNode) => (
    <div>
      <dt>{label}</dt>
      <dd>{dd}</dd>
    </div>
  );
  return (
    <div className="form-layout submit-layout">
      <div className="submit-main">
        {/* noValidate : la validation native se fait PAR étape (assistant) et
          globalement avant l'envoi (validateAll) — sinon le navigateur
          bloquerait silencieusement sur un champ requis encore masqué. */}
        <form
          className="atlas-form panel"
          ref={formEl}
          noValidate
          onSubmit={submit}
          onInput={(e) => {
            scheduleRead(e.currentTarget);
            scheduleDraft();
          }}
        >
          {draftOffer && (
            <div className="notice map-draft-offer draft-offer" role="status">
              <History size={18} aria-hidden="true" className="draft-offer-icon" />
              <p>
                {tk("submit.mapDraft.found", {
                  date: new Date(draftOffer.savedAt).toLocaleString(),
                })}
              </p>
              <div className="review-buttons">
                <Button type="button" className="button primary" onClick={resumeDraft}>
                  {tk("submit.mapDraft.resume")}
                </Button>
                <Button type="button" className="button" onClick={discardDraft}>
                  <RotateCcw size={16} aria-hidden="true" />
                  {tk("submit.mapDraft.restart")}
                </Button>
              </div>
            </div>
          )}
          <SubmitWizard
            key={formKey}
            ref={wizard}
            banner={
              error ? (
                <div className="notice error" role="alert">
                  <T text={error} />
                </div>
              ) : undefined
            }
            steps={[
              {
                id: "identity",
                label: tk("submit.mapSteps.name"),
                heading: t("建立地图档案"),
                intro: t("填写玩家需要知道的实际信息。"),
                content: (
                  <div className="form-grid">
                    <label>
                      <T text={"地图名称"} />{" "}
                      <Input
                        name="title"
                        required
                        minLength={2}
                        maxLength={60}
                        defaultValue={seed.title}
                        placeholder={t("例如：伏尔加河防线")}
                      />
                    </label>
                    <label>
                      <T text={"作者 / 团队名"} />{" "}
                      <Input
                        name="author"
                        required
                        minLength={2}
                        maxLength={40}
                        defaultValue={seed.author}
                        placeholder={t("公开显示的创作者名称")}
                      />
                      {initialAuthor && (
                        <small className="field-hint">
                          <T text={"已按账号昵称预填，可修改；与昵称一致时展示“创作者已验证”。"} />
                        </small>
                      )}
                    </label>
                  </div>
                ),
              },
              {
                id: "setup",
                label: tk("submit.mapSteps.setup"),
                heading: tk("submit.mapHeadings.setup"),
                intro: tk("submit.mapHeadings.setupIntro"),
                content: (
                  <div className="form-grid">
                    <label>
                      <T text={"最大玩家数"} />{" "}
                      <Input
                        name="players"
                        type="number"
                        min={1}
                        max={60}
                        required
                        value={players}
                        onChange={(e) => setPlayers(e.target.value)}
                      />
                    </label>
                    <TeamFormatField
                      value={teamFormat}
                      onChange={setTeamFormat}
                      players={Number(players)}
                    />
                    <label>
                      <T text={"地图类型"} />{" "}
                      <Select
                        value={category}
                        onValueChange={(c) => {
                          setCategory(c);
                          categoryRef.current = c;
                          setDraft((d) => ({ ...d, category: c }));
                          scheduleDraft();
                        }}
                      >
                        <SelectTrigger aria-label={t("地图类型")}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {["历史战役", "团队对抗", "生存合作", "自定义玩法"].map((c) => (
                            <SelectItem key={c} value={c}>
                              <T text={c} />
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </label>
                  </div>
                ),
              },
              {
                id: "brief",
                label: tk("submit.mapSteps.brief"),
                heading: tk("submit.mapHeadings.brief"),
                intro: tk("submit.mapHeadings.briefIntro"),
                content: (
                  <>
                    <label>
                      <T text={"一句话介绍"} />{" "}
                      <Input
                        name="summary"
                        required
                        minLength={10}
                        maxLength={180}
                        defaultValue={seed.summary}
                        placeholder={t("10–180 字，介绍这张地图最值得玩的地方")}
                      />
                    </label>
                    <label>
                      <T text={"地图玩法与使用说明"} />{" "}
                      <Textarea
                        name="description"
                        required
                        minLength={30}
                        maxLength={6000}
                        rows={7}
                        defaultValue={seed.description}
                        placeholder={t(
                          "至少 30 字。说明胜利条件、阵营设置、安装/导入方法、已知问题及实际测试情况。",
                        )}
                      />
                    </label>
                    <MapModsField
                      name="mods"
                      defaultValue={seed.mods}
                      onChange={scheduleDraft}
                      suggestions={modSuggestions}
                      label="所需 Mod 与加载顺序（选填）"
                    />
                  </>
                ),
              },
              {
                id: "share",
                label: tk("submit.mapSteps.share"),
                heading: t("上传地图包与封面"),
                intro: t(
                  "没有 ZIP / PNG 文件？只填分享码也可以投稿；封面图片必填。文件在审核前保持私有。",
                ),
                content: (
                  <>
                    <label>
                      <T text={"游戏内地图分享码"} />
                      <Input
                        name="map_code"
                        maxLength={150}
                        value={mapCode}
                        onChange={(e) => setMapCode(e.target.value)}
                        placeholder={t("例如：map-1c54042c，与 ZIP / PNG 文件至少提供一项")}
                      />
                      {mapCode.trim() && !mapCodeLooksPlausible(mapCode) && (
                        <small className="field-warning" role="status">
                          <T
                            text={
                              "这个代码的格式不像游戏导出的 map-XXXXXXXX，请核对后继续（仍可提交）。"
                            }
                          />
                        </small>
                      )}
                    </label>
                    <PopulationField value={population} onChange={setPopulation} />
                    <div className="upload-grid">
                      <label className="upload-box" data-filled={fileName ? "" : undefined}>
                        <FileArchive size={30} />
                        <strong>
                          <T text={fileName || "选择地图 ZIP / PNG 文件"} />
                        </strong>
                        <span>
                          <T text={"选填 · ZIP / PNG · 最大 10 MB · 与分享码至少提供一项"} />
                        </span>
                        <Input
                          type="file"
                          name="file"
                          accept={MAP_PACKAGE_ACCEPT}
                          onChange={(e) => setFileName(e.target.files?.[0]?.name || "")}
                        />
                      </label>
                      <label className="upload-box" data-filled={coverName ? "" : undefined}>
                        <UploadCloud size={30} />
                        <strong>
                          <T text={coverName || "添加地图封面（必填）"} />
                        </strong>
                        <span>
                          <T text={"必填 · PNG / JPEG · 最大 2 MB"} />
                        </span>
                        <Input
                          type="file"
                          name="cover"
                          required
                          accept={MAP_COVER_ACCEPT}
                          onChange={onCoverChange}
                        />
                      </label>
                    </div>
                  </>
                ),
              },
              {
                id: "confirm",
                label: tk("submit.mapSteps.confirm"),
                heading: tk("submit.mapHeadings.confirm"),
                intro: tk("submit.mapHeadings.confirmIntro"),
                content: (
                  <>
                    <div className="sw-recap">
                      <h3 className="sw-recap-title">{tk("submit.recap.title")}</h3>
                      <p className="sw-recap-intro">{tk("submit.recap.intro")}</p>
                      <p className="sw-recap-hint">{tk("submit.recap.hint")}</p>
                      <dl>
                        {recapRow(tk("submit.recap.name"), value(draft.title))}
                        {recapRow(tk("submit.recap.author"), value(draft.author))}
                        {recapRow(
                          tk("submit.recap.players"),
                          draft.players.trim() ? `${draft.players.trim()} ${t("人")}` : value(""),
                        )}
                        {recapRow(
                          tk("submit.recap.teamFormat"),
                          teamFormatShown ? (
                            <TeamFormatBadge format={teamFormatShown} />
                          ) : (
                            tk("submit.recap.empty")
                          ),
                        )}
                        {recapRow(tk("submit.recap.category"), t(draft.category))}
                        {recapRow(tk("submit.recap.summary"), value(draft.summary))}
                        {recapRow(tk("submit.recap.description"), value(brief(draft.description)))}
                        {recapRow(
                          tk("submit.recap.mods"),
                          modNames.length
                            ? brief(
                                modNames.slice(0, 4).join(" · ") +
                                  (modNames.length > 4 ? ` +${modNames.length - 4}` : ""),
                              )
                            : tk("submit.recap.empty"),
                        )}
                        {recapRow(tk("submit.recap.mapCode"), value(draft.mapCode))}
                        {recapRow(
                          tk("submit.recap.population"),
                          populationShown ?? tk("submit.recap.empty"),
                        )}
                        {recapRow(tk("submit.recap.file"), value(fileName))}
                        {recapRow(tk("submit.recap.cover"), value(coverName))}
                      </dl>
                    </div>
                    <label className="check-line rights">
                      <Checkbox
                        checked={rights}
                        onCheckedChange={(v) => setRights(v === true)}
                        aria-label={t("确认投稿授权")}
                      />
                      <span>
                        <T
                          text={
                            "我拥有或已获授权分享上述内容，同意审核通过后公开地图资料、作者名、封面及地图文件（ZIP / PNG）。我已阅读"
                          }
                        />
                        <Link className="text-link inline-link" href="/guidelines" target="_blank">
                          <T text={"投稿规范"} />
                        </Link>
                        <T text={"。"} />
                      </span>
                    </label>
                    <p className="meta muted">
                      <T text={"每人最多 3 份待审核，24 小时内最多投稿 5 次。"} />
                    </p>
                  </>
                ),
              },
            ]}
            finalAction={
              <Button className="button primary" type="submit" disabled={busy || !rights}>
                <T text={busy ? "正在提交，请稍候…" : "提交审核"} />
                <ArrowUpRight size={18} />
              </Button>
            }
            onStep={(i) => {
              if (i === MAP_STEPS - 1) readNow();
              // m15b — sauvegarde immédiate du brouillon à chaque étape.
              stepRef.current = i;
              writeDraft();
            }}
          />
          <p className="meta muted map-draft-note">
            {tk("submit.mapDraft.note")}
            {draftSavedAt !== null &&
              ` ${tk("submit.mapDraft.saved", { time: new Date(draftSavedAt).toLocaleTimeString() })}`}
          </p>
        </form>
        {/* 16/12/2026 — équilibre de page : la curation (01/02/03) passe sous
          l'assistant, compacte, dans la colonne principale ; l'aperçu live
          reste seul à droite (collant). Rangée d'icônes ressources et bloc
          « Que reste-t-il privé ? » retirés (demande utilisateur). */}
        <section className="panel submit-curation" aria-labelledby="submit-curation-title">
          <div className="submit-curation-head">
            <ShieldCheck size={22} aria-hidden="true" />
            <p className="eyebrow">
              <T text="CURATED, NOT AUTOMATIC" />
            </p>
            <h2 id="submit-curation-title">
              <T text={"先检查，再上架。"} />
            </h2>
          </div>
          {/* m24 : curation en frise (pastilles numérotées reliées, révélation
            décalée au défilement — primitive Reveal, garde reduced-motion /
            data-motion incluse). Textes i18n inchangés : le numéro « 01 »
            est extrait du libellé traduit pour la pastille. */}
          <ol className="submit-timeline">
            {CURATION_STEPS.map(([label, text], i) => {
              const full = t(label);
              const m = full.match(/^(\d+)\s*·\s*(.+)$/);
              return (
                <Reveal as="li" key={label} index={i} className="submit-timeline-item">
                  <span className="submit-timeline-dot" aria-hidden="true">
                    {m ? m[1] : String(i + 1).padStart(2, "0")}
                  </span>
                  <div className="submit-timeline-body">
                    <b>{m ? m[2] : full}</b>
                    <p>
                      <T text={text} />
                    </p>
                  </div>
                </Reveal>
              );
            })}
          </ol>
        </section>
      </div>
      <aside className="detail-aside submit-aside">
        <LivePreview>
          <MapPreviewCard
            draft={{
              ...draft,
              coverUrl,
              teamFormat: teamFormatShown,
              // Même règle que le serveur (author_verified) : auteur saisi ===
              // pseudo du compte (trim). Aperçu seulement.
              authorVerified:
                !!initialAuthor.trim() && draft.author.trim() === initialAuthor.trim(),
            }}
          />
        </LivePreview>
      </aside>
    </div>
  );
}
