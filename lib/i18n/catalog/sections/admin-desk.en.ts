/** Section `admin.desk.*` du catalogue — refonte présentation /admin
 *  (09/12/2026). Anglais = référence. Branchée dans en.ts par
 *  `desk: adminDeskEn` (une ligne), à côté de `admin.ingest`. */
export const adminDeskEn = {
  eyebrow: "Moderation desk",
  title: "Review command post",
  intro: "Every publication goes through a real human check. Identity and permissions are verified server-side.",
  ingestLink: "Harvest supervision",
  backToDesk: "Moderation desk",
  denied: "This account does not have moderator access.",
  pendingLegend: "Pulsing marker = awaiting review",
  tabs: {
    creators: "Creators",
  },
  sections: {
    maps: { title: "Map submissions", hint: "Checklist, feedback and publication of player-submitted maps." },
    captures: { title: "In-game captures", hint: "Screenshots attached to map pages, pending first." },
    curation: { title: "Curation", hint: "Featured map, creators banner and collection archive." },
    mods: { title: "Mod submissions", hint: "Community entries to review; curated entries stay editable." },
    replays: { title: "Replay submissions", hint: "Codes submitted from the replay analyzer." },
    creators: { title: "Creator applications", hint: "Identity, social links and claimed works, checked by hand." },
  },
  thumb: {
    noCover: "No cover",
    noPhoto: "No photo",
    open: "Open full-size image",
  },
  empty: {
    captures: "Queue clear — no capture to review.",
    creators: "Queue clear — no pending creator application.",
    replays: "Queue clear — no replay submission yet.",
  },
  pending: "{n} pending",
};
