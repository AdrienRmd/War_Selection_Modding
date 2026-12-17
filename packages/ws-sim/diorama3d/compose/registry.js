/* compose/registry.js — SOCLE diorama-v4 (S0) : registre DIO, kit K,
   résolution typeOf(id), validation, jetons de couleur.
   Fragment de script (ni import ni export) injecté dans SCENE avant MODELS
   et évalué aussi dans Node (vm) par build.mjs pour la validation : tout ce
   qui touche THREE / MODELS est résolu PARESSEUSEMENT (au premier appel). */
const DIO = (() => {
  /* §3.5 — jetons de couleur (seul endroit où vivent les valeurs). */
  const TOKENS = {
    dark: "#30343b", steel: "#9aa0a8", wood: "#6b5335", bone: "#d6cfbf", hide: "#5c4430", stone: "#6e6a62",
    ink: "#8b96a5", smoke: "#8b96a5", fire: "#fbbf24", fire2: "#f59e0b", spark: "#ffe9a6", choc: "#ffc46b",
    tracer: "#fff2c8", arrow: "#e8dfc8", bolt: "#b9bec6", crater: "#0b0f15",
  };
  const CLASSES = ["volley", "flat", "pellet", "musket", "rifle", "burst", "stream", "lob", "ball", "shell", "mortar", "rocket", "grenade", "canister", "gas", "blast", "melee", "pikes", "charge", "trample", "ram"];
  const PRIMS_P1 = ["dust", "sparks", "splinters", "smoke", "flash", "boom", "crater", "shake", "ring", "slash", "fire", "stream"];
  const PRIMS_P2 = ["gas", "recoil", "lunge"];
  const SHAPES = ["shaft", "sphere", "rock", "shell", "pellet", "tracer", "none"];
  const PREFIX = { infanterie: "inf.", montures: "mon.", artillerie: "art." };
  /* Défauts d'un projectile (mêmes champs que PROJ v3). */
  const PROJ_DEF = { shape: "shaft", len: 0.9, thick: 0.022, color: "arrow", arc: 6, slow: 1, y0: 1.6, stay: false, spin: 0, wobble: 0, bounce: 0, trail: null, perShot: 1, gap: 0, spread: 0, launchWindow: 0.22 };

  const TYPES = {}, BYID = {}, FX = {}, FXVAR = {}, errors = [], modules = [];
  const strip = (id) => String(id).replace(/#\d+$/, "").replace(/^WarSelection\//, "");

  const DIO = {
    TOKENS, CLASSES, PRIMS_P1, PRIMS_P2, SHAPES, PREFIX, TYPES, BYID, FX, FXVAR, errors, modules,
    /* Enregistrement d'une famille de modèles. `exemple: true` = module de
       démonstration (priorité basse : remplacé sans erreur par le module
       propriétaire de la famille dès qu'il déclare le même type). */
    units(mod) {
      const fam = mod && mod.family, pre = PREFIX[fam], low = !!mod.exemple;
      modules.push({ kind: "units", family: fam, exemple: low, n: Object.keys((mod && mod.types) || {}).length });
      if (!pre) { errors.push("famille inconnue : " + fam); return; }
      for (const [t, d] of Object.entries(mod.types || {})) {
        if (!t.startsWith(pre)) { errors.push(t + " : préfixe ≠ " + pre); continue; }
        const prev = TYPES[t];
        if (prev && !(prev.exemple && !low)) { if (!low) errors.push("type déclaré 2 fois : " + t); continue; }
        if (prev) for (const raw of prev.ids) delete BYID[strip(raw.split(":")[0])];
        if (typeof d.model !== "function") errors.push(t + " : model n'est pas une fonction");
        if (!Array.isArray(d.ids) || !d.ids.length) errors.push(t + " : aucun id");
        if (d.fall && ("sx" in d.fall || "sz" in d.fall || "aspect" in d.fall)) errors.push(t + " : fall.sx/sz/aspect interdits (emprise figée)");
        TYPES[t] = { ...d, type: t, family: fam, exemple: low };
        for (const raw of d.ids || []) {
          const [id, v] = String(raw).split(":");
          if (v !== undefined && !/^[a-z0-9_]+$/.test(v)) errors.push(t + " : variante invalide " + raw);
          if (BYID[id]) errors.push("id déclaré 2 fois : " + id + " (" + BYID[id].type + ", " + t + ")");
          BYID[id] = { type: t, variant: v || null };
        }
      }
    },
    /* Enregistrement des effets d'une famille. */
    fx(mod) {
      const low = !!(mod && mod.exemple);
      modules.push({ kind: "fx", family: mod && mod.family, exemple: low, n: Object.keys((mod && mod.fx) || {}).length });
      for (const [t, d] of Object.entries((mod && mod.fx) || {})) {
        if (FX[t] && !(FX[t].exemple && !low)) { if (!low) errors.push("fx déclaré 2 fois : " + t); continue; }
        FX[t] = { ...d, exemple: low };
      }
      for (const [k, d] of Object.entries((mod && mod.variants) || {})) if (!FXVAR[k] || !low) FXVAR[k] = d;
    },
    /* id du roster (avec ou sans « WarSelection/ », « #n ») → {type, variant} | null */
    typeOf(id) { return BYID[strip(id)] || null; },
    /* Effet résolu (type + surcharge partielle de variante). */
    fxOf(type, v) {
      const base = FX[type];
      if (!base) return null;
      const o = v ? FXVAR[type + ":" + v] : null;
      if (!o) return base;
      return { ...base, ...o, proj: base.proj || o.proj ? { ...(base.proj || {}), ...(o.proj || {}) } : undefined, muzzle: "muzzle" in o ? o.muzzle : base.muzzle };
    },
    melee(type, v) { const f = DIO.fxOf(type, v); return (f && f.melee) || null; },
    hex(tok) { return TOKENS[tok] || null; },
  };
  return DIO;
})();
/* ── Partie navigateur seulement (THREE, géométrie, MODELS) : ignorée par
   la validation Node, qui ne définit pas THREE. ── */
if (typeof THREE !== "undefined") {
  const K = {
    THREE, part, box, cyl, cone, ball, arc, man, horse, wheels,
    barrel: (...a) => barrel(...a), wheel: (...a) => wheel(...a),
    legacy: (kind) => (o) => MODELS[kind](o),
    SLOTS,
  };
  DIO.K = K;
  const GEO_CACHE = {};
  /* Géométrie d'un type (clé type|variante), fusionnée par SLOT. */
  DIO.model = (type, v) => {
    const key = type + "|" + (v || "");
    if (!GEO_CACHE[key]) {
      const o = newParts();
      DIO.TYPES[type].model(o, K, v || null);
      GEO_CACHE[key] = Object.fromEntries(SLOTS.filter((s) => o[s].length).map((s) => [s, merge(o[s])]));
    }
    return GEO_CACHE[key];
  };
  DIO.tris = (type, v) => Object.values(DIO.model(type, v)).reduce((s, g) => s + g.index.count / 3, 0);
  const PJ_CACHE = {};
  /* Projectile d'un type au format PROJ v3 (couleur → entier). */
  DIO.proj = (type, v) => {
    const key = type + "|" + (v || "");
    if (!(key in PJ_CACHE)) {
      const f = DIO.fxOf(type, v);
      PJ_CACHE[key] = f && f.proj ? (() => {
        const p = { ...PROJ_DEFAULTS(), ...f.proj };
        p.color = new THREE.Color(DIO.TOKENS[p.color] || DIO.TOKENS.arrow).getHex();
        p.dioType = type; p.dioVariant = v || null;
        return p;
      })() : null;
    }
    return PJ_CACHE[key];
  };
  function PROJ_DEFAULTS() { return { shape: "shaft", len: 0.9, thick: 0.022, arc: 6, slow: 1, y0: 1.6, stay: false, spin: 0, wobble: 0, bounce: 0, trail: null, perShot: 1, gap: 0, spread: 0, launchWindow: 0.22 }; }
}
