import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { AtlasHeader, AtlasFooter } from "@/components/atlas-shell";
import { ModDetail } from "@/components/mod-detail";
import { rawMod, publicMod } from "@/lib/mod-server";
import { sourceReferences } from "@/lib/mod-seeds";
import { identity } from "@/lib/atlas-server";
import { canViewCreation } from "@/lib/visibility";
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
  return (
    <>
      <AtlasHeader />
      <main className="shell pg-page">
        <ModDetail
          entry={publicMod(m, !!user && (admin || m.owner_id === user.userId))}
          reference={sourceReferences[slug]}
        />
      </main>
      <AtlasFooter />
    </>
  );
}
