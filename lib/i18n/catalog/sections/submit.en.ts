/** Section `submit.*` — ENGLAIS (référence) — assistant multi-étapes de
 *  soumission (15/12/2026) : progression, boutons, libellés d'étapes et
 *  récapitulatif pour /submit (carte) et /submit/mod (mod).
 *  Les libellés de champs existants restent dans le dictionnaire historique
 *  (lib/english.ts) — cette section ne couvre que le NOUVEAU code. */
export const submitEn = {
  progress: "Submission progress",
  stepOf: "Step {n} of {total}",
  back: "Back",
  next: "Continue",
  mapSteps: {
    name: "Name & author",
    setup: "Match setup",
    brief: "Description",
    share: "Share & files",
    confirm: "Review & submit",
  },
  modSteps: {
    name: "Name & author",
    profile: "Type & status",
    brief: "Description",
    share: "Codes & files",
    confirm: "Review & submit",
  },
  mapHeadings: {
    setup: "Match settings",
    setupIntro: "Maximum players and map type, exactly as players will see them.",
    brief: "Description & required mods",
    briefIntro: "Everything players need to know before loading your map.",
    confirm: "Review & confirmation",
    confirmIntro: "Check your answers, confirm the sharing terms, then submit for review.",
  },
  modHeadings: {
    setup: "Mod type & usage",
    setupIntro: "How your mod is classified and how usable it currently is.",
    brief: "Summary & detailed description",
    briefIntro: "What your mod does, in your own words.",
    share: "Share codes, cover, source & file",
    shareIntro:
      "At least one valid mod-… code and a cover image are required; file and source link are optional.",
    confirm: "Review & confirmation",
    confirmIntro: "Check your answers, confirm the sharing terms, then submit for review.",
  },
  recap: {
    title: "Final recap",
    intro: "Everything below will be sent to the moderators.",
    hint: "Use the step buttons above to go back and change anything.",
    name: "Map name",
    nameMod: "Mod name",
    author: "Author / team",
    players: "Max players",
    category: "Map type",
    kind: "Mod type",
    usage: "Usage status",
    summary: "One-line intro",
    description: "Description",
    mods: "Required mods",
    mapCode: "Share code",
    modCode: "Mod codes",
    file: "Map ZIP",
    modFile: "Mod file",
    cover: "Cover image",
    source: "Source link",
    license: "License",
    empty: "(not filled in)",
    chars: "{n} characters",
    codes: "{n} code(s)",
  },
  /** m15 (17/12/2026) — brouillon local du formulaire mod (lib/mod-draft.ts). */
  modDraft: {
    found: "An unfinished mod draft was found on this device (saved {date}). Images and files must be selected again.",
    resume: "Resume draft",
    restart: "Start over",
    note: "Your draft is saved automatically on this device (images and files excluded), never on the server, and cleared after a successful submission.",
    saved: "Last saved: {time}",
  },
};
