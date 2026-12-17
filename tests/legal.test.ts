import { describe, expect, it } from "vitest";
import type { Locale } from "@/lib/i18n";
import { legalDocs, type LegalDoc, LegalDocKey } from "@/lib/legal";

const docKeys: LegalDocKey[] = ["legal", "privacy", "terms"];
const locales: Locale[] = ["zh", "en", "fr", "ru"];

const stringsOf = (doc: LegalDoc): string[] => [
  doc.title,
  doc.intro ?? "",
  ...doc.sections.flatMap((s) => [s.heading, ...s.paragraphs]),
];

describe("structure des documents légaux", () => {
  it("définit les 3 documents × 4 locales", () => {
    for (const key of docKeys)
      for (const locale of locales) expect(legalDocs[key][locale], `${key}/${locale}`).toBeTruthy();
  });

  it("compte le même nombre de sections par locale pour chaque document", () => {
    expect(legalDocs.legal.zh.sections).toHaveLength(7);
    expect(legalDocs.privacy.zh.sections).toHaveLength(8);
    expect(legalDocs.terms.zh.sections).toHaveLength(8);
    for (const key of docKeys) {
      const counts = locales.map((l) => legalDocs[key][l].sections.length);
      expect(new Set(counts).size, `${key} : ${counts.join(", ")}`).toBe(1);
    }
  });

  it("n'a ni titre, ni intro, ni intertitre, ni paragraphe vide", () => {
    for (const key of docKeys)
      for (const locale of locales) {
        const doc = legalDocs[key][locale];
        expect(doc.title.trim(), `${key}/${locale} title`).not.toBe("");
        expect(doc.intro?.trim(), `${key}/${locale} intro`).not.toBe("");
        for (const section of doc.sections) {
          expect(section.heading.trim(), `${key}/${locale} heading`).not.toBe("");
          expect(section.paragraphs.length, `${key}/${locale} paragraphs`).toBeGreaterThan(0);
          for (const p of section.paragraphs) expect(p.trim()).not.toBe("");
        }
      }
  });

  it("porte une date de mise à jour ISO, identique dans les 4 locales", () => {
    for (const key of docKeys) {
      const dates = locales.map((l) => legalDocs[key][l].updated);
      for (const date of dates) expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Set(dates).size, `${key} : ${dates.join(", ")}`).toBe(1);
    }
  });

  it("ne contient aucun placeholder ${} cassé dans les 4 langues", () => {
    for (const key of docKeys)
      for (const locale of locales)
        for (const text of stringsOf(legalDocs[key][locale]))
          expect(text.includes("${"), `${key}/${locale} : « ${text.slice(0, 40)} »`).toBe(false);
  });
});

describe("invariants éditoriaux", () => {
  // Demande RGPD du 16/12/2026 : aucune donnée nominative de l'éditeur
  // (nom, prénom, e-mail, pseudo GitHub, dépôt de code) dans aucun document.
  it("ne contient aucune donnée nominative de l'éditeur", () => {
    for (const key of docKeys)
      for (const locale of locales) {
        const text = stringsOf(legalDocs[key][locale]).join("\n");
        expect(text, `${key}/${locale}`).not.toMatch(/Adrien|Remond|protonmail|AdrienRmd|AustinLiu|ws-lab|@[a-z0-9.-]+\.[a-z]{2,}/i);
      }
  });

  it("mentionne l'éditeur et le domaine dans chaque locale des mentions légales", () => {
    for (const locale of locales) {
      const text = stringsOf(legalDocs.legal[locale]).join("\n");
      // Demande RGPD 16/12/2026 : éditeur anonyme (LCEN), contact = formulaire.
      expect(text).toContain("WS ATLAS");
      expect(text).toContain("LCEN");
      expect(text).toContain("stats.warselection.fr/feedback");
      expect(text).toContain("stats.warselection.fr");
      expect(text).toContain("OVHcloud");
    }
  });

  it("décrit les cookies essentiels dans chaque locale de la politique de confidentialité", () => {
    for (const locale of locales) {
      const text = stringsOf(legalDocs.privacy[locale]).join("\n");
      expect(text).toContain("atlas_session");
      expect(text).toContain("atlas_locale");
      expect(text).toContain("atlas_oauth");
    }
  });

  // Discord uniquement (09/12/2026) : plus de mot de passe ni de PBKDF2 ;
  // données de compte = celles fournies par Discord via le gotrue de la ligue.
  it("décrit l'authentification Discord, sans mot de passe stocké", () => {
    for (const locale of locales) {
      const text = stringsOf(legalDocs.privacy[locale]).join("\n");
      expect(text).toContain("Discord");
      expect(text).toContain("warselection.fr");
      expect(text).not.toContain("PBKDF2");
      expect(legalDocs.privacy[locale].updated).toBe("2026-12-16");
    }
  });

  // Refonte confidentialité (09/12/2026) : données réellement stockées,
  // responsable de traitement, suppression self-service, réclamation CNIL.
  it("détaille les données stockées, le responsable du traitement et la CNIL", () => {
    const facts: Record<Locale, string[]> = {
      zh: ["Discord 账号 ID", "15 分钟", "大约一小时后自动删除", "数据处理负责人", "CNIL", "联赛认证服务"],
      en: [
        "Discord account ID",
        "15-minute",
        "automatically deleted after about one hour",
        "data controller",
        "CNIL",
        "authentication service",
      ],
      fr: [
        "identifiant",
        "15 minutes",
        "supprimés automatiquement après environ une heure",
        "responsable du traitement",
        "CNIL",
        "service d'authentification",
      ],
      ru: [
        "ID аккаунта Discord",
        "15 минут",
        "автоматически удаляются примерно через час",
        "ответственный за обработку данных",
        "CNIL",
        "служба аутентификации",
      ],
    };
    for (const locale of locales) {
      const text = stringsOf(legalDocs.privacy[locale]).join("\n");
      for (const fact of facts[locale]) expect(text, `${locale} : ${fact}`).toContain(fact);
      expect(text).toContain("stats.warselection.fr/feedback");
    }
  });

  // Fix B2 (09/12/2026) : 15 min = fenêtre de COMPTAGE, pas durée de
  // conservation (purge paresseuse des lignes > 1 h, lib/auth-server.ts).
  it("ne présente plus la fenêtre de 15 minutes comme une durée de conservation de l'IP", () => {
    const stale: Record<Locale, string> = {
      zh: "临时保存（15 分钟窗口）",
      en: "kept temporarily as sign-in attempt counters (15-minute window)",
      fr: "conservée temporairement sous forme de compteurs de tentatives de connexion (fenêtre de 15 minutes)",
      ru: "временно хранится в виде счётчиков попыток входа (окно 15 минут)",
    };
    for (const locale of locales) {
      const text = stringsOf(legalDocs.privacy[locale]).join("\n");
      expect(text).not.toContain(stale[locale]);
    }
  });

  it("décrit les droits des créateurs (correction/retrait) dans chaque locale des mentions légales", () => {
    const headings: Record<Locale, string> = {
      zh: "创作者权利",
      en: "Creators' rights",
      fr: "Droits des créateurs",
      ru: "Права авторов",
    };
    for (const locale of locales) {
      const doc = legalDocs.legal[locale];
      const section = doc.sections.find((s) => s.heading === headings[locale]);
      expect(section, `${locale} : section « ${headings[locale]} »`).toBeTruthy();
      const text = section?.paragraphs.join("\n") ?? "";
      expect(text).toContain("stats.warselection.fr/feedback");
      expect(/7\s*(天|days|jours|дней)/.test(text)).toBe(true); // délai de traitement annoncé
      expect(/营利|monetize|monétise|монетиз/.test(text)).toBe(true); // aucune monétisation
    }
  });

  it("rattache les CGU au droit français dans chaque locale", () => {
    const governingLaw: Record<Locale, string> = {
      zh: "法国法律",
      en: "French law",
      fr: "droit français",
      ru: "французского права",
    };
    for (const locale of locales) {
      const text = stringsOf(legalDocs.terms[locale]).join("\n");
      expect(text).toContain(governingLaw[locale]);
      expect(text).toContain("Mod");
    }
  });
});
