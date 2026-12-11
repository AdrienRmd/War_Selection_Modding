/** Section `announcements.*` — français (annonces du site, 0029). */
import type { announcementsEn } from "./announcements.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const announcementsFr: Shape<typeof announcementsEn> = {
  home: {
    eyebrow: "WS ATLAS · ANNONCES",
    regionLabel: "Annonces du site",
    postedOn: "Publiée le {date}",
    analyzeCta: "Analyser un replay",
    analyzeHint: "Un code de replay ? L'analyseur complet est sur la page Replay.",
  },
  levels: {
    info: "Info",
    important: "Important",
  },
  admin: {
    listLabel: "Annonces",
    intro: "Les annonces publiées remplacent le bloc Replay de l'accueil (importantes d'abord, puis les plus récentes, 3 max). Sans annonce publiée, le bloc Replay s'affiche comme avant.",
    newTitle: "Nouvelle annonce",
    editTitle: "Modifier l'annonce",
    titleLabel: "Titre",
    titlePlaceholder: "ex. La saison 4 est lancée",
    bodyLabel: "Texte",
    bodyPlaceholder: "Texte brut — les retours à la ligne sont conservés, le HTML s'affiche tel quel.",
    levelLabel: "Niveau",
    publishNow: "Publier sur l'accueil",
    create: "Créer",
    save: "Enregistrer",
    cancel: "Annuler",
    edit: "Modifier",
    publish: "Publier",
    unpublish: "Dépublier",
    delete: "Supprimer",
    confirmDelete: "Confirmer la suppression",
    statusDraft: "Brouillon",
    statusPublished: "Publiée",
    created: "Annonce créée.",
    saved: "Annonce enregistrée.",
    deleted: "Annonce supprimée.",
    loading: "Chargement des annonces…",
    error: "Échec de l'action, réessayez.",
    refresh: "Actualiser",
    updatedOn: "Modifiée le {date}",
    publishedCount: "{n} publiée(s)",
  },
};
