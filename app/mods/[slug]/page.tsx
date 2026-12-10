import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { ModDetail } from "@/components/mod-detail";
import { rawMod, publicMod } from "@/lib/mod-server";
import { sourceReferences } from "@/lib/mod-seeds";
import { identity } from "@/lib/atlas-server";
import { canViewCreation, isPublicCreation } from "@/lib/visibility";
import { voteSummary } from "@/lib/votes";
import "../../pages-ds.css";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return pageMetadata("modsSlug", `/mods/${encodeURIComponent(slug)}`);
}
export default async function ModPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await rawMod(slug),
    { user, admin } = await identity();
  // 0024 — privé/non approuvé : 404 pour l'anonyme et les tiers.
  if (!m || !canViewCreation(m, { userId: user?.userId, admin })) notFound();
  const isPrivate = !isPublicCreation(m);
  // 0022 — compteur + état du lecteur (2 requêtes, tolérant aux pannes).
  const viewerId = user?.userId ?? null;
  const votes = isPrivate
    ? { counts: new Map<string, number>(), voted: new Set<string>() }
    : await voteSummary("mod", viewerId, [m.id]);
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        <ModDetail
          entry={publicMod(m, !!user && (admin || m.owner_id === user.userId))}
          reference={sourceReferences[slug]}
          votes={votes.counts.get(m.id) ?? 0}
          voted={votes.voted.has(m.id)}
          signedIn={!!user}
          own={!!user && m.owner_id === user.userId}
        />
      </main>
      <AtlasFooter />
    </>
  );
}
