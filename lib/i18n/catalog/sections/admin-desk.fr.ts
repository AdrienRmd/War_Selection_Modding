/** Section `admin.desk.*` — français (refonte /admin, 09/12/2026). */
import type { adminDeskEn } from "./admin-desk.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const adminDeskFr: Shape<typeof adminDeskEn> = {
  eyebrow: "Poste de modération",
  title: "Poste de commandement des revues",
  intro: "Chaque publication passe par une vérification humaine réelle. Identité et droits sont contrôlés côté serveur.",
  ingestLink: "Supervision de la récolte",
  backToDesk: "Poste de modération",
  denied: "Ce compte n'a pas les droits de modération.",
  pendingLegend: "Repère pulsé = en attente de revue",
  tabs: {
    creators: "Créateurs",
    feedback: "Feedback",
    announcements: "Annonces",
  },
  sections: {
    maps: { title: "Cartes soumises", hint: "Checklist, avis et publication des cartes envoyées par les joueurs." },
    captures: { title: "Captures en jeu", hint: "Captures d'écran rattachées aux fiches de cartes, en attente d'abord." },
    curation: { title: "Curation", hint: "Carte vedette, bannière des créateurs et archive de la collection." },
    mods: { title: "Mods soumis", hint: "Entrées communautaires à relire ; les entrées éditoriales restent modifiables." },
    replays: { title: "Replays soumis", hint: "Codes envoyés depuis l'analyseur de replays." },
    creators: { title: "Candidatures créateur", hint: "Identité, réseaux et œuvres revendiquées, vérifiés à la main." },
    feedback: { title: "Feedback des visiteurs", hint: "Suggestions d’amélioration et questions depuis toutes les pages, avec captures ; les réponses partent sur la page de suivi." },
    announcements: { title: "Annonces du site", hint: "Rédigées ici, affichées sur l'accueil à la place du bloc Replay (repli sur celui-ci sans annonce publiée)." },
  },
  thumb: {
    noCover: "Sans couverture",
    noPhoto: "Sans photo",
    open: "Ouvrir l'image en taille réelle",
  },
  empty: {
    captures: "File vide — aucune capture à relire.",
    creators: "File vide — aucune candidature créateur en attente.",
    replays: "File vide — aucun replay soumis pour l’instant.",
    feedback: "File vide — aucun feedback visiteur pour l’instant.",
    announcements: "Aucune annonce — l'accueil affiche le bloc Replay.",
  },
  pending: "{n} en attente",
};
