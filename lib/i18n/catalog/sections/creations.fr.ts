/** Section `creations.*` — français (page auteur « Mes créations », 0024). */
import type { creationsEn } from "./creations.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const creationsFr: Shape<typeof creationsEn> = {
  privateBanner: {
    map: "Carte privée : seuls vous et les administrateurs voyez cette page. Rendez-la publique depuis Mes créations.",
    mod: "Mod privé : seuls vous et les administrateurs voyez cette page. Rendez-le public depuis Mes créations.",
  },
  hub: {
    private: "En privé",
  },
  board: {
    filtersLabel: "Filtrer par statut",
    all: "Toutes",
    refresh: "Actualiser",
    submitMap: "Soumettre une carte",
    submitMod: "Soumettre un mod",
    loading: "Chargement de vos créations…",
    listLabelMap: "Mes cartes",
    listLabelMod: "Mes mods",
    loadError: "Impossible de charger vos créations. Réessayez.",
    emptyMapTitle: "Aucune carte pour l'instant",
    emptyMapText: "Soumettez votre première carte : elle passe en modération avant publication.",
    emptyModTitle: "Aucun mod pour l'instant",
    emptyModText: "Soumettez votre premier mod : il passe en modération avant publication.",
    emptyFiltered: "Rien dans ce filtre.",
    scopeNote: "Seules vos propres créations sont listées ici.",
  },
  status: {
    pending: "En attente de revue",
    approved: "En ligne",
    rejected: "Modifications demandées",
    withdrawn: "Retrait",
  },
  visibility: {
    public: "Accès public",
    private: "Accès privé",
  },
  card: {
    submitted: "Envoi : {date}",
    revision: "rév. {n}",
    playersShort: "{n} joueurs",
    feedback: "Avis de modération",
    curated: "Entrée éditoriale",
    hint: {
      pending: "En attente d'un administrateur : invisible jusqu'à l'approbation.",
      rejected: "Modifications demandées : modifiez puis renvoyez en revue.",
      withdrawn: "Retrait : plus affiché ni téléchargeable. Fichiers et historique conservés.",
      private: "Accès privé : visible uniquement par vous et les administrateurs.",
      public: "Accès public : affiché sur le site et téléchargeable par tous.",
    },
    editNote: "Toute modification renvoie la création en modération ; elle reste masquée jusqu'à la nouvelle approbation.",
  },
  actions: {
    edit: "Modifier",
    view: "Voir la page",
    download: "Télécharger",
    makePrivate: "Passer en privé",
    makePublic: "Passer en public",
    withdraw: "Retirer",
    cancel: "Annuler",
    busy: "Enregistrement…",
  },
  confirm: {
    privateTitle: "Passer « {title} » en privé ?",
    privateText: "La création disparaît immédiatement des listes, pages et téléchargements publics. Vous y gardez accès et pouvez repasser en public à tout moment.",
    privateConfirm: "Passer en privé",
    publicTitle: "Passer « {title} » en public ?",
    publicText: "La version approuvée redevient immédiatement visible par tous.",
    publicConfirm: "Passer en public",
    withdrawTitle: "Retirer « {title} » ?",
    withdrawText: "La création n'est plus affichée ni téléchargeable. Fichiers et historique de revue sont conservés ; pour la rétablir, modifiez-la puis renvoyez-la en revue.",
    withdrawConfirm: "Retirer",
  },
  done: {
    private: "« {title} » est maintenant en privé.",
    public: "« {title} » est de nouveau en public.",
    withdrawn: "Retrait de « {title} » effectué.",
  },
  errors: {
    not_published: "Seules les créations publiées peuvent être rendues privées ou publiques.",
    curated: "Les entrées éditoriales sont du contenu du site : bascule impossible ici.",
    forbidden: "Seul l'auteur ou un administrateur peut faire cela.",
    not_found: "Cette création n'existe plus ou a été retirée.",
    conflict: "La création a été modifiée ailleurs. La liste a été actualisée ; réessayez.",
    signIn: "Votre session a expiré. Reconnectez-vous.",
    rateLimited: "Trop d'actions d'affilée. Réessayez dans un instant.",
    generic: "L'action n'a pas abouti. Réessayez.",
  },
};
