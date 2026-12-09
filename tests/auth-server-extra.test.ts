import { describe, expect, it } from "vitest";
import {
  clearedSessionCookie,
  clientIp,
  readSessionToken,
  SESSION_TTL_SECONDS,
  sessionCookie,
} from "@/lib/auth-server";

describe("IP client (clés de throttling)", () => {
  it("clientIp garde le DERNIER maillon de X-Forwarded-For, sans espaces", () => {
    const req = new Request("http://x.test/", {
      headers: { "x-forwarded-for": " 203.0.113.7 , 70.41.3.18" },
    });
    // Le proxy de confiance réécrit le XFF ; le dernier maillon est le seul
    // ajouté par notre infrastructure, le premier peut être forgé.
    expect(clientIp(req)).toBe("70.41.3.18");
  });

  it("clientIp ignore une chaîne XFF multi-hops forgée par le client", () => {
    // Scénario d'attaque : le client s'attribue une IP arbitraire en tête de
    // chaîne ; seule la dernière (écrite par notre proxy) fait foi.
    const forged = new Request("http://x.test/", {
      headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1, 127.0.0.1, 198.51.100.23" },
    });
    expect(clientIp(forged)).toBe("198.51.100.23");
    const spoofedTrusted = new Request("http://x.test/", {
      headers: { "x-forwarded-for": "203.0.113.7, 70.41.3.18" },
    });
    expect(clientIp(spoofedTrusted)).toBe("70.41.3.18");
    expect(clientIp(new Request("http://x.test/"))).toBe("unknown");
  });

  it("clientIp plafonne le dernier maillon à 64 caractères", () => {
    const long = "2".repeat(100);
    const req = new Request("http://x.test/", { headers: { "x-forwarded-for": long } });
    expect(clientIp(req)).toHaveLength(64);
    expect(clientIp(req)).toBe(long.slice(0, 64));
    // Le plafond s'applique au dernier maillon, pas à la chaîne entière.
    const forged = new Request("http://x.test/", {
      headers: { "x-forwarded-for": `1.2.3.4, ${long}` },
    });
    expect(clientIp(forged)).toBe("2".repeat(64));
  });

  it("clientIp retombe sur « unknown » sans en-tête exploitable", () => {
    expect(clientIp(new Request("http://x.test/"))).toBe("unknown");
    const blank = new Request("http://x.test/", { headers: { "x-forwarded-for": "   " } });
    expect(clientIp(blank)).toBe("unknown");
  });
});

describe("cookies de session", () => {
  it("SESSION_TTL_SECONDS vaut 30 jours", () => {
    expect(SESSION_TTL_SECONDS).toBe(2592000);
  });

  it("sessionCookie produit l'attribut exact, Secure seulement en HTTPS", () => {
    expect(sessionCookie("tok", false)).toBe(
      "atlas_session=tok; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax",
    );
    expect(sessionCookie("tok", true)).toBe(
      "atlas_session=tok; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax; Secure",
    );
  });

  it("clearedSessionCookie expire le cookie immédiatement", () => {
    expect(clearedSessionCookie(false)).toBe(
      "atlas_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
    );
    expect(clearedSessionCookie(true)).toBe(
      "atlas_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure",
    );
  });

  it("readSessionToken isole la valeur du cookie de session", () => {
    const req = new Request("http://x.test/", {
      headers: { cookie: "a=1; atlas_session=tok123 ; b=2" },
    });
    expect(readSessionToken(req)).toBe("tok123");
    expect(readSessionToken(new Request("http://x.test/"))).toBeNull();
    const noCookie = new Request("http://x.test/", { headers: { cookie: "other=x" } });
    expect(readSessionToken(noCookie)).toBeNull();
    const empty = new Request("http://x.test/", { headers: { cookie: "atlas_session=" } });
    expect(readSessionToken(empty)).toBeNull();
  });
});
