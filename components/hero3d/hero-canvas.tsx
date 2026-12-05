"use client";
/** Canvas du hero « atlas » (refonte M4).
 *  Cycle de vie, dans cet ordre :
 *   1. SSR + premier rendu : image statique (poster) uniquement — LCP sans JS
 *      lourd, aucun three.js dans le bundle initial.
 *   2. Reduced-motion (useMotionOK() = false) : on s'arrête là (image fixe).
 *   3. Sinon, quand le hero entre dans le champ (IntersectionObserver) :
 *      import() dynamique de ./scene (chunk différé three.js), puis fondu du
 *      canvas par-dessus le poster à la première image.
 *   4. Pause hors champ (IntersectionObserver) et onglet caché
 *      (visibilitychange) ; reprise au retour.
 *   5. Données vivantes : arcs des derniers replays (props SSR), rafraîchis
 *      toutes les 90 s par GET /api/replay/recent (lecture seule, cache 60 s)
 *      tant que le hero est visible.
 *  Échec WebGL / import → le poster reste (aucune erreur visible). */
import { useEffect, useRef, useState } from "react";
import { useMotionOK } from "@/components/motion";
import { arcFor, type ArcSpec } from "./layout";
import type { AtlasScene } from "./scene";

export interface HeroArcInput {
  code: string;
  region: string | null;
  teamSize: number;
}

const POLL_MS = 90_000;

function toArcs(items: HeroArcInput[]): ArcSpec[] {
  return items.slice(0, 12).map((m) => arcFor(m.code, m.region, m.teamSize));
}

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function HeroCanvas({ matches, label }: { matches: HeroArcInput[]; label: string }) {
  const motionOK = useMotionOK();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  const matchesRef = useRef(matches);
  useEffect(() => {
    matchesRef.current = matches;
  }, [matches]);

  useEffect(() => {
    if (!motionOK) return;
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas || typeof IntersectionObserver === "undefined" || !webglAvailable()) return;

    let atlas: AtlasScene | null = null;
    let cancelled = false;
    let loading = false;
    let visible = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const regions = new Map(matchesRef.current.map((m) => [m.code, m.region]));

    const sync = () => {
      if (!atlas) return;
      if (visible && !document.hidden) atlas.play();
      else atlas.pause();
    };

    const poll = async () => {
      if (!atlas || !visible || document.hidden) return;
      try {
        const res = await fetch("/api/replay/recent?limit=12", { headers: { Accept: "application/json" } });
        if (!res.ok) return;
        const body = (await res.json()) as { items?: Array<{ code?: unknown; teamSize?: unknown }> };
        const items = (body.items ?? [])
          .filter((i): i is { code: string; teamSize: number } => typeof i.code === "string" && typeof i.teamSize === "number")
          .map((i) => ({ code: i.code, teamSize: i.teamSize, region: regions.get(i.code) ?? null }));
        if (items.length && atlas && !cancelled) atlas.setArcs(toArcs(items));
      } catch {
        /* réseau : on garde les arcs courants */
      }
    };

    const load = async () => {
      loading = true;
      try {
        const { createAtlasScene } = await import("./scene");
        if (cancelled) return;
        atlas = createAtlasScene(canvas, { maxDpr: 1.5, onFirstFrame: () => !cancelled && setLive(true) });
        atlas.setArcs(toArcs(matchesRef.current));
        sync();
        pollTimer = setInterval(poll, POLL_MS);
      } catch {
        atlas = null; // WebGL refusé : le poster reste
      }
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = !!entry?.isIntersecting;
        if (visible && !atlas && !loading) void load();
        sync();
      },
      { threshold: 0.01 },
    );
    io.observe(wrap);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelled = true;
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      if (pollTimer) clearInterval(pollTimer);
      atlas?.dispose();
      atlas = null;
      setLive(false);
    };
  }, [motionOK]);

  return (
    <div ref={wrapRef} className="h3d" data-live={live ? "" : undefined} role="img" aria-label={label}>
      <picture>
        <source media="(max-width: 700px)" srcSet="/hero3d/atlas-poster-mobile.webp" type="image/webp" />
        <img
          className="h3d-poster"
          src="/hero3d/atlas-poster.webp"
          alt=""
          width={1600}
          height={900}
          fetchPriority="high"
          decoding="async"
        />
      </picture>
      {motionOK && <canvas ref={canvasRef} className="h3d-canvas" aria-hidden="true" />}
    </div>
  );
}
