/** Section `submit.*` — FRANÇAIS — assistant multi-étapes de soumission
 *  (15/12/2026) : progression, boutons, libellés d'étapes et récapitulatif
 *  pour /submit (carte) et /submit/mod (mod). */
import type { submitEn } from "./submit.en";

type Shape<T> = { readonly [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

export const submitFr: Shape<typeof submitEn> = {
  progress: "Progression de la soumission",
  stepOf: "Étape {n} sur {total}",
  back: "Précédent",
  next: "Continuer",
  mapSteps: {
    name: "Nom et auteur",
    setup: "Réglages de partie",
    brief: "Description",
    share: "Partage et fichiers",
    confirm: "Vérification et envoi",
  },
  modSteps: {
    name: "Nom et auteur",
    profile: "Type et état",
    brief: "Description",
    share: "Codes et fichiers",
    confirm: "Vérification et envoi",
  },
  mapHeadings: {
    setup: "Réglages de la partie",
    setupIntro: "Nombre maximal de joueurs et type de carte, tels que les joueurs les verront.",
    brief: "Description et mods requis",
    briefIntro: "Tout ce que les joueurs doivent savoir avant de lancer votre carte.",
    confirm: "Vérification et confirmation",
    confirmIntro:
      "Relisez vos réponses, confirmez les conditions de partage, puis envoyez en revue.",
  },
  mapDraft: {
    found: "Un brouillon de carte inachevé a été trouvé sur cet appareil (enregistré le {date}). Le fichier de carte et la couverture doivent être sélectionnés à nouveau.",
    resume: "Reprendre le brouillon",
    restart: "Recommencer à zéro",
    note: "Votre brouillon est enregistré automatiquement sur cet appareil (fichiers et images exclus), jamais sur le serveur, et effacé après un envoi réussi.",
    saved: "Dernier enregistrement : {time}",
  },
  modHeadings: {
    setup: "Type et état du mod",
    setupIntro: "Comment votre mod est classé et son niveau d'utilisation actuel.",
    brief: "Résumé et description détaillée",
    briefIntro: "Ce que fait votre mod, avec vos mots.",
    share: "Codes de partage, couverture, source et fichier",
    shareIntro:
      "Au moins un code mod-… valide et une image de couverture sont requis ; le fichier et le lien source sont facultatifs.",
    confirm: "Vérification et confirmation",
    confirmIntro:
      "Relisez vos réponses, confirmez les conditions de partage, puis envoyez en revue.",
  },
  teamFormat: {
    label: "Format des équipes (facultatif)",
    placeholder: "ex. 6vs6",
    hint: "{n} joueurs → {format}",
    hintNone: "{n} joueurs : pas de répartition en 2 à 8 équipes égales, laissez vide.",
    optional: "Laissez vide si la carte n'a pas d'équipes fixes.",
    badgeTitle: "Format des équipes",
    errors: {
      pattern: "Utilisez la forme XvsX, XvX ou multi-équipes (ex. 6vs6, 6v6, 3v3v3v3), de 2 à 8 équipes, nombres de 1 à 99, tailles identiques.",
      unequal: "Toutes les équipes doivent avoir la même taille (ex. 6vs6, 3vs3vs3vs3).",
      players: "Le format doit correspondre au nombre maximal de joueurs : {n} joueurs → {format}.",
      playersNone: "{n} joueurs ne se répartissent pas en 2 à 8 équipes égales : laissez le format vide.",
    },
  },
  population: {
    label: "Population (facultatif)",
    placeholder: "ex. 185%",
    hint: "Réglage de population de la carte en jeu, tel que vous l'écrivez (« 185% », « 200 % », « default »…). {max} caractères maximum.",
    detail: "Population",
    errors: {
      length: "La population fait {max} caractères maximum (ex. 185%).",
      chars: "La population tient sur une seule ligne (ex. 185%).",
    },
  },
  recap: {
    title: "Récapitulatif final",
    intro: "Tout ce qui suit sera envoyé à la modération.",
    hint: "Utilisez les boutons d'étape ci-dessus pour revenir modifier une réponse.",
    name: "Nom de la carte",
    nameMod: "Nom du mod",
    author: "Auteur / équipe",
    players: "Joueurs maximum",
    teamFormat: "Format des équipes",
    category: "Type de carte",
    kind: "Type de mod",
    usage: "État d'utilisation",
    summary: "Présentation en une ligne",
    description: "Description",
    mods: "Mods requis",
    mapCode: "Code de partage",
    population: "Population",
    modCode: "Codes de mod",
    file: "Fichier de la carte (ZIP / PNG)",
    modFile: "Fichier du mod",
    cover: "Image de couverture",
    source: "Lien source",
    license: "Licence",
    empty: "(non renseigné)",
    chars: "{n} caractères",
    codes: "{n} code(s)",
  },
  modDraft: {
    found: "Un brouillon de mod inachevé a été trouvé sur cet appareil (enregistré le {date}). Les images et fichiers sont à sélectionner de nouveau.",
    resume: "Reprendre",
    restart: "Recommencer à zéro",
    note: "Votre brouillon est enregistré automatiquement sur cet appareil (sans les images ni les fichiers), jamais sur le serveur, et effacé après un envoi réussi.",
    saved: "Dernier enregistrement : {time}",
  },
};
