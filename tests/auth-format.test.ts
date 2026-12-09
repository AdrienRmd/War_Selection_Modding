import { describe, expect, it } from "vitest";
import { hashPassword, PBKDF2_ITERATIONS } from "@/lib/auth-server";

// Discord seul (09/12/2026) : plus aucun mot de passe n'est vérifié ;
// hashPassword() ne sert qu'au hash aléatoire (invérifiable) stocké pour les
// comptes OAuth. verifyPassword / DUMMY_HASH / isCommonPassword ont été retirés.

// Node 20+ exposes crypto.subtle / crypto.getRandomValues as globals, so the
// WebCrypto-based helpers run unmocked in the vitest node environment.

describe("hashPassword (hash aléatoire des comptes OAuth)", () => {
  it("utilise la constante PBKDF2_ITERATIONS (210k)", () => {
    expect(PBKDF2_ITERATIONS).toBe(210000);
  });

  it("produit le format pbkdf2$210000$<salt b64url>$<hash b64url>", async () => {
    const stored = await hashPassword("whatever-123456");
    const parts = stored.split("$");
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe("pbkdf2");
    expect(parts[1]).toBe("210000");
    expect(parts[2]).toMatch(/^[A-Za-z0-9_-]{22}$/); // 16 bytes base64url
    expect(parts[3]).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes base64url
  });

  it("génère des sels uniques (deux hachages diffèrent)", async () => {
    const a = await hashPassword("same-password-123");
    const b = await hashPassword("same-password-123");
    expect(a).not.toBe(b);
    expect(a.split("$")[2]).not.toBe(b.split("$")[2]);
  });
});
