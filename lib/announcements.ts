/* Annonces du site (migration 0029, 11/12/2026) — logique PURE partagée
 * serveur/client : forme publique, validation d'entrée, sélection des
 * annonces affichées sur l'accueil. Aucun accès D1 ici (voir
 * lib/announcements-server.ts). Le texte est du TEXTE BRUT : rendu tel quel
 * par React (jamais dangerouslySetInnerHTML). */
import { z } from "zod";

export const ANNOUNCEMENT_LEVELS = ["info", "important"] as const;
export type AnnouncementLevel = (typeof ANNOUNCEMENT_LEVELS)[number];

export const ANNOUNCEMENT_TITLE_MAX = 120;
export const ANNOUNCEMENT_BODY_MAX = 4000;
/** Nombre maximal d'annonces publiées affichées sur l'accueil. */
export const HOME_ANNOUNCEMENTS_MAX = 3;
/** Format de l'ID public (12 hex minuscules). */
export const ANNOUNCEMENT_ID_PATTERN = /^[0-9a-f]{12}$/;

export interface AnnouncementView {
  id: string;
  title: string;
  body: string;
  level: AnnouncementLevel;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Ligne D1 brute. */
export interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  level: string;
  published: number;
  created_at: string;
  updated_at: string;
  author_id: string;
}

export function toAnnouncementView(r: AnnouncementRow): AnnouncementView {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    level: r.level === "important" ? "important" : "info",
    published: r.published === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/** Création : titre + texte obligatoires, niveau info par défaut,
 *  brouillon par défaut. */
export const announcementCreateSchema = z.object({
  title: z.string().trim().min(1).max(ANNOUNCEMENT_TITLE_MAX),
  body: z.string().trim().min(1).max(ANNOUNCEMENT_BODY_MAX),
  level: z.enum(ANNOUNCEMENT_LEVELS).default("info"),
  published: z.boolean().default(false),
});
export type AnnouncementCreate = z.infer<typeof announcementCreateSchema>;

/** Édition partielle (au moins un champ). */
export const announcementUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(ANNOUNCEMENT_TITLE_MAX).optional(),
    body: z.string().trim().min(1).max(ANNOUNCEMENT_BODY_MAX).optional(),
    level: z.enum(ANNOUNCEMENT_LEVELS).optional(),
    published: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined));
export type AnnouncementUpdate = z.infer<typeof announcementUpdateSchema>;

/** Sélection accueil : publiées uniquement, « important » d'abord puis les
 *  plus récentes, bornée à HOME_ANNOUNCEMENTS_MAX. Liste vide → l'accueil
 *  replie sur le bloc REPLAY. */
export function selectHomeAnnouncements(
  items: readonly AnnouncementView[],
  max = HOME_ANNOUNCEMENTS_MAX,
): AnnouncementView[] {
  return items
    .filter((a) => a.published)
    .slice()
    .sort(
      (a, b) =>
        Number(b.level === "important") - Number(a.level === "important") ||
        b.createdAt.localeCompare(a.createdAt) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, Math.max(0, max));
}
