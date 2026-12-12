import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Revue R1 (12/12/2026) : le header émet l'empreinte du lecteur (jamais
// l'id brut) qui lie le filet de vote localStorage au compte.

const { identityStub } = vi.hoisted(() => ({ identityStub: vi.fn() }));
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/lib/atlas-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/atlas-server")>()),
  identity: identityStub,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

import { LocaleProvider } from "@/components/i18n";
import { AtlasHeader } from "@/components/atlas-shell";
import { viewerTag } from "@/lib/vote-sync";

const renderHeader = async () =>
  render(h(LocaleProvider, { initial: "fr", children: (await AtlasHeader()) as ReactElement }));

describe("AtlasHeader — empreinte du lecteur pour le filet de vote", () => {
  it("connecté : data-atlas-viewer = viewerTag(userId), id brut absent", async () => {
    identityStub.mockResolvedValue({
      user: { userId: "user-secret-42", displayName: "A", avatarKey: null },
      admin: false,
    });
    const html = await renderHeader();
    expect(html).toContain(`data-atlas-viewer="${viewerTag("user-secret-42")}"`);
    expect(html).not.toContain("user-secret-42");
  });

  it("anonyme : aucune empreinte", async () => {
    identityStub.mockResolvedValue({ user: null, admin: false });
    expect(await renderHeader()).not.toContain("data-atlas-viewer");
  });
});
