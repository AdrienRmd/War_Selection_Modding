/* ═══ COMPOSER LA BATAILLE — ASSISTANT 4 ÉTAPES (compose-v2, 16/12/2026) ═══
   Remplace le modal monobloc (camps A/B + catalogue + placement latéral).
   Référence visuelle : maquettes validées design-v3 (design/maquettes/etape-*.html),
   vocabulaire : design/LEXIQUE.md. Gabarit injecté par build.mjs dans le
   module de la scène (accès à ENGINE, UNIT, PLACEMENT, CURRENT_HASH…) ;
   tout le reste vit dans le bloc ci-dessous (aucune fuite de nom).

   CONTRAT inter-lanes (sim-form-v2) : stack étendu { id, count, formation?, x? }
   — x = centre de la troupe en MÈTRES sur l'axe A→B, dans [0, g] (g = ouverture
   calculée par le moteur, log.openingGap / 1000) ; camp A : x ≤ g/2 − 5,
   camp B : x ≥ g/2 + 5 ; null = placement automatique. Le lien encode
   fA/xA/fB/xB (lab/battle-lab.ts, rétrocompatible). La position LATÉRALE
   (haut ↔ bas du terrain) n'est pas dans le contrat : elle ne règle que
   l'ordre des troupes (couloirs du rendu 3D), comme avant. */
const compose = document.querySelector("[data-compose]");
let openCompose, closeCompose, copyLink;
const shareUrl = (hash) => location.origin + location.pathname + hash;
/* Le moteur embarqué lit-il déjà les positions initiales (lane sim-form-v2) ?
   Sonde 1 contre 1 : sinon, repli silencieux (placement auto) et note. */
const ENGINE_PLACES = (() => {
  try {
    const u = ENGINE.roster.find((x) => x.cls === "melee");
    const lg = ENGINE.simulateV4({ seed: 1, rulesVersion: ENGINE.RULES_VERSION_V4, budgetSupply: null,
      armyA: { units: [{ id: u.id, count: 1, x: 7 }] }, armyB: { units: [{ id: u.id, count: 1 }] } });
    return lg.start["A:" + u.id] === 7000;
  } catch { return false; }
})();
{
  const $c = (s) => compose.querySelector(s);
  const $$c = (s, r = compose) => [...r.querySelectorAll(s)];
  /* limits-v3 : LIM = seuils techniques DURS (64 troupes, 1 000 / troupe,
     10 000 / armée) ; WARN = seuils d'avertissement NON bloquants (jauge
     ambre + phrase) — lab/battle-lab.ts. */
  const LIM = ENGINE.LAB_LIMITS, WARN = ENGINE.LAB_WARN;
  const SIDES = ["A", "B"];
  const SIDE = { A: { nom: "Armée bleue", court: "bleue" }, B: { nom: "Armée rouge", court: "rouge" } };
  const lowArmy = (s) => "l'armée " + SIDE[s].court;
  const fmtN = (v) => String(Math.round(v * 10) / 10).replace(".", ",");
  const REDUCE = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ── Unités : famille (contrat), icône, nom ── */
  const familyOfId = (id) => (UNIT[id] ? ENGINE.familyOf(UNIT[id], roleOfUnit(id)) : "melee");
  /* Atypiques (famille `unformed`, correctif M1) : éléphants, chars de
     l'âge 4, bélier — sorte lue au MOTEUR (atypicalKindOf). */
  const kindOfId = (id) => (UNIT[id] ? ENGINE.atypicalKindOf(UNIT[id]) : null);
  const FAM_ICON = { pike: "wi-piques", archer: "wi-arc", gunpowder: "wi-mousquet", melee: "wi-melee", cavalry: "wi-cav", light_cav: "wi-cav", siege: "wi-machines" };
  const KIND_ICON = { elephant: "wi-elephant", tank: "wi-char", ram: "wi-machines" };
  const iconOf = (id) => KIND_ICON[kindOfId(id)] || FAM_ICON[familyOfId(id)] || "wi-melee";
  /* m30 : icônes OFFICIELLES du jeu (portraits 100 × 100 du dataset
     wsunitstats, servis en même origine par Apache sous /wus-data — même
     source que la page /units, lib/units.ts unitImageUrl). Chemin
     déterministe : unit/<id complet>.png (159/159 unités du roster couvertes
     au 17/12). Repli : glyphe SVG de la famille (symboles wi-*) si l'image
     ne charge pas (page ouverte hors du site, dataset absent) — le premier
     échec bascule tout le composeur sur les glyphes. */
  const ICON_BASE = "/wus-data/content/images/unit/";
  let iconsOff = location.protocol === "file:";
  const imgOf = (id) => ICON_BASE + String(id).replace(/#\d+$/, "").split("/").map(encodeURIComponent).join("/") + ".png";
  const glyph = (id, side, a11y) => `<svg class="w-ui ${side || ""}" ${a11y}><use href="#${iconOf(id)}"/></svg>`;
  const ico = (id, side, label) => {
    const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
    if (iconsOff) return glyph(id, side, a11y);
    return `<span class="w-ui w-uimg ${side || ""}" data-fb="${iconOf(id)}" ${a11y}><img src="${imgOf(id)}" alt="" decoding="async" draggable="false"></span>`;
  };
  compose.addEventListener("error", (e) => {
    const im = e.target;
    if (!im || im.tagName !== "IMG" || !im.parentElement || !im.parentElement.classList.contains("w-uimg")) return;
    iconsOff = true;
    const w = im.parentElement;
    w.classList.remove("w-uimg");
    w.innerHTML = `<svg aria-hidden="true"><use href="#${w.dataset.fb}"/></svg>`;
  }, true);
  const ROSTER = ENGINE.roster.slice().sort((a, b) => a.age - b.age || unitName(a.id, 1).localeCompare(unitName(b.id, 1), "fr"));
  const plural = (id) => unitName(id, 2);
  const single = (id) => unitName(id, 1);
  const cost1 = (id) => (UNIT[id] ? UNIT[id].supply : 0);
  const cost = (list) => list.reduce((s, t) => s + cost1(t.id) * t.count, 0);
  const men = (list) => list.reduce((s, t) => s + t.count, 0);
  const pts = (n) => n + " point" + (n > 1 ? "s" : "");
  /* Familles du catalogue (LEXIQUE) */
  /* Familles du catalogue : par famille de formation, sauf les atypiques
     rangés par sorte (éléphants à part ; chars et bélier avec les machines). */
  const CAT_FAM = [["melee", "Infanterie", ["melee"]], ["pike", "Piquiers et hallebardiers", ["pike"]], ["shoot", "Tireurs", ["archer", "gunpowder"]], ["cav", "Cavalerie", ["cavalry", "light_cav"]], ["elephant", "Éléphants", ["elephant"]], ["siege", "Machines", ["siege", "tank", "ram"]]];
  const catOfId = (id) => kindOfId(id) || familyOfId(id);
  const ROLE = {
    pike: "Mur de piques : arrête la cavalerie, lent à manœuvrer.",
    archer: "Tireurs à longue portée, fragiles au contact.",
    gunpowder: "Tireurs à poudre : salves puissantes, rechargement lent.",
    melee: "Fantassins de corps à corps, solides au contact.",
    cavalry: "Cavalerie de choc : charge dévastatrice, craint les piques.",
    light_cav: "Cavalerie rapide qui harcèle et tire en se repliant.",
    siege: "Machine de siège : frappe de très loin, sans défense au contact.",
  };
  const KIND_ROLE = {
    elephant: "Éléphant de guerre : une masse qui charge et piétine ; il ne se range pas en formation.",
    tank: "Char blindé : il avance et tire sous le feu ; il ne se range pas en formation.",
    ram: "Bélier : une machine de choc lente, sans défense ; il ne se range pas en formation.",
  };
  const roleOfId = (id) => KIND_ROLE[kindOfId(id)] || ROLE[familyOfId(id)];

  /* ── Formations (clés du CONTRAT). Puces + / − : reprises À LA LETTRE de
     ~/missions/20261216-bataille/formations-v7-valeurs.md (mission parallèle) ;
     phrase « ce que ça fait » et référence : maquette étape 3 (design-v3).
     form-visuelles : NOM et GÉOMÉTRIE (lay/r/f/sp) viennent de la table
     PARTAGÉE avec la scène 3D (FORM_GEO, build.mjs), fusionnés juste après. ── */
  const FORM = {
    pike: {
      phalanx: { ph: "Un mur de pointes qui arrête la cavalerie de face, mais qui s'effondre si on le prend de côté.", p: "Un mur de pointes que ni l'infanterie ni la cavalerie ne percent de face.", m: "Prise de côté ou de dos, elle se désagrège en un instant.", ref: "Phalange macédonienne, carré de piques" },
      hedgehog: { ph: "Des piques sur toutes les faces : aucun cavalier ne passe, mais on n'avance presque plus.", p: "Des piques sur toutes les faces : aucune charge, d'où qu'elle vienne, ne passe.", m: "Il ne bouge presque plus et les archers ennemis le criblent sans risque.", ref: "Schiltron écossais (Bannockburn, 1314)" },
      column: { ph: "Pour aller vite d'un point à un autre, en espérant ne croiser personne.", p: "Le moyen le plus rapide d'amener les piques là où il faut.", m: "Piques levées : une cavalerie qui la surprend la taille en pièces.", ref: "Déplacements des tercios" },
    },
    archer: {
      loose_line: { ph: "Tous les archers tirent et les flèches adverses tombent souvent dans le vide.", p: "Tous les archers tirent et l'ennemi a du mal à les toucher.", m: "Une charge qui les atteint les balaie.", ref: "Archers anglais à Azincourt (1415)" },
      deep_ranks: { ph: "Les rangs arrière tirent par-dessus ceux de devant : la volée est concentrée.", p: "Une pluie de flèches concentrée, et un bloc qui encaisse mieux un assaut.", m: "Les rangs arrière tirent à l'aveugle et la masse est une belle cible.", ref: "Volées massives, tir en cloche" },
    },
    gunpowder: {
      fire_line: { ph: "Le bon compromis : deux tiers des fusils tirent et le troisième rang tient bon.", p: "Le maximum de fusils qui tirent sur un front large.", m: "Une ligne mince : prise de flanc ou chargée par la cavalerie, elle casse.", ref: "Contremarche de Maurice de Nassau (~1594)" },
      square: { ph: "Le carré tient la charge de cavalerie, mais il avance lentement et tire peu dans chaque direction.", p: "La cavalerie peut charger dix fois : elle ne l'enfonce pas.", m: "Lent, il tire peu dans chaque direction et chaque boulet y fait mouche.", ref: "Carrés de Waterloo (1815)" },
      assault_column: { ph: "Rapide et impressionnante au contact, mais elle tire peu et le canon y fait des ravages.", p: "Elle avance vite et frappe fort au contact.", m: "Peu de fusils peuvent tirer et le canon y creuse des sillons.", ref: "Colonnes d'assaut napoléoniennes" },
    },
    melee: {
      shield_wall: { ph: "Boucliers serrés au premier rang : la troupe encaisse de face et se protège des flèches.", p: "Un rempart de boucliers qui encaisse les flèches et les assauts de face.", m: "Lent et peu offensif ; une fois percé, il s'effondre d'un coup.", ref: "Skjaldborg viking, Hastings (1066)" },
      testudo: { ph: "Boucliers sur toutes les faces et au-dessus : presque rien ne passe, mais on n'attaque plus.", p: "Une carapace où flèches et javelots ricochent.", m: "Elle ne frappe presque plus, avance au pas, et une charge de cavalerie la fait éclater.", ref: "Testudo romaine" },
      wedge: { ph: "Une pointe pour percer la ligne adverse en un point.", p: "Une pointe qui ouvre une brèche dans la meilleure des lignes.", m: "Si la pointe est bloquée, le coin devient une cohue aux flancs nus.", ref: "Cuneus romain et germanique" },
    },
    cavalry: {
      wedge: { ph: "Une pointe qui perce un front, mais qui se défend mal et poursuit trop loin.", p: "Toute la force de la charge sur un point : de quoi percer un front.", m: "Après l'impact, peu de cavaliers frappent et les flancs sont nus.", ref: "Coin des chevaliers teutoniques" },
      cavalry_line: { ph: "Une charge large et cohérente, idéale pour frapper un flanc ou une troupe ébranlée.", p: "Beaucoup de cavaliers frappent en même temps sur un large front.", m: "Le choc s'étale : il ne perce pas une troupe solide.", ref: "Hussards ailés à Klouchino (1610) et Vienne (1683)" },
      column: { ph: "Pour se déplacer ou poursuivre vite ; la charge en colonne est faible.", p: "Le moyen le plus rapide de déplacer ses cavaliers ou de poursuivre.", m: "En colonne, la charge n'a presque pas de poids et le canon fait mouche.", ref: "Marche et poursuite" },
    },
    light_cav: {
      skirmish: { ph: "Insaisissable : elle tire et se replie, mais ne brise pas une troupe en ordre.", p: "Insaisissable : il tire sans cesse et recule dès qu'on l'approche.", m: "Ses traits blessent peu et il ne tient pas une seconde au corps à corps.", ref: "Tir parthe, cercle cantabre" },
    },
    siege: {
      battery_grouped: { ph: "Un feu concentré et terrible, mais une cible facile pour le canon adverse.", p: "Toutes les pièces frappent le même point : de quoi ouvrir une brèche dans une ligne.", m: "Un bloc de canons qui attire la contre-batterie et ne résiste pas à une charge de flanc.", ref: "Grandes batteries napoléoniennes" },
      battery_spread: { ph: "Plus difficile à toucher et couvre plus large, mais plus difficile à protéger.", p: "Plus dure à toucher, elle couvre un large secteur du champ.", m: "Les tirs s'éparpillent et chaque pièce isolée est une proie facile.", ref: "Batteries espacées" },
    },
    /* Atypiques : formation unique, neutre au moteur → aucune puce + / −. */
    unformed: {
      none: { ph: "Cette troupe ne se range pas en formation : elle combat telle quelle, sans bonus ni malus." },
    },
  };
  for (const [fam, T] of Object.entries(FORM)) for (const [k, v] of Object.entries(T)) Object.assign(v, FORM_GEO[fam][k]);
  const formKeyOf = (t) => t.formation || ENGINE.defaultFormation(familyOfId(t.id));
  /* Fiche de formation = textes du composeur + géométrie partagée (le r
     « Sans formation » suit la sorte atypique : formGeoOf). */
  const formOf = (t) => {
    const fam = familyOfId(t.id), F = FORM[fam][formKeyOf(t)] || Object.values(FORM[fam])[0];
    return { ...F, ...formGeoOf(t.id, formKeyOf(t)) };
  };
  /* Rectangle à l'échelle (mètres) : W = largeur du front (latéral),
     D = profondeur (axe de la bataille) — MÊME calcul que la mise en rang
     de la scène 3D (formBox, build.mjs) : l'aperçu = le champ de bataille. */
  function dimsOf(t) {
    const b = formBox(t.id, formKeyOf(t), t.count);
    return { W: b.W, D: b.D, front: b.front, ranks: b.ranks };
  }
  /* Schéma miniature en points (teinte claire du camp) */
  function schem(F, side) {
    const c = side === "B" ? "var(--redL)" : "var(--blueL)", p = [];
    const add = (x, y) => p.push(`<circle cx="${x}" cy="${y}" r="1.9" fill="${c}"/>`);
    if (F.lay === "ligne") { const r = Math.min(F.r, 4), cols = r === 1 ? (F.sp ? 7 : 9) : r >= 4 ? 6 : 8, dx = r === 1 && F.sp ? 8 : 6; for (let j = 0; j < r; j++) for (let i = 0; i < cols; i++) add(32 - ((cols - 1) * dx) / 2 + i * dx + (F.sp && j % 2 ? 3 : 0), 12 + j * 6 + (F.sp ? (i % 2) * 2 : 0)); }
    else if (F.lay === "plein") { for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) add(20 + i * 6, 12 + j * 5.5); }
    else if (F.lay === "creux") { for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) if (i === 0 || j === 0 || i === 4 || j === 4) add(20 + i * 6, 12 + j * 5.5); }
    else if (F.lay === "coin") { for (let j = 0; j < 5; j++) for (let i = 0; i <= j; i++) add(32 - j * 3.2 + i * 6.4, 10 + j * 5.5); }
    else { const f = F.f; for (let j = 0; j < 6; j++) for (let i = 0; i < f; i++) add(32 - (f - 1) * 3 + i * 6, 9 + j * 5); }
    return `<svg viewBox="0 0 64 44" width="64" height="44" aria-hidden="true"><path d="M28 4l4-3 4 3" fill="none" stroke="var(--ink3)" stroke-width="1.2"/>${p.join("")}</svg>`;
  }

  /* ── Infobulles « ? » (survol, focus, tap) ── */
  const tipB = (txt, label) => `<button type="button" class="w-tip" aria-label="Aide : ${esc(label)}" aria-expanded="false">?<span class="tt" role="tooltip">${esc(txt)}</span></button>`;
  compose.addEventListener("click", (e) => {
    const t = e.target.closest(".w-tip");
    $$c(".w-tip[aria-expanded=true]").forEach((x) => { if (x !== t) x.setAttribute("aria-expanded", "false"); });
    if (t) t.setAttribute("aria-expanded", t.getAttribute("aria-expanded") === "true" ? "false" : "true");
  });
  const closeTips = () => { const open = $$c(".w-tip[aria-expanded=true]"); open.forEach((x) => x.setAttribute("aria-expanded", "false")); return open.length > 0; };

  /* ── État ── */
  let draft = null, zpos = {}, step = 1, reached = 1, presetSel = null, LAT = 80, lastFocus = null, resumeAfter = false;
  let linkFailed = !!LAB_ERROR;
  const cloneLab = (lab) => {
    const cp = (l) => l.map((u) => ({ id: u.id, count: u.count, formation: u.formation ?? null, x: u.x ?? null }));
    return { seed: lab.seed, budget: lab.budget, A: cp(lab.A), B: cp(lab.B) };
  };
  /* Clé d'une troupe = clé de stack du moteur : « A:id », et « A:id#n » pour
     la n-ième troupe de la même unité (doublons, limits-v3). Elle dépend de
     l'ORDRE : toute mutation de liste passe par rekey() (zpos, sélection). */
  const sidOf = (side, t) => { const L = draft[side], i = L.indexOf(t); return i < 0 ? t.id : ENGINE.stackIdsOf(L)[i]; };
  const keyOf = (side, t) => side + ":" + sidOf(side, t);
  const troops = () => SIDES.flatMap((s) => { const ids = ENGINE.stackIdsOf(draft[s]); return draft[s].map((t, i) => ({ key: s + ":" + ids[i], side: s, i, t })); });
  const troopOf = (key) => troops().find((x) => x.key === key);
  function rekey(fn) {
    const before = new Map(troops().map((x) => [x.t, x.key]));
    const r = fn();
    const nz = {};
    for (const x of troops()) {
      const k = before.get(x.t);
      if (k === undefined) continue;
      if (zpos[k] !== undefined) nz[x.key] = zpos[k];
      if (sel === k) sel = x.key;
    }
    zpos = nz;
    return r;
  }
  /* Nom d'une troupe : « Archers », et « Archers n°2 » quand l'unité figure
     plusieurs fois dans l'armée (la 1re devient « n°1 »). */
  const nthOf = (side, t) => {
    const L = draft[side], i = L.indexOf(t);
    if (i < 0 || L.filter((u) => u.id === t.id).length < 2) return "";
    return " n°" + L.slice(0, i + 1).filter((u) => u.id === t.id).length;
  };
  const tName = (side, t) => plural(t.id) + nthOf(side, t);

  /* ── Vérifications en phrases claires (étape fautive) ── */
  function checkArmies(d) {
    for (const s of SIDES) {
      const L = d[s], nm = lowArmy(s);
      if (!L.length) return { side: s, msg: `L'${nm.slice(2)} n'a aucune troupe. Ajoutez-en au moins une.` };
      if (L.length > LIM.maxStacks) return { side: s, msg: `L'${nm.slice(2)} a ${L.length} troupes : ${LIM.maxStacks} au plus (limite technique). Retirez-en ${L.length - LIM.maxStacks}.` };
      const m = men(L);
      if (m > LIM.maxSoldiersPerSide) return { side: s, msg: `L'${nm.slice(2)} compte ${m} soldats : ${LIM.maxSoldiersPerSide} au plus (limite technique).` };
      const c = cost(L);
      if (d.budget !== null && c > d.budget) return { side: s, msg: `L'${nm.slice(2)} dépasse son budget de ${pts(c - d.budget)} (${c} / ${d.budget}). Retirez des soldats ou augmentez le budget.` };
    }
    const raw = ENGINE.checkLab(d, SUPPLY);
    return raw ? { side: "A", msg: "Composition refusée : " + raw + "." } : null;
  }
  function ecart(d) {
    const a = cost(d.A), b = cost(d.B);
    if (!a || !b) return "";
    if (a === b) return "Les deux armées coûtent autant : combat équilibré en points.";
    const [hi, lo, nm] = a > b ? [a, b, "rouge"] : [b, a, "bleue"];
    return `L'armée ${nm} coûte ${Math.round((1 - lo / hi) * 100)} % de moins (${lo} points contre ${hi}).`;
  }
  /* Ouverture g (mètres) : celle que le moteur calcule pour ces armées
     (contrat : « comme aujourd'hui »), lue dans log.openingGap. */
  const gCache = new Map();
  function gapOf(d) {
    const strip = (l) => l.map((u) => ({ id: u.id, count: u.count }));
    const lab = { seed: 0, budget: null, A: strip(d.A), B: strip(d.B) };
    const sig = ENGINE.encodeLab(lab);
    if (!gCache.has(sig)) {
      let g = null;
      // openingGapV4 = log.openingGap, sans simuler (grandes armées : limits-v3)
      try { const inp = ENGINE.toSimInput(lab, ENGINE.RULES_VERSION_V4); g = ENGINE.openingGapV4(inp.armyA, inp.armyB) / 1000; } catch { g = null; }
      gCache.set(sig, g);
    }
    return gCache.get(sig);
  }
  const zoneOf = (side, g) => ENGINE.deployZone(side, g);
  const effX = (side, t, g) => (t.x != null ? t.x : side === "A" ? 0 : g);
  function checkTerrain(d) {
    const g = gapOf(d);
    if (g === null) return null;
    const is = ENGINE.checkPlacement(d, g, familyOfId);
    if (!is) return null;
    const t = d[is.side][is.index];
    return is.why === "zone"
      ? { side: is.side, key: keyOf(is.side, t), msg: `Les ${tName(is.side, t)} doivent rester dans la zone ${SIDE[is.side].court} (avec ces armées, le terrain mesure ${fmtN(g)} m : la zone ${SIDE[is.side].court} va de ${fmtN(zoneOf(is.side, g)[0])} à ${fmtN(zoneOf(is.side, g)[1])} m). Déplacez-les ou utilisez le placement auto.` }
      : { side: is.side, key: keyOf(is.side, t), msg: `La formation choisie pour les ${tName(is.side, t)} n'existe pas pour leur famille : choisissez-en une autre.` };
  }
  const errAt = (n) => (n === 2 ? checkArmies(draft) : n === 3 ? (checkArmies(draft) ? null : checkTerrain(draft)) : null);
  const firstErr = () => { for (const n of [2, 3]) { const e = errAt(n); if (e) return { step: n, ...e }; } return null; };

  /* ── Navigation ── */
  const STEPS = ["Bataille", "Armées", "Terrain", "Lancer"];
  const NEXT = { 1: "vos armées", 2: "votre terrain", 3: "prêt ?" };
  const canReach = (n) => { if (n <= step) return true; if (n > reached) return false; for (let i = step; i < n; i++) if (errAt(i)) return false; return true; };
  function renderSteps() {
    const html = STEPS.map((l, i) => {
      const n = i + 1, err = !!errAt(n) && n <= reached;
      if (n === step) return `<li class="cur${err ? " err" : ""}"><span aria-current="step"><span class="n">${n}</span><span class="lbl">${l}</span></span></li>`;
      if (canReach(n)) return `<li class="done${err ? " err" : ""}"><button type="button" data-goto="${n}"><span class="n" aria-hidden="true">${err ? "!" : "✓"}</span><span class="lbl">${n} · ${l}</span><span class="w-sr"> (${err ? "à corriger" : "validée"}, y aller)</span></button></li>`;
      return `<li class="lock"><span aria-disabled="true"><span class="n">${n}</span><span class="lbl">${l}</span><span class="w-sr"> (pas encore accessible)</span></span></li>`;
    });
    $c("[data-w-steps]").innerHTML = html.join('<li class="sep" aria-hidden="true"></li>');
  }
  $c("[data-w-steps]").addEventListener("click", (e) => { const b = e.target.closest("[data-goto]"); if (b) goTo(+b.dataset.goto); });
  function goTo(n, focusSel) {
    if (n > step) { for (let i = step; i < n; i++) { const e = errAt(i); if (e) { if (i !== step) { step = i; render(); } showStepErr(); return; } } }
    step = n; reached = Math.max(reached, n);
    if (n === 3) prepTerrain();
    render();
    compose.scrollTop = 0;
    const h = focusSel ? $c(focusSel) : $c(".w-q h1");
    if (h) h.focus({ preventScroll: true });
  }
  function showStepErr() {
    const a = $c("[data-w-err]");
    if (a && !a.hidden) { a.scrollIntoView({ block: "center", behavior: REDUCE() ? "auto" : "smooth" }); a.focus({ preventScroll: true }); }
  }
  $c("[data-w-prev]").addEventListener("click", () => { if (step > 1) goTo(step - 1); });
  $c("[data-w-next]").addEventListener("click", () => { if (step < 4) goTo(step + 1); });
  /* Hauteur réelle de la barre collante .w-nav (variable selon la largeur :
     elle passe sur deux lignes en mobile) → --w-navh, lue par le CSS pour
     dégager la zone qu'elle recouvre (scroll-padding, hauteur de la vue). */
  const navEl = $c(".w-nav");
  if (navEl && window.ResizeObserver) new ResizeObserver(() => { if (navEl.offsetHeight) compose.style.setProperty("--w-navh", navEl.offsetHeight + "px"); }).observe(navEl);
  compose.addEventListener("click", (e) => { const b = e.target.closest("[data-fix]"); if (b) goTo(+b.dataset.fix); });

  const alertHtml = (msg, fix) => `<div class="w-alert" data-w-err role="alert" tabindex="-1"><span aria-hidden="true">⚠</span><span>${msg}${fix ? ` <button type="button" class="w-link" data-fix="${fix}">${fix === 2 ? "Revenir aux armées" : "Revenir au terrain"}</button>` : ""}</span></div>`;
  const q = (h, p) => `<div class="w-q"><h1 tabindex="-1">${h}</h1><p>${p}</p></div>`;

  function render() {
    const main = $c("[data-w-main]");
    main.classList.toggle("w-wide", step === 3);
    /* m30 : plein écran des étapes 3 (terrain) et 4 (prêt ?) — CSS ≥ 721 px. */
    compose.classList.toggle("w-fs3", step === 3 && !checkArmies(draft));
    compose.classList.toggle("w-fs4", step === 4);
    compose.classList.remove("w-side-open"); sideWasOpen = null;
    main.innerHTML = step === 1 ? view1() : step === 2 ? view2() : step === 3 ? view3() : view4();
    if (step === 3) mount3();
    if (step === 4) mount4();
    renderSteps();
    renderNav();
  }
  function renderNav() {
    const prev = $c("[data-w-prev]"), next = $c("[data-w-next]"), msg = $c("[data-w-msg]");
    prev.hidden = step === 1;
    next.hidden = step === 4;
    next.innerHTML = step < 4 ? `<span>Suivant<span class="w-lg"> : ${NEXT[step]}</span> →</span>` : "";
    const e = step === 4 ? firstErr() : errAt(step);
    next.setAttribute("aria-disabled", e ? "true" : "false");
    msg.className = "msg " + (e ? "bad" : "ok");
    if (step === 1) {
      const p = ENGINE.LAB_PRESETS.find((x) => x.key === presetSel);
      msg.textContent = p ? `« ${p.name} » : ${men(draft.A)} soldats bleus contre ${men(draft.B)} rouges.` : presetSel === "vide" ? "Bataille vide : vous composerez les deux armées à l'étape suivante." : `Composition actuelle : ${men(draft.A)} soldats bleus contre ${men(draft.B)} rouges.`;
    } else if (step === 2) msg.textContent = e ? "Corrigez l'armée signalée pour passer au terrain." : `Prêt : ${men(draft.A)} soldats bleus contre ${men(draft.B)} rouges.`;
    else if (step === 3) msg.textContent = e ? "Corrigez la troupe signalée pour continuer." : `${draft.A.length + draft.B.length} troupes placées, aucune ne se chevauche.`;
    else msg.textContent = e ? "Une étape est à corriger avant de lancer." : `Bataille n° ${draft.seed} · ${men(draft.A)} contre ${men(draft.B)} soldats.`;
  }

  /* ── Réglages avancés (étapes 1 et 4) ── */
  function advHtml(open) {
    const b = draft.budget;
    return `<details class="w-adv" data-w-adv${open ? " open" : ""}><summary>Réglages avancés</summary><div class="in">
      <div class="w-fld"><label for="w-seed">N° de bataille</label>${tipB("Le numéro qui fixe le hasard de la bataille. Le même numéro rejoue exactement la même bataille.", "numéro de bataille")}
        <div class="row"><input id="w-seed" data-w-seed type="number" min="0" max="${LIM.maxSeed}" inputmode="numeric" value="${draft.seed}"><button type="button" class="w-btn sm" data-w-rnd>Aléatoire</button></div>
        <span class="w-muted">Même numéro, mêmes armées : même déroulé, coup pour coup.</span></div>
      <div class="w-fld"><span id="w-lb">Budget de l'armée</span>
        <label class="w-chk"><input type="checkbox" data-w-free ${b === null ? "checked" : ""}> Budget libre (pas de plafond)</label>
        <input type="number" data-w-bud min="1" max="${LIM.maxBudget}" aria-labelledby="w-lb" value="${b ?? Math.max(40, cost(draft.A), cost(draft.B))}" ${b === null ? "disabled" : ""}></div>
      <div class="w-fld"><span>Règles${tipB("La version des règles de combat utilisée pour simuler la bataille.", "règles")}</span><span style="color:var(--ink)">Moteur v${esc(ENGINE.RULES_VERSION_V4)}</span><span class="w-muted">${ENGINE_PLACES ? "Placement et formations pris en compte." : "Placement et formations : pas encore pris en compte par ce moteur."}</span></div>
    </div></details>`;
  }
  compose.addEventListener("change", (e) => {
    const t = e.target;
    if (t.matches("[data-w-seed]")) { const v = parseInt(t.value, 10); draft.seed = Number.isFinite(v) ? Math.max(0, Math.min(LIM.maxSeed, v)) : draft.seed; rerender(t); }
    else if (t.matches("[data-w-free]")) { draft.budget = t.checked ? null : Math.max(1, Math.min(LIM.maxBudget, Math.max(40, cost(draft.A), cost(draft.B)))); rerender(t); }
    else if (t.matches("[data-w-bud]")) { const v = parseInt(t.value, 10); draft.budget = Number.isFinite(v) ? Math.max(1, Math.min(LIM.maxBudget, v)) : draft.budget; rerender(t); }
  });
  compose.addEventListener("click", (e) => {
    if (e.target.closest("[data-w-rnd]")) { draft.seed = Math.floor(Math.random() * 100000); rerender(e.target.closest("[data-w-rnd]")); toast(`Nouveau n° de bataille : ${draft.seed}.`); }
  });
  /* Redessine l'étape en gardant le focus et l'état du repli « Réglages avancés ». */
  function rerender(el) {
    const sel = el && (el.dataset && Object.keys(el.dataset).length ? "[data-" + Object.keys(el.dataset)[0].replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()) + (el.dataset[Object.keys(el.dataset)[0]] ? `="${el.dataset[Object.keys(el.dataset)[0]]}"` : "") + "]" : null);
    const adv = $c("[data-w-adv]"), open = adv && adv.open;
    render();
    if (open) { const a = $c("[data-w-adv]"); if (a) a.open = true; }
    if (sel) { const again = $$c(sel)[0]; if (again) again.focus({ preventScroll: true }); }
  }

  /* ═══ Étape 1 : Quelle bataille ? ═══ */
  const PRESET_TXT = {
    "grande-bataille": "Deux armées complètes de même coût : piques, arbalètes et catapultes contre janissaires et éléphants.",
    "duel-42": "Le premier duel du labo : des piques et des archers longs tiennent-ils face à des chevaliers ?",
    "charge-piques": "La cavalerie la plus redoutée de l'âge 3 charge un mur de piques : qui cède en premier ?",
    "canons-samourais": "Canons et mousquets, protégés par des hallebardes, face à l'assaut des samouraïs.",
    "pluie-de-fleches": "Peu d'archers reculent en tirant devant une cavalerie qui coûte presque deux fois plus.",
    "loi-massue": "À l'aube des armes, 22 porteurs de massue et frondeurs affrontent 32 guerriers. Le nombre suffit-il face au poids de la massue ?",
    "mur-legion": "Des légionnaires au bouclier, couverts par leurs archers, attendent la ruée des haches et des cavaliers. Le mur tiendra-t-il ?",
    "elephants-canons": "Éléphants en armure et sipakhs chargent une ligne de strelets. Deux canons et des hallebardes suffiront-ils à les arrêter ?",
    "premiers-chars": "Deux chars Rhombus ouvrent la voie aux Arditi, face aux lance-flammes, aux mortiers à gaz et aux lance-grenades.",
    "sables-tachankas": "À coût égal, les Gardiens des Sables et les uhlans chargent des tachankas. La mitrailleuse attelée a-t-elle déjà gagné ?",
    "chasseurs-de-chars": "Deux chars lourds et leur infanterie avancent ; en face, fusils antichars et lance-grenades attendent. Qui chasse qui ?",
  };
  const chips = (l, s) => l.map((u) => `<span class="w-chip" title="${esc(plural(u.id))} ×${u.count}">${ico(u.id, s)}${u.count}</span>`).join("");
  const said = (l) => l.map((u) => u.count + " " + unitName(u.id, u.count)).join(", ");
  /* Carte cochée : le scénario dont la composition est celle du brouillon
     (sinon « Créer la mienne » si choisie, sinon aucune). */
  function selKey() {
    if (linkFailed) return null;
    const p = ENGINE.LAB_PRESETS.find((x) => ENGINE.sameBattle(x.lab, draft));
    return p ? p.key : presetSel === "vide" ? "vide" : null;
  }
  function view1() {
    presetSel = selKey();
    const cards = ENGINE.LAB_PRESETS.map((p) => {
      const L = p.lab, age = Math.max(...[...L.A, ...L.B].map((u) => (UNIT[u.id] ? UNIT[u.id].age : 1)));
      return `<label class="w-card"><input class="w-sr" type="radio" name="w-sc" value="${p.key}" ${presetSel === p.key ? "checked" : ""}>
        <span class="check" aria-hidden="true">✓</span>
        <span class="hd"><span class="h">${esc(p.name)}</span><span class="age">Âge ${age}</span></span>
        <span class="p">${esc(PRESET_TXT[p.key] || p.blurb)}</span>
        <span class="w-army"><span class="who w-blueT"><span class="w-dot A"></span>Bleue</span>${chips(L.A, "A")}</span>
        <span class="w-army"><span class="who w-redT"><span class="w-dot B"></span>Rouge</span>${chips(L.B, "B")}</span>
        <span class="w-sr">Armée bleue : ${esc(said(L.A))}. Armée rouge : ${esc(said(L.B))}.</span>
        <span class="ft"><span>${men(L.A)} contre ${men(L.B)} soldats</span><span>Coût ${cost(L.A)} · ${cost(L.B)}</span></span></label>`;
    }).join("") + `<label class="w-card new"><input class="w-sr" type="radio" name="w-sc" value="vide" ${presetSel === "vide" ? "checked" : ""}>
        <span class="check" aria-hidden="true">✓</span><span class="plus" aria-hidden="true">+</span>
        <span class="hd"><span class="h">Créer la mienne</span></span>
        <span class="p">Deux armées vides : vous choisissez chaque troupe, son effectif et le budget.</span></label>`;
    const cur = presetSel === null
      ? `<p class="w-cur">${linkFailed ? "Le lien de partage n'a pas pu être lu : la grande bataille par défaut est chargée. " : ""}Composition actuelle : ${men(draft.A)} soldats bleus contre ${men(draft.B)} rouges. Choisissez une bataille pour la remplacer, ou passez à l'étape suivante pour la modifier.</p>`
      : "";
    return q("Quelle bataille ?", "Choisissez une bataille toute prête, ou partez de zéro. Vous pourrez tout modifier aux étapes suivantes.") + cur +
      `<fieldset class="w-grid" data-w-grid><legend class="w-sr">Scénarios de bataille</legend>${cards}</fieldset>` + advHtml(false);
  }
  function loadPreset(key) {
    if (key === "vide") draft = { seed: draft.seed, budget: 80, A: [], B: [] };
    else {
      const p = ENGINE.LAB_PRESETS.find((x) => x.key === key);
      if (!p) return;
      draft = cloneLab(p.lab);
      draft.A = ENGINE.autoPlacement(draft.A, roleOfUnit);
      draft.B = ENGINE.autoPlacement(draft.B, roleOfUnit);
    }
    presetSel = key; linkFailed = false; zpos = {}; reached = 1;
  }
  compose.addEventListener("change", (e) => {
    if (e.target.name !== "w-sc") return;
    loadPreset(e.target.value);
    const adv = $c("[data-w-adv]"), open = adv && adv.open;
    render();
    if (open) $c("[data-w-adv]").open = true;
    const r = $c(`input[name=w-sc][value="${e.target.value}"]`);
    if (r) r.focus({ preventScroll: true });
  });

  /* ═══ Étape 2 : Vos armées ═══ */
  /* Avertissements de taille NON bloquants (LAB_WARN) : mêmes phrases à
     l'étape 2 (sous la jauge) et au récapitulatif de l'étape 4. */
  function sizeWarns(s) {
    const L = draft[s], m = men(L), w = [];
    if (m > WARN.soldiersPerSide) w.push(`Au-delà de ${WARN.soldiersPerSide} soldats par armée, performance et lisibilité dégradées (${m} ici). La bataille reste jouable.`);
    if (L.length > WARN.stacksPerSide) w.push(`Au-delà de ${WARN.stacksPerSide} troupes par armée, performance et lisibilité dégradées (${L.length} ici).`);
    return w;
  }
  const pips = (n, l) => `<div class="w-gauge"><span>${l}</span><span class="w-pips" role="img" aria-label="${l} ${n} sur 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span></div>`;
  function col(s) {
    const L = draft[s], c = cost(L), b = draft.budget, over = b !== null && c > b, pct = b ? Math.min(100, (c / b) * 100) : 100;
    const m = men(L), mWarn = m > WARN.soldiersPerSide, nWarn = L.length > WARN.stacksPerSide;
    const rows = L.map((t, i) => {
      const u = UNIT[t.id], nm = tName(s, t);
      return `<li class="w-tr">${ico(t.id, s)}<span class="nm" title="${esc(nm)}">${esc(nm)}<span class="sub">${esc(nationOf(t.id) || "—")} · ${pts(u.supply)} / soldat</span></span>
        <span class="w-stepper" role="group" aria-label="Effectif des ${esc(plural(t.id))}"><button type="button" data-s="${s}" data-i="${i}" data-d="-1" aria-label="Un ${esc(single(t.id).toLowerCase())} de moins">−</button><input type="number" inputmode="numeric" min="1" max="${LIM.maxCount}" value="${t.count}" data-s="${s}" data-i="${i}" data-n="1" aria-label="Nombre de ${esc(plural(t.id).toLowerCase())}"><button type="button" data-s="${s}" data-i="${i}" data-d="1" aria-label="Un ${esc(single(t.id).toLowerCase())} de plus">+</button></span>
        <span class="co"><b>${u.supply * t.count}</b> pts</span>
        <button type="button" class="w-ico-btn dup" data-dup="${s}" data-i="${i}" title="Ajouter une autre troupe de ${esc(plural(t.id).toLowerCase())}" aria-label="Ajouter une autre troupe de ${esc(plural(t.id).toLowerCase())} à ${lowArmy(s)}"${L.length >= LIM.maxStacks ? ' aria-disabled="true"' : ""}>+</button>
        <button type="button" class="w-ico-btn rm" data-rm="${s}" data-i="${i}" aria-label="Retirer les ${esc(nm)} de ${lowArmy(s)}">✕</button></li>`;
    }).join("");
    return `<div class="hd"><h2 id="w-h${s}"><span class="w-dot ${s}"></span>${SIDE[s].nom} <span class="w-ab">${s}</span></h2><span class="w-muted">${L.length} troupe${L.length > 1 ? "s" : ""}</span></div>
      <div class="w-meter${over ? " over" : ""}"><div class="row"><span>Coût${tipB("Ce que coûte l'armée, en points. Dans le jeu, on parle de « supply ».", "coût")}</span><span class="val">${c} / ${b ?? "∞"}</span></div>
        <div class="bar" role="meter" aria-valuemin="0" aria-valuemax="${b ?? Math.max(1, c)}" aria-valuenow="${c}" aria-label="Coût de ${lowArmy(s)} : ${c} sur ${b ?? "budget libre"}"><div class="fill" style="width:${pct}%"></div></div></div>
      ${over ? `<div class="w-alert"><span aria-hidden="true">⚠</span><span>Dépasse le budget de <b>${c - b}</b> point${c - b > 1 ? "s" : ""}.</span></div>` : ""}
      ${L.length ? `<ul class="w-list">${rows}</ul>` : `<p class="w-empty">Aucune troupe pour l'instant.</p>`}
      <button type="button" class="w-btn w-add" data-add="${s}"${L.length >= LIM.maxStacks ? ' aria-disabled="true"' : ""}>+ Ajouter une troupe</button>
      <div class="w-meter w-size${mWarn || nWarn ? " warn" : ""}" data-w-size="${s}"><div class="row"><span>Taille${tipB(`Aucune limite de jeu : composez librement. Au-delà de ${WARN.soldiersPerSide} soldats ou ${WARN.stacksPerSide} troupes par armée, la bataille reste jouable mais l'affichage ralentit et devient moins lisible. Limite technique : ${LIM.maxSoldiersPerSide.toLocaleString("fr-FR")} soldats et ${LIM.maxStacks} troupes.`, "taille")}</span><span class="val">${m} soldats · ${L.length} troupe${L.length > 1 ? "s" : ""}</span></div>
        <div class="bar" role="meter" aria-valuemin="0" aria-valuemax="${WARN.soldiersPerSide}" aria-valuenow="${m}" aria-label="Soldats de ${lowArmy(s)} : ${m}, avertissement au-delà de ${WARN.soldiersPerSide}"><div class="fill" style="width:${Math.min(100, (m / WARN.soldiersPerSide) * 100)}%"></div></div></div>
      ${sizeWarns(s).map((w) => `<div class="w-alert w-soft" data-w-warn="${s}"><span aria-hidden="true">⚠</span><span>${w}</span></div>`).join("\n      ")}`;
  }
  function view2() {
    const e = checkArmies(draft), b = draft.budget;
    return q("Vos armées", "Composez l'armée bleue et l'armée rouge. Chaque soldat a un coût ; une armée ne peut pas dépasser son budget.") +
      `<div class="w-budgetbar"><span id="w-blbl">Budget de chaque armée${tipB("Le nombre de points que chaque armée peut dépenser. Chaque soldat coûte des points selon sa puissance.", "budget")}</span>
        ${b === null ? `<span style="color:var(--ink)">Budget libre (pas de plafond)</span><button type="button" class="w-btn sm" data-w-cap>Fixer un plafond</button>`
        : `<span class="w-stepper" role="group" aria-labelledby="w-blbl"><button type="button" data-b="-5" aria-label="Baisser le budget de 5">−</button><input data-w-budget type="number" inputmode="numeric" min="1" max="${LIM.maxBudget}" value="${b}" aria-labelledby="w-blbl"><button type="button" data-b="5" aria-label="Monter le budget de 5">+</button></span><span class="w-muted">points · pas de plafond : « Budget libre », dans les Réglages avancés (étape 4)</span>`}</div>` +
      (e ? alertHtml(e.msg) : "") +
      `<p class="w-ecart" aria-live="polite">${esc(ecart(draft) || "Ajoutez des troupes aux deux armées pour comparer leur coût.")}</p>
      <div class="w-cols"><section class="w-col w-panel A" aria-labelledby="w-hA">${col("A")}</section><section class="w-col w-panel B" aria-labelledby="w-hB">${col("B")}</section></div>`;
  }
  /* Redessin de l'étape 2 en gardant le focus sur le contrôle équivalent. */
  function render2(focusKey) {
    render();
    if (!focusKey) return;
    const el = $$c("[data-add],[data-s],[data-b],[data-w-budget]").find((x) => (x.dataset.add || (x.dataset.s ? x.dataset.s + x.dataset.i + (x.dataset.d || "n") : x.dataset.b || "bud")) === focusKey);
    if (el) el.focus({ preventScroll: true });
  }
  const fkey = (x) => (x.dataset.add || (x.dataset.s ? x.dataset.s + x.dataset.i + (x.dataset.d || "n") : x.dataset.b || "bud"));
  compose.addEventListener("click", (e) => {
    if (step !== 2) return;
    const b = e.target.closest("button");
    if (!b || !$c("[data-w-main]").contains(b)) return;
    if (b.dataset.d) { const t = draft[b.dataset.s][+b.dataset.i]; t.count = Math.max(1, Math.min(LIM.maxCount, t.count + +b.dataset.d)); render2(fkey(b)); }
    else if (b.dataset.rm) { const s = b.dataset.rm, i = +b.dataset.i, nm = tName(s, draft[s][i]); rekey(() => draft[s].splice(i, 1)); render2(); toast(`${nm} retirés de ${lowArmy(s)}.`); const a = $c(`[data-add="${s}"]`); if (a) a.focus(); }
    else if (b.dataset.dup) {
      /* Doublon : nouvelle troupe de la même unité, même effectif, juste après. */
      const s = b.dataset.dup, i = +b.dataset.i, L = draft[s], t = L[i];
      if (b.getAttribute("aria-disabled") === "true" || L.length >= LIM.maxStacks) { toast(`${SIDE[s].nom} : ${LIM.maxStacks} troupes au plus (limite technique).`); return; }
      const c = { id: t.id, count: t.count, formation: t.formation ?? null, x: null };
      rekey(() => L.splice(i + 1, 0, c));
      render2(s + (i + 1) + "n"); toast(`${tName(s, c)} ajoutés à ${lowArmy(s)} (${c.count} soldats).`);
    }
    else if (b.dataset.add) { if (b.getAttribute("aria-disabled") === "true") { toast(`${SIDE[b.dataset.add].nom} : ${LIM.maxStacks} troupes au plus (limite technique). Retirez-en une pour en ajouter une autre.`); return; } openDrawer(b.dataset.add, b); }
    else if (b.dataset.b) { draft.budget = Math.max(1, Math.min(LIM.maxBudget, (draft.budget ?? 40) + +b.dataset.b)); render2(fkey(b)); }
    else if (b.matches("[data-w-cap]")) { draft.budget = Math.max(1, Math.min(LIM.maxBudget, Math.max(40, cost(draft.A), cost(draft.B)))); render2("bud"); }
  });
  compose.addEventListener("change", (e) => {
    if (step !== 2) return;
    const i = e.target;
    if (i.dataset.n) { const v = parseInt(i.value, 10); draft[i.dataset.s][+i.dataset.i].count = Math.max(1, Math.min(LIM.maxCount, Number.isFinite(v) ? v : 1)); render2(fkey(i)); }
    else if (i.matches("[data-w-budget]")) { const v = parseInt(i.value, 10); draft.budget = Number.isFinite(v) ? Math.max(1, Math.min(LIM.maxBudget, v)) : draft.budget; render2("bud"); }
  });

  /* Tiroir catalogue : on ajoute à l'armée dont on a ouvert le tiroir. */
  const drawer = $c("[data-w-drawer]"), scrim = $c("[data-w-scrim]"), dq = $c("[data-w-q]"), dbody = $c("[data-w-dbody]");
  const AGES = [...new Set(ROSTER.map((u) => u.age))].sort((a, b) => a - b);
  let dSide = "A", dAge = 3, openId = null, dBtn = null, addN = 12;
  $c("[data-w-tabs]").innerHTML = AGES.map((a) => `<button type="button" role="tab" id="w-t${a}" aria-selected="false" aria-controls="w-dbody" data-age="${a}">Âge ${a}</button>`).join("");
  dbody.id = "w-dbody";
  function openDrawer(s, btn) {
    dSide = s; dBtn = btn; openId = null; addN = 12;
    const first = draft[s][0] || draft[s === "A" ? "B" : "A"][0];
    dAge = first && UNIT[first.id] ? UNIT[first.id].age : 3;
    dq.value = "";
    $c("#w-dtitle").innerHTML = `<span class="w-dot ${s}"></span>Ajouter à ${lowArmy(s)}`;
    drawer.hidden = scrim.hidden = false;
    renderCat();
    dq.focus();
  }
  function closeDrawer() {
    if (drawer.hidden) return;
    drawer.hidden = scrim.hidden = true;
    const a = dBtn && dBtn.isConnected ? dBtn : $c(`[data-add="${dSide}"]`);
    if (a) a.focus();
  }
  const norm = (x) => x.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const reachTxt = (r) => (r === "contact" ? "au contact" : r);
  function renderCat() {
    const qq = norm(dq.value.trim());
    const list = ROSTER.filter((u) => u.age === dAge && (!qq || norm(unitName(u.id, 1) + " " + unitName(u.id, 2) + " " + nationOf(u.id)).includes(qq)));
    $$c("[role=tab]", drawer).forEach((t) => { const on = +t.dataset.age === dAge; t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1; });
    dbody.setAttribute("aria-labelledby", "w-t" + dAge);
    const L = draft[dSide], full = L.length >= LIM.maxStacks;
    dbody.innerHTML = CAT_FAM.map(([, label, fams]) => {
      const g = list.filter((u) => fams.includes(catOfId(u.id)));
      if (!g.length) return "";
      return `<section class="w-fam" aria-label="${label}"><h3><span>${label}</span><span>${g.length}</span></h3><ul>${g.map((u) => {
        const open = openId === u.id, same = L.filter((t) => t.id === u.id), inA = same[0], cid = "w-c-" + u.id.replace(/\W/g, "_");
        let card = "";
        if (open) {
          const prof = profileOf(u.id), n = addN;
          const foes = (l) => (l.length ? l.map((x) => FOE_FR[x] || x).join(", ") : "—");
          card = `<div class="w-ucard" id="${cid}"><p class="role">${roleOfId(u.id)}</p>
            ${pips(prof.attack, "Attaque")}${pips(prof.protection, "Protection")}${pips(prof.speed, "Vitesse")}
            <div class="w-gauge"><span>Portée${tipB("Distance à laquelle la troupe peut frapper : courte = au contact, longue = tir de loin.", "portée")}</span><span style="color:var(--ink)">${reachTxt(prof.reach)}</span></div>
            <div class="vs"><div><b>Fort contre</b>${esc(cap(foes(prof.strong)))}</div><div><b>Faible contre</b>${esc(cap(foes(prof.weak)))}</div></div>
            ${full && !inA ? `<p class="w-muted" style="margin:0">${SIDE[dSide].nom} : ${LIM.maxStacks} troupes au plus (limite technique). Retirez-en une pour ajouter celle-ci.</p>` : `<div class="go"><span class="w-stepper" role="group" aria-label="Nombre à ajouter"><button type="button" data-k="-1" aria-label="Un de moins">−</button><input data-w-addn type="number" inputmode="numeric" min="1" max="${LIM.maxCount}" value="${n}" aria-label="Nombre de soldats à ajouter"><button type="button" data-k="1" aria-label="Un de plus">+</button></span>
              ${full ? "" : `<button type="button" class="w-btn primary" data-addu="${esc(u.id)}"><span>${inA ? "+ Nouvelle troupe" : "Ajouter"} (<span data-w-addv>${n}</span>)</span></button>`}
              ${inA ? `<button type="button" class="w-btn sm" data-addu="${esc(u.id)}" data-merge="1">Renforcer ${same.length > 1 ? "la n°1" : "la troupe"}${full ? ` (<span data-w-addv>${n}</span>)` : ""}</button>` : ""}</div>
            <span class="w-muted" style="font-size:11px">Coût : <span data-w-addc>${u.supply * n}</span> points pour ${lowArmy(dSide)}.</span>`}</div>`;
        }
        return `<li><button type="button" class="w-u" aria-expanded="${open}" aria-controls="${cid}" data-u="${esc(u.id)}">${ico(u.id, dSide)}<span><span class="nm">${esc(plural(u.id))}</span><br><span class="nat">${esc(nationOf(u.id) || "—")}${inA ? ` · déjà ${same.length > 1 ? same.length + " troupes, " : ""}${same.reduce((k, t) => k + t.count, 0)} dans l'armée` : ""}</span></span><span class="c">${pts(u.supply)}</span></button>${card}</li>`;
      }).join("")}</ul></section>`;
    }).join("") || `<p class="w-empty">Aucune troupe ne correspond à « ${esc(dq.value)} » à l'âge ${dAge}.</p>`;
  }
  dq.addEventListener("input", () => { openId = null; renderCat(); });
  $c("[data-w-tabs]").addEventListener("click", (e) => { const t = e.target.closest("[role=tab]"); if (!t) return; dAge = +t.dataset.age; openId = null; renderCat(); t.focus(); });
  $c("[data-w-tabs]").addEventListener("keydown", (e) => {
    const i = AGES.indexOf(dAge);
    const j = e.key === "ArrowRight" ? (i + 1) % AGES.length : e.key === "ArrowLeft" ? (i - 1 + AGES.length) % AGES.length : e.key === "Home" ? 0 : e.key === "End" ? AGES.length - 1 : -1;
    if (j < 0) return;
    e.preventDefault(); dAge = AGES[j]; openId = null; renderCat(); $c("#w-t" + dAge).focus();
  });
  dbody.addEventListener("click", (e) => {
    const u = e.target.closest("[data-u]");
    if (u) { openId = openId === u.dataset.u ? null : u.dataset.u; addN = 12; renderCat(); const b = dbody.querySelector(`[data-u="${CSS.escape(u.dataset.u)}"]`); if (b) b.focus(); return; }
    const k = e.target.closest("[data-k]");
    if (k) { addN = Math.max(1, Math.min(LIM.maxCount, addN + +k.dataset.k)); syncAdd(); return; }
    const a = e.target.closest("[data-addu]");
    if (a) {
      /* « + » réutilisable (limits-v3) : chaque clic ajoute une NOUVELLE troupe,
         même si l'unité est déjà dans l'armée (doublon) ; « Renforcer » grossit
         la première troupe de cette unité. */
      const id = a.dataset.addu, L = draft[dSide], ex = a.dataset.merge ? L.find((t) => t.id === id) : null, n = addN;
      let added = null;
      if (ex) ex.count = Math.min(LIM.maxCount, ex.count + n);
      else if (L.length >= LIM.maxStacks) return;
      else { added = { id, count: n, formation: null, x: null }; L.push(added); }
      render2(); renderCat();
      const b = dbody.querySelector(`[data-u="${CSS.escape(id)}"]`); if (b) b.focus();
      toast(ex ? `${n} ${unitName(id, n).toLowerCase()} en renfort dans ${lowArmy(dSide)}.` : `${n} ${unitName(id, n).toLowerCase()} ajoutés à ${lowArmy(dSide)}${nthOf(dSide, added) ? " (troupe" + nthOf(dSide, added) + ")" : ""}.`);
    }
  });
  function syncAdd() {
    const i = dbody.querySelector("[data-w-addn]"); if (!i) return;
    i.value = addN; dbody.querySelector("[data-w-addv]").textContent = addN;
    const id = dbody.querySelector("[data-addu]").dataset.addu; dbody.querySelector("[data-w-addc]").textContent = cost1(id) * addN;
  }
  dbody.addEventListener("input", (e) => { if (!e.target.matches("[data-w-addn]")) return; const v = parseInt(e.target.value, 10); if (Number.isFinite(v)) { addN = Math.max(1, Math.min(LIM.maxCount, v)); dbody.querySelector("[data-w-addv]").textContent = addN; dbody.querySelector("[data-w-addc]").textContent = cost1(dbody.querySelector("[data-addu]").dataset.addu) * addN; } });
  $c("[data-w-dclose]").onclick = $c("[data-w-ddone]").onclick = scrim.onclick = closeDrawer;
  drawer.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); if (!closeTips()) closeDrawer(); return; }
    if (e.key !== "Tab") return;
    const f = $$c("button,input,[tabindex='0']", drawer).filter((x) => !x.disabled && x.offsetParent);
    if (e.shiftKey && document.activeElement === f[0]) { f.at(-1).focus(); e.preventDefault(); }
    else if (!e.shiftKey && document.activeElement === f.at(-1)) { f[0].focus(); e.preventDefault(); }
  });

  /* ═══ Étape 3 : Votre terrain (placement libre, à l'échelle, en mètres) ═══ */
  /* Marge (m) affichée derrière chaque ligne de départ. form-visuelles :
     ADAPTÉE à la troupe la plus profonde (demi-profondeur + 2 m, bornée
     4–10 m) au lieu de 10 m fixes — sur une petite ouverture (g = 57 m),
     10 m × 2 mangeaient 26 % de la largeur : échelle px/m plus grande. */
  let PAD = 10;
  const padOf = () => Math.min(10, Math.max(4, Math.ceil(Math.max(0, ...troops().map((x) => dimsOf(x.t).D / 2)) + 2)));
  const LANE = 4; // écart latéral du placement auto (m)
  let G = 200, sel = null, zoom = 1, kpx = 4, drag = null, hover = null;
  /* Paliers des boutons −/+ ; la molette (et le pincer d'un pavé tactile)
     zoome en continu entre ZMIN et ZMAX, ancrée sous le curseur. */
  const ZS = [1, 1.5, 2, 3, 4, 6, 8], ZMIN = 1, ZMAX = 8;
  const isNarrow = () => matchMedia("(max-width:720px)").matches;
  function packLanes(side) {
    const L = draft[side], tot = L.reduce((s, t) => s + dimsOf(t).W, 0) + LANE * Math.max(0, L.length - 1);
    let z = LAT / 2 - tot / 2;
    for (const t of L) { const W = dimsOf(t).W; zpos[keyOf(side, t)] = Math.round((z + W / 2) * 10) / 10; z += W + LANE; }
  }
  const packed = (side) => draft[side].reduce((s, t) => s + dimsOf(t).W, 0) + LANE * Math.max(0, draft[side].length - 1);
  function boxOf(side, t, cand) {
    const c = cand || {}, f = c.formation !== undefined ? c.formation : t.formation;
    const d = dimsOf({ ...t, formation: f }), x = c.x !== undefined ? (c.x ?? effX(side, t, G)) : effX(side, t, G), z = c.z !== undefined ? c.z : zpos[keyOf(side, t)];
    return { x0: x - d.D / 2, x1: x + d.D / 2, z0: z - d.W / 2, z1: z + d.W / 2, x, z, d };
  }
  const hit = (a, b) => !(a.x1 + 0.4 <= b.x0 || b.x1 + 0.4 <= a.x0 || a.z1 + 0.4 <= b.z0 || b.z1 + 0.4 <= a.z0);
  /* Refus : centre hors de la zone du camp (contrat), rectangle hors du
     terrain latéralement, ou chevauchement d'une autre troupe. */
  function validate(side, t, cand) {
    const b = boxOf(side, t, cand), [lo, hi] = zoneOf(side, G);
    const x = cand.x !== undefined ? cand.x : t.x;
    if (x != null && (x < lo || x > hi)) return { why: "zone" };
    if (b.z0 < 0 || b.z1 > LAT) return { why: "bord" };
    for (const o of troops()) {
      if (o.key === keyOf(side, t)) continue;
      if (hit(b, boxOf(o.side, o.t))) return { why: "hit", o };
    }
    return null;
  }
  function anyOverlap(side) {
    const L = draft[side];
    for (let i = 0; i < L.length; i++) {
      const b = boxOf(side, L[i]);
      if (b.z0 < 0 || b.z1 > LAT) return true;
      for (const o of troops()) if (o.key !== keyOf(side, L[i]) && hit(b, boxOf(o.side, o.t))) return true;
    }
    return false;
  }
  /* À l'entrée de l'étape : ouverture g, largeur du terrain, couloirs pour
     les troupes nouvelles ou devenues trop larges (effectif, formation). */
  function prepTerrain() {
    const g = gapOf(draft);
    if (g !== null) G = g;
    LAT = Math.max(60, Math.ceil(Math.max(packed("A"), packed("B")) + 40));
    const keys = new Set(troops().map((x) => x.key));
    for (const k of Object.keys(zpos)) if (!keys.has(k)) delete zpos[k];
    for (const s of SIDES) if (draft[s].some((t) => zpos[keyOf(s, t)] === undefined) || anyOverlap(s)) packLanes(s);
    for (const s of SIDES) if (anyOverlap(s)) packLanes(s);
    if (!sel || !troopOf(sel)) sel = troops()[0] ? troops()[0].key : null;
    zoom = isNarrow() ? 3 : 1;
    PAD = padOf();
  }
  /* L'ordre des troupes d'un camp suit leur position latérale (haut → bas) :
     c'est lui que le lien et le rendu 3D utilisent (couloirs). */
  const sortSide = (side) => rekey(() => { const z = new Map(draft[side].map((t) => [t, zpos[keyOf(side, t)]])); draft[side].sort((a, b) => z.get(a) - z.get(b)); });
  function nearestEnemy(side, x) {
    let best = null;
    for (const t of draft[side === "A" ? "B" : "A"]) { const ex = effX(side === "A" ? "B" : "A", t, G), d = Math.abs(ex - x); if (!best || d < best.d) best = { t, d, ex }; }
    return best;
  }
  const rangeM = (id) => { const b = ENGINE.rangeBandV4(UNIT[id]); return { max: b.max / 1000, role: b.role }; };
  /* m30 : étape 3 EN PLEIN ÉCRAN (desktop) — le terrain occupe toute la
     fenêtre (plus de défilement de page ni de cadre), titre + outils en
     surimpression flottante en haut à gauche, fil d'étapes et barre de
     navigation en pastilles flottantes. Le panneau « Troupe sélectionnée »
     glisse depuis la droite dès qu'une troupe est choisie (fermable) ; la
     vue se recadre alors à sa gauche : il ne masque jamais le terrain au
     zoom ×1. En étroit (≤ 720 px) : mise en page d'avant (une colonne). */
  let hintOpen = false;
  function view3() {
    const e2 = checkArmies(draft);
    if (e2) return q("Votre terrain", "Placez chaque troupe dans sa zone et choisissez sa formation.") + alertHtml(`L'étape 2 est à corriger : ${e2.msg}`, 2);
    const e3 = checkTerrain(draft);
    return `<div class="w-lay w-fs3in">
      <div class="w-stage">
        <div class="w-hud" data-w-hud>
          ${q("Votre terrain", "Placez chaque troupe dans sa zone et choisissez sa formation. Deux troupes ne peuvent pas se chevaucher.")}
          ${e3 ? alertHtml(e3.msg) : ""}
          <div class="w-tools">
            <button type="button" class="w-btn sm" data-w-auto>Placement auto</button>
            <label class="w-switch snap"><input type="checkbox" data-w-snap> Aimanter tous les 5 m</label>
            <span class="w-zoom" role="group" aria-label="Zoom du terrain"><button type="button" data-w-zm aria-label="Dézoomer">−</button><span data-w-zv aria-live="polite">×1</span><button type="button" data-w-zp aria-label="Zoomer">+</button></span>
            <button type="button" class="w-btn sm w-helpbtn" data-w-help aria-expanded="${hintOpen}" aria-controls="w-hint">? Aide</button>
          </div>
          <p class="w-live w-muted" data-w-live aria-live="polite"></p>
          <p class="hint" id="w-hint" data-w-hint${hintOpen ? "" : " hidden"}>Glisser une troupe : déplacer · glisser le terrain ou molette : se déplacer, zoomer · <kbd>←</kbd><kbd>→</kbd> avancer / reculer · <kbd>↑</kbd><kbd>↓</kbd> décaler · <kbd>Maj</kbd> : ×5 · clic sur une troupe : sa fiche à droite</p>
        </div>
        <div class="w-vp" data-w-vp><div class="w-field" data-w-field role="application" aria-roledescription="terrain" aria-label="Terrain vu de dessus, ${fmtN(G)} mètres entre les deux lignes de départ. Zone bleue à gauche, zone rouge à droite." aria-describedby="w-kbdhelp"></div></div>
        <p class="w-sr" id="w-kbdhelp">Tabulation pour choisir une troupe. Flèches gauche et droite : avancer ou reculer d'un mètre, avec Maj : de cinq. Flèches haut et bas : décaler sur le côté.</p>
      </div>
      <aside class="w-side w-panel" data-w-side aria-label="Troupe sélectionnée">
        <button type="button" class="w-ico-btn w-sclose" data-w-sclose aria-label="Fermer le panneau de la troupe">✕</button>
        <div data-w-selbox></div>
        <div class="w-pad" role="group" aria-label="Déplacer la troupe">
          <button type="button" class="up" data-mv="0,-2" aria-label="Décaler vers le haut">↑</button><button type="button" class="lf" data-mv="-2,0" aria-label="Vers la gauche">←</button>
          <button type="button" class="dn" data-mv="0,2" aria-label="Décaler vers le bas">↓</button><button type="button" class="rt" data-mv="2,0" aria-label="Vers la droite">→</button>
        </div>
        <div data-w-formbox></div>
        <div><h2 style="margin-bottom:6px">Toutes les troupes</h2><ul class="w-tl" data-w-tl></ul></div>
        <p class="w-note">${ENGINE_PLACES ? "Le moteur part de ces positions et applique ces formations." : "Aperçu : le moteur de cette page ne lit pas encore positions ni formations. Ils sont gardés dans le lien ; la bataille partira du placement auto tant que le nouveau moteur n'est pas intégré."}</p>
      </aside></div>`;
  }
  /* Plein écran actif (étape 3 valide, fenêtre large) ? */
  const fs3 = () => step === 3 && compose.classList.contains("w-fs3") && !isNarrow();
  /* Panneau droit : ouvert ⇔ une troupe est sélectionnée. Changer d'état
     recadre la vue (layout) ; jamais pendant un glisser (la troupe sautait
     sous le curseur) : la synchro reprend au lâcher. */
  let sideWasOpen = null;
  function syncSide() {
    const open = !!(sel && troopOf(sel));
    compose.classList.toggle("w-side-open", open);
    const side = $c("[data-w-side]"); if (side) side.setAttribute("aria-hidden", String(!open && fs3()));
    if (sideWasOpen === open) return false;
    sideWasOpen = open;
    return true;
  }
  /* Marges internes de la vue plein écran : sous la surimpression du haut,
     au-dessus de la barre du bas, à gauche du panneau ouvert. */
  function fsPads() {
    const hud = $c("[data-w-hud]"), nav = $c(".w-nav"), side = $c("[data-w-side]");
    const top = hud ? Math.ceil(hud.getBoundingClientRect().bottom) + 12 : 80;
    const navTop = nav ? nav.getBoundingClientRect().top : innerHeight - 70;
    const bottom = Math.max(12, Math.ceil(innerHeight - navTop) + 12);
    /* largeur fixe + marge (le panneau peut être en pleine glissade) */
    const right = compose.classList.contains("w-side-open") && side ? side.offsetWidth + 24 : 12;
    return { top, bottom, right, left: 12 };
  }
  const px = (x) => (x + PAD) * kpx, pz = (z) => z * kpx;
  function mount3() {
    if (checkArmies(draft)) return;
    const field = $c("[data-w-field]");
    $c("[data-w-snap]").checked = !!mount3.snap;
    $c("[data-w-snap]").onchange = (e) => { mount3.snap = e.target.checked; };
    $c("[data-w-auto]").onclick = () => {
      for (const s of SIDES) { draft[s] = ENGINE.autoPlacement(draft[s], roleOfUnit); for (const t of draft[s]) t.x = null; packLanes(s); }
      draw(); say("Placement automatique appliqué aux deux armées : chaque armée part de sa ligne de départ.");
      renderSteps(); renderNav(); refreshErr();
    };
    /* Boutons : palier suivant / précédent, ancrés au centre de la vue. */
    const vpEl = $c("[data-w-vp]");
    const midOf = () => { const r = vpEl.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    $c("[data-w-zp]").onclick = () => zoomAt(ZS.find((z) => z > zoom + 0.01) ?? ZMAX, ...midOf());
    $c("[data-w-zm]").onclick = () => zoomAt([...ZS].reverse().find((z) => z < zoom - 0.01) ?? ZMIN, ...midOf());
    /* Molette / pincer : zoom continu sous le curseur (le point du terrain
       visé reste sous la souris). */
    vpEl.addEventListener("wheel", (e) => {
      if (drag) return;
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(zoom * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
    }, { passive: false });
    vpEl.addEventListener("scroll", () => { if (!drag) ruler(); }, { passive: true }); // l'étiquette de distance suit la vue
    wireField(field);
    layout(); center();
    say(isNarrow() ? "Touchez une troupe pour voir sa fiche ; glissez-la pour la déplacer." : "Cliquez une troupe pour ouvrir sa fiche à droite ; glissez-la pour la déplacer.");
  }
  /* Zoom ancré : le mètre (x, z) sous (cx, cy) écran reste sous (cx, cy). */
  function zoomAt(z, cx, cy) {
    const vp = $c("[data-w-vp]"), field = $c("[data-w-field]"); if (!vp || !field) return;
    z = Math.min(ZMAX, Math.max(ZMIN, Math.round(z * 100) / 100));
    if (Math.abs(z - zoom) < 0.005) return;
    const r = field.getBoundingClientRect(), mx = (cx - r.left) / kpx - PAD, mz = (cy - r.top) / kpx;
    zoom = z; layout();
    const r2 = field.getBoundingClientRect();
    vp.scrollLeft += (mx + PAD) * kpx - (cx - r2.left);
    vp.scrollTop += mz * kpx - (cy - r2.top);
  }
  function layout() {
    const field = $c("[data-w-field]"), vp = $c("[data-w-vp]"); if (!field) return;
    syncSide();
    if (fs3() && vp) {
      /* Plein écran : à ×1 le terrain ENTIER tient dans la zone libre (entre
         la surimpression du haut, la barre du bas et le panneau), centré. */
      const m = fsPads();
      vp.style.padding = `${m.top}px ${m.right}px ${m.bottom}px ${m.left}px`;
      const aw = Math.max(120, innerWidth - m.left - m.right), ah = Math.max(80, innerHeight - m.top - m.bottom);
      kpx = Math.max(0.5, Math.min(aw / (G + 2 * PAD), ah / LAT)) * zoom;
      field.style.width = (G + 2 * PAD) * kpx + "px";
    } else {
      if (vp) vp.style.padding = "";
      field.style.width = zoom * 100 + "%";
      kpx = field.clientWidth / (G + 2 * PAD);
    }
    field.style.height = pz(LAT) + "px";
    field.style.setProperty("--g10", 10 * kpx + "px");
    field.style.setProperty("--gx", (PAD * kpx) % (10 * kpx) + "px");
    const zv = $c("[data-w-zv]"); if (zv) zv.textContent = "×" + fmtN(zoom);
    draw();
  }
  function center() {
    const vp = $c("[data-w-vp]"); if (!vp) return;
    const x = troopOf(sel);
    if (isNarrow() && x) { const b = boxOf(x.side, x.t); vp.scrollLeft = px(b.x) - vp.clientWidth / 2; vp.scrollTop = pz(b.z) - vp.clientHeight / 2; }
    else { vp.scrollLeft = (vp.scrollWidth - vp.clientWidth) / 2; vp.scrollTop = 0; }
  }
  function draw() {
    const field = $c("[data-w-field]"); if (!field) return;
    const [, aHi] = zoneOf("A", G), [bLo] = zoneOf("B", G);
    let h = `<div class="w-back" style="left:0;width:${px(0)}px"></div><div class="w-back" style="left:${px(G)}px;width:${PAD * kpx}px"></div>
      <div class="w-zone A" style="left:${px(0)}px;width:${px(aHi) - px(0)}px"><span>Déploiement bleu</span></div>
      <div class="w-zone B" style="left:${px(bLo)}px;width:${px(G) - px(bLo)}px"><span>Déploiement rouge</span></div>
      <span class="w-nml" style="left:${px(G / 2)}px;top:${pz(LAT) - 26}px">No man's land${tipB("La bande centrale entre les deux zones : personne ne s'y déploie, c'est là que les armées se rencontrent.", "no man's land")}</span>`;
    for (const x of troops()) {
      const b = boxOf(x.side, x.t), d = b.d, F = formOf(x.t), isSel = x.key === sel;
      const ne = nearestEnemy(x.side, b.x);
      const w = Math.max(6, d.D * kpx), hh = Math.max(6, d.W * kpx);
      h += `<button type="button" class="w-troop ${x.side}${isSel ? " sel" : ""}" data-key="${x.key}" style="left:${px(b.x)}px;top:${pz(b.z)}px;width:${w}px;height:${hh}px;--dx:${w / d.ranks}px;--dz:${hh / d.front}px"
        aria-pressed="${isSel}" aria-label="${esc(tName(x.side, x.t))}, ${SIDE[x.side].nom.toLowerCase()}, ${x.t.count} soldats, ${esc(F.nom)}, ${x.t.x == null ? "placement auto" : "à " + x.t.x + " mètres du bord bleu"}${ne ? ", à " + Math.round(ne.d) + " mètres de l'ennemi le plus proche" : ""}"></button>`;
      const lx = x.side === "A" ? `left:${px(b.x) + w / 2 + (isSel ? 10 : 6)}px` : `right:${field.clientWidth - px(b.x) + w / 2 + (isSel ? 10 : 6)}px`;
      h += `<span class="w-flbl${isSel ? " sel" : ""}" style="top:${pz(b.z)}px;${lx}" aria-hidden="true">${esc(tName(x.side, x.t))} ${x.t.count}</span>`;
    }
    h += `<div class="w-ruler" data-w-ruler hidden></div><span class="w-dist" data-w-dist hidden></span>`;
    field.innerHTML = h;
    ruler();
    side3();
    /* Ouverture / fermeture du panneau → recadrage (hors glisser). */
    if (!drag && fs3() && syncSide()) layout();
    else if (!fs3()) syncSide();
  }
  /* Règle de distance (ambre = curseur de distance, jamais un camp) :
     troupe glissée, survolée, sinon sélectionnée → ennemi le plus proche. */
  function ruler(cand) {
    const r = $c("[data-w-ruler]"), lab = $c("[data-w-dist]"); if (!r) return;
    const key = drag ? drag.key : hover || sel, x = key && troopOf(key);
    if (!x) { r.hidden = lab.hidden = true; return; }
    const b = boxOf(x.side, x.t, cand), ne = nearestEnemy(x.side, b.x);
    if (!ne) { r.hidden = lab.hidden = true; return; }
    const x0 = Math.min(b.x, ne.ex), x1 = Math.max(b.x, ne.ex);
    r.hidden = lab.hidden = false;
    r.style.cssText = `left:${px(x0)}px;width:${(x1 - x0) * kpx}px;top:${pz(b.z)}px`;
    lab.dataset.ax = px((x0 + x1) / 2); lab.dataset.ay = pz(b.z - b.d.W / 2);
    distText(`${Math.round(ne.d)} m → ${tName(x.side === "A" ? "B" : "A", ne.t)}`);
  }
  /* Étiquette de distance : texte puis ancrage borné à la partie VISIBLE du
     terrain (vue défilée, écran étroit) — le milieu de la règle peut tomber
     hors champ sur mobile ; l'étiquette glisse alors le long du bord. */
  function distText(txt) {
    const lab = $c("[data-w-dist]"), vp = $c("[data-w-vp]"), field = $c("[data-w-field]"); if (!lab) return;
    lab.textContent = txt;
    let ax = +lab.dataset.ax, ay = +lab.dataset.ay;
    if (vp && field && !lab.hidden) {
      const M = 4, w = lab.offsetWidth, h = lab.offsetHeight, fr = field.getBoundingClientRect(), vr = vp.getBoundingClientRect();
      const visL = Math.max(vr.left + vp.clientLeft, 0) - fr.left, visR = Math.min(vr.left + vp.clientLeft + vp.clientWidth, document.documentElement.clientWidth) - fr.left;
      const visT = vr.top + vp.clientTop - fr.top;
      ax = Math.max(visL + M + w / 2, Math.min(visR - M - w / 2, ax)); // translate(-50%) : ax = centre
      if (visR - visL < w + 2 * M) ax = visL + M + w / 2;
      ay = Math.max(visT + M + 1.3 * h, ay); // translate(-130%) : ay = bas + 0,3 h
    }
    lab.style.left = ax + "px"; lab.style.top = ay + "px";
  }
  function measHtml(x) {
    const b = boxOf(x.side, x.t), ne = nearestEnemy(x.side, b.x), rg = rangeM(x.t.id), shoot = rg.role === "shooter" || rg.role === "siege";
    const own = x.side === "A" ? b.x : G - b.x;
    return `<div class="w-meas" aria-live="polite"><span>${x.t.x == null ? "Placement auto : sur sa ligne de départ" : `À <b>${Math.round(own)} m</b> de sa ligne de départ`}</span>
      ${ne ? `<span>À <b>${Math.round(ne.d)} m</b> de l'ennemi le plus proche (${esc(tName(x.side === "A" ? "B" : "A", ne.t))})${tipB("Distance d'un centre de troupe à l'autre, le long de l'axe de la bataille : celle que le moteur compare à la portée.", "distance")}</span>` : ""}
      ${shoot && ne ? `<span>Portée ${Math.round(rg.max)} m : ${ne.d <= rg.max ? "<b>à portée de tir</b> dès le départ" : "hors de portée au départ"}</span>` : ""}</div>`;
  }
  function side3() {
    const x = troopOf(sel), box = $c("[data-w-selbox]"); if (!box) return;
    if (!x) { box.innerHTML = ""; $c("[data-w-formbox]").innerHTML = ""; }
    else {
      const d = dimsOf(x.t), fam = familyOfId(x.t.id), keys = ENGINE.FORMATIONS[fam], cur = formKeyOf(x.t), F = formOf(x.t);
      box.innerHTML = `<h2 style="margin-bottom:8px">Troupe sélectionnée</h2><div class="w-selhd">${ico(x.t.id, x.side)}<div><b>${esc(tName(x.side, x.t))}</b><br><span class="w-tag"><span class="w-dot ${x.side}"></span>${SIDE[x.side].nom}</span> <span class="w-muted" style="font-size:12px">${x.t.count} soldats · ${cost1(x.t.id) * x.t.count} pts</span></div></div>
        <p class="w-pos">Front ${d.front} × ${d.ranks} rang${d.ranks > 1 ? "s" : ""} · ${fmtN(d.W)} m de large, ${fmtN(d.D)} m de profondeur</p>${measHtml(x)}`;
      $c("[data-w-formbox]").innerHTML = `<fieldset class="w-forms"><legend><h2>Formation${tipB("La façon dont les soldats se rangent. Elle change ce que la troupe fait bien et ce qu'elle craint.", "formation")}</h2></legend>
        ${keys.map((k, i) => { const f = FORM[fam][k]; return `<label class="w-fo">${schem(f, x.side)}<span><input class="w-sr" type="radio" name="w-form" value="${k}" ${k === cur ? "checked" : ""}><span class="nm">${esc(f.nom)}</span>${i === 0 ? `<span class="df">par défaut</span>` : ""}</span></label>`; }).join("")}
        ${fam === "unformed" ? `<p class="w-muted" style="margin:0;font-size:11px">Aucune formation ne s'applique à cette troupe.</p>` : keys.length === 1 ? `<p class="w-muted" style="margin:0;font-size:11px">Une seule formation pour cette famille.</p>` : ""}</fieldset>
        <div class="w-what" aria-live="polite"><p>${esc(F.ph)}</p>${F.p ? `<ul><li class="p">${esc(F.p)}</li><li class="m">${esc(F.m)}</li></ul>` : ""}${F.ref ? `<span class="ref">Inspiré de : ${esc(F.ref)}</span>` : ""}</div>`;
    }
    const tl = $c("[data-w-tl]");
    if (tl) tl.innerHTML = troops().map((t) => `<li><button type="button" data-pick="${t.key}" aria-pressed="${t.key === sel}"><span class="w-dot ${t.side}"></span>${ico(t.t.id, t.side)}<span>${esc(tName(t.side, t.t))}</span><span class="x w-muted">${t.t.count}</span></button></li>`).join("");
  }
  const say = (m) => { const l = $c("[data-w-live]"); if (l) l.textContent = m; };
  function refreshErr() {
    const main = $c("[data-w-main]"), old = main.querySelector("[data-w-err]"), e = checkTerrain(draft);
    if (old) old.remove();
    if (e) main.querySelector(".w-q").insertAdjacentHTML("afterend", alertHtml(e.msg));
  }
  const refusal = (x, v) => v.why === "zone" ? `Refusé : les ${tName(x.side, x.t)} doivent rester dans la zone ${SIDE[x.side].court}.`
    : v.why === "bord" ? `Refusé : les ${tName(x.side, x.t)} sortiraient du terrain.`
    : `Refusé : les ${tName(x.side, x.t)} chevaucheraient les ${tName(v.o.side, v.o.t)}.`;
  function flash(x, v) {
    const e = $c(`.w-troop[data-key="${x.key}"]`);
    if (e) e.classList.add("bad");
    if (v.o) { const o = $c(`.w-troop[data-key="${v.o.key}"]`); if (o) o.classList.add("hit"); }
    setTimeout(() => $$c(".w-troop.bad,.w-troop.hit").forEach((q2) => q2.classList.remove("bad", "hit")), 700);
  }
  const snapX = (v) => (mount3.snap ? Math.round(v / 5) * 5 : Math.round(v));
  const snapZ = (v) => Math.round(v * 2) / 2;
  /* Applique un déplacement validé ; sinon refus en phrase + contour ambre. */
  function tryMove(x, cand, how) {
    const v = validate(x.side, x.t, cand);
    if (v) { draw(); flash(x, v); say(refusal(x, v)); focusTroop(x.key); return false; }
    if (cand.x !== undefined) x.t.x = cand.x;
    if (cand.formation !== undefined) x.t.formation = cand.formation;
    if (cand.z !== undefined) zpos[x.key] = cand.z;
    sortSide(x.side);
    x.key = keyOf(x.side, x.t); // doublons : la clé suit l'ordre (rekey)
    if (cand.formation !== undefined && padOf() !== PAD) { PAD = padOf(); layout(); } // profondeur changée → marge
    else draw();
    focusTroop(x.key);
    const ne = nearestEnemy(x.side, effX(x.side, x.t, G));
    say(`${tName(x.side, x.t)} : ${how}${ne ? ` · ${Math.round(ne.d)} m de l'ennemi le plus proche` : ""}.`);
    renderSteps(); renderNav(); refreshErr();
    return true;
  }
  /* Après un redessin, le focus revient à la troupe s'il était sur le terrain
     (l'élément focalisé vient d'être remplacé : document.body). */
  const focusTroop = (key) => {
    const e = $c(`.w-troop[data-key="${key}"]`), a = document.activeElement;
    if (e && (!a || a === document.body || $c("[data-w-field]").contains(a))) e.focus({ preventScroll: true });
  };
  function wireField(field) {
    /* Panoramique : glisser le terrain (hors troupe) fait défiler la vue
       quand elle déborde (zoom > 1 ou terrain plus haut que la vue). */
    let pan = null;
    const vp = $c("[data-w-vp]");
    field.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".w-troop") || e.button > 0 || e.pointerType === "touch") return; // tactile : défilement natif
      if (vp.scrollWidth <= vp.clientWidth && vp.scrollHeight <= vp.clientHeight) return;
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY, sl: vp.scrollLeft, st: vp.scrollTop };
      field.setPointerCapture(e.pointerId); field.classList.add("panning"); e.preventDefault();
    });
    field.addEventListener("pointermove", (e) => {
      if (!pan || e.pointerId !== pan.id) return;
      vp.scrollLeft = pan.sl - (e.clientX - pan.x); vp.scrollTop = pan.st - (e.clientY - pan.y);
    });
    const endPan = (e) => { if (pan && e.pointerId === pan.id) { pan = null; field.classList.remove("panning"); } };
    field.addEventListener("pointerup", endPan);
    field.addEventListener("pointercancel", endPan);
    /* Déplacement d'une troupe près d'un bord de la vue : la vue suit. */
    const edgePan = (e) => {
      const r = vp.getBoundingClientRect(), M = 36, sp = 14;
      const dx = e.clientX < r.left + M ? -sp : e.clientX > r.right - M ? sp : 0;
      const dy = e.clientY < r.top + M ? -sp : e.clientY > r.bottom - M ? sp : 0;
      if (dx) vp.scrollLeft += dx;
      if (dy) vp.scrollTop += dy;
    };
    field.addEventListener("pointerdown", (e) => {
      const el = e.target.closest(".w-troop"); if (!el) return;
      const x = troopOf(el.dataset.key); if (!x) return;
      if (sel !== x.key) { sel = x.key; draw(); }
      const r = field.getBoundingClientRect(), b = boxOf(x.side, x.t);
      drag = { key: x.key, x, startX: x.t.x, startZ: zpos[x.key], dx: (e.clientX - r.left) / kpx - PAD - b.x, dz: (e.clientY - r.top) / kpx - b.z, bx: b.x, cand: null, bad: null, id: e.pointerId };
      field.setPointerCapture(e.pointerId); e.preventDefault();
    });
    field.addEventListener("pointermove", (e) => {
      if (!drag) {
        const el = e.target.closest && e.target.closest(".w-troop"), k = el ? el.dataset.key : null;
        if (k !== hover) { hover = k; ruler(); }
        return;
      }
      if (e.pointerId !== drag.id) return;
      edgePan(e);
      const r = field.getBoundingClientRect(), mx = (e.clientX - r.left) / kpx - PAD - drag.dx, mz = (e.clientY - r.top) / kpx - drag.dz, x = drag.x;
      const nx = Math.abs(mx - drag.bx) >= 0.5 || x.t.x != null ? snapX(mx) : undefined;
      const cand = { z: snapZ(mz), ...(nx !== undefined ? { x: nx } : {}) };
      const v = validate(x.side, x.t, cand), b = boxOf(x.side, x.t, cand);
      const el = $c(`.w-troop[data-key="${x.key}"]`);
      el.classList.add("dragging"); el.style.left = px(b.x) + "px"; el.style.top = pz(b.z) + "px";
      $$c(".w-troop.hit").forEach((q2) => q2.classList.remove("hit"));
      el.classList.toggle("bad", !!v);
      if (v && v.o) { const o = $c(`.w-troop[data-key="${v.o.key}"]`); if (o) o.classList.add("hit"); }
      const lbl = $$c(".w-flbl").find((l) => l.previousElementSibling === el);
      if (lbl) { // l'étiquette suit la troupe (côté ennemi : à droite du bleu, à gauche du rouge)
        const half = el.offsetWidth / 2 + 10;
        lbl.style.top = pz(b.z) + "px";
        if (x.side === "A") lbl.style.left = px(b.x) + half + "px";
        else lbl.style.right = field.clientWidth - px(b.x) + half + "px";
      }
      drag.cand = cand; drag.bad = v;
      ruler(cand);
      if (v) distText(refusal(x, v).replace("Refusé : ", ""));
    });
    const end = (e) => {
      if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      const { x, cand, bad } = drag; drag = null;
      if (bad) { draw(); flash(x, bad); say(refusal(x, bad) + " Retour au point de départ."); }
      else if (cand) { tryMove(x, cand, cand.x !== undefined ? `à ${cand.x} m du bord bleu` : "décalés sur le côté"); }
      else draw();
      focusTroop(x.key);
    };
    field.addEventListener("pointerup", end);
    field.addEventListener("pointercancel", end);
    field.addEventListener("pointerleave", () => { if (!drag && hover) { hover = null; ruler(); } });
    field.addEventListener("keydown", (e) => {
      const el = e.target.closest(".w-troop"); if (!el) return;
      const x = troopOf(el.dataset.key), s = e.shiftKey ? 5 : 1;
      const mv = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
      if (!mv) return;
      e.preventDefault();
      sel = x.key;
      const ex = effX(x.side, x.t, G);
      if (mv[0]) tryMove(x, { x: Math.round(ex + mv[0]) }, `à ${Math.round(ex + mv[0])} m du bord bleu`);
      else tryMove(x, { z: zpos[x.key] + mv[1] }, "décalés sur le côté");
    });
    field.addEventListener("focusin", (e) => {
      const el = e.target.closest(".w-troop");
      if (el && sel !== el.dataset.key && !drag) { sel = el.dataset.key; draw(); const again = $c(`.w-troop[data-key="${sel}"]`); if (again) again.focus({ preventScroll: true }); }
    });
  }
  compose.addEventListener("click", (e) => {
    if (step !== 3) return;
    if (e.target.closest("[data-w-sclose]")) {
      /* focus sur le titre (pas sur la troupe : son focusin la resélectionnerait) */
      sel = null; hover = null; draw();
      const h = $c(".w-q h1"); if (h) h.focus({ preventScroll: true });
      say("Panneau fermé. Cliquez une troupe pour rouvrir sa fiche.");
      return;
    }
    const hb = e.target.closest("[data-w-help]");
    if (hb) {
      hintOpen = !hintOpen; hb.setAttribute("aria-expanded", String(hintOpen));
      const h = $c("[data-w-hint]"); if (h) h.hidden = !hintOpen;
      if (fs3()) layout();
      return;
    }
    const pick = e.target.closest("[data-pick]");
    if (pick) {
      sel = pick.dataset.pick; draw();
      const el = $c(`.w-troop[data-key="${sel}"]`); if (el) el.scrollIntoView({ block: "nearest", inline: "center", behavior: REDUCE() ? "auto" : "smooth" });
      const again = $c(`[data-pick="${sel}"]`); if (again) again.focus();
      return;
    }
    const mv = e.target.closest("[data-mv]");
    if (mv) {
      const x = troopOf(sel); if (!x) return;
      const [dx, dz] = mv.dataset.mv.split(",").map(Number);
      if (dx) { const nx = Math.round(effX(x.side, x.t, G) + dx); tryMove(x, { x: nx }, `à ${nx} m du bord bleu`); }
      else tryMove(x, { z: zpos[x.key] + dz }, "décalés sur le côté");
      mv.focus();
    }
  });
  compose.addEventListener("change", (e) => {
    if (step !== 3 || e.target.name !== "w-form") return;
    const x = troopOf(sel); if (!x) return;
    const fam = familyOfId(x.t.id), k = e.target.value, f = k === ENGINE.defaultFormation(fam) ? null : k, F = FORM[fam][k];
    const ok = tryMove(x, { formation: f }, `formation ${F.nom}`);
    if (!ok) { side3(); say(`Refusé : en ${F.nom}, les ${tName(x.side, x.t)} n'ont pas la place ici. Déplacez-les d'abord.`); }
    const r = $c(`input[name=w-form][value="${ok ? k : formKeyOf(x.t)}"]`); if (r) r.focus({ preventScroll: true });
  });
  window.addEventListener("resize", () => { if (!compose.hidden && step === 3) layout(); else if (!compose.hidden && step === 4) mount4(); });

  /* ═══ Étape 4 : Prêt ? ═══ */
  /* m30 : relooké — le terrain (mini-carte) en PLEIN ÉCRAN au-dessus d'un
     bandeau bas qui porte les deux tables d'armées, plus grandes et aérées
     (côte à côte, défilement horizontal si la fenêtre est étroite, vertical
     dans chaque table au-delà de sa hauteur). Le bouton Lancer reste en tête
     du bandeau, toujours visible. En étroit (≤ 720 px) : une colonne. */
  function view4() {
    const e = firstErr();
    const err = e ? alertHtml(e.msg, e.step) : "";
    const army = (s) => `<div class="w-rarmy ${s}"><div class="hd"><h3><span class="w-dot ${s}"></span>${SIDE[s].nom} <span class="w-ab">${s}</span></h3><span class="w-muted">${draft[s].length} troupe${draft[s].length > 1 ? "s" : ""} · ${men(draft[s])} soldats · coût <b style="color:var(--ink)">${cost(draft[s])}</b> / ${draft.budget ?? "∞"}</span></div>
      <div class="w-rscroll"><table><thead><tr><th scope="col">Troupe</th><th scope="col" class="n">Soldats</th><th scope="col" class="n co">Coût</th><th scope="col">Formation</th><th scope="col" class="n">Départ</th></tr></thead><tbody>
      ${draft[s].map((t) => `<tr><td><span class="w-rname">${ico(t.id, s)}<span><span class="nm">${esc(tName(s, t))}</span><span class="nat">${esc(nationOf(t.id) || "")}</span></span></span></td><td class="n">${t.count}</td><td class="n co">${cost1(t.id) * t.count}</td><td>${esc(formOf(t).nom)}</td><td class="n">${t.x == null ? "auto" : (s === "A" ? t.x : Math.round((G - t.x) * 10) / 10) + " m"}</td></tr>`).join("")}</tbody></table></div></div>`;
    const checks = e ? [] : [
      `Les deux armées respectent le budget${draft.budget ? ` (${draft.budget} points)` : " (budget libre)"}.`,
      ecart(draft),
      "Toutes les troupes sont placées dans leur zone, sans chevauchement.",
    ].filter(Boolean);
    /* Rappel des avertissements de taille de l'étape 2 (non bloquants). */
    const warns = SIDES.flatMap((s) => sizeWarns(s).map((w) => `<div class="w-alert w-soft" data-w-warn4="${s}"><span aria-hidden="true">⚠</span><span><b>${SIDE[s].nom}</b> : ${w.charAt(0).toLowerCase() + w.slice(1)}</span></div>`)).join("");
    return `<div class="w-hud w-hud4">${q("Prêt ?", "Un dernier coup d'œil avant de lancer la bataille. Vous pouvez revenir sur n'importe quelle étape.") + err + advHtml(false)}</div>
      <div class="w-lay4 w-fs4in"><section class="w-panel w-mapbox" aria-labelledby="w-hm"><h2 id="w-hm">Le terrain</h2><svg class="w-mini" data-w-mini role="img" preserveAspectRatio="xMidYMid meet"></svg>
        <div class="edit"><span class="w-muted" data-w-msum></span><button type="button" data-fix="3">Modifier le terrain</button></div></section>
      <section class="w-panel w-recap" aria-label="Récapitulatif des armées">
        <div class="w-rtop"><ul class="w-checks" aria-label="Vérifications">${checks.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
          <div class="w-cta"><button type="button" class="w-btn" data-c-copy>Copier le lien</button><button type="button" class="w-btn primary" data-c-launch${e ? ' aria-disabled="true"' : ""}>Lancer la bataille</button></div></div>
        ${warns}${ENGINE_PLACES ? "" : `<p class="w-note">Le moteur de cette page ne lit pas encore positions ni formations : elles partent dans le lien, la bataille utilisera le placement auto.</p>`}
        <div class="w-rband" tabindex="0" aria-label="Tables des deux armées (défilement horizontal)">${army("A")}${army("B")}</div></section></div>`;
  }
  function mount4() {
    const g = gapOf(draft);
    if (g !== null) G = g;
    if (troops().some((x) => zpos[x.key] === undefined)) { LAT = Math.max(60, Math.ceil(Math.max(packed("A"), packed("B")) + 40)); for (const s of SIDES) packLanes(s); }
    const mini = $c("[data-w-mini]"); if (!mini) return;
    const W = G + 2 * PAD, sx = (x) => x + PAD;
    const [, aHi] = zoneOf("A", G), [bLo] = zoneOf("B", G);
    /* quadrillage 10 m (comme le terrain de l'étape 3) */
    let grid = "";
    for (let x = 0; x <= G; x += 10) grid += `<line x1="${sx(x)}" y1="0" x2="${sx(x)}" y2="${LAT}"/>`;
    for (let z = 10; z < LAT; z += 10) grid += `<line x1="0" y1="${z}" x2="${W}" y2="${z}"/>`;
    let s = `<rect width="${W}" height="${LAT}" fill="var(--s0b)"/><g stroke="var(--l1)" stroke-width=".25">${grid}</g><rect x="${sx(0)}" width="${aHi}" height="${LAT}" fill="var(--blue)" fill-opacity=".14"/><rect x="${sx(bLo)}" width="${G - bLo}" height="${LAT}" fill="var(--red)" fill-opacity=".13"/>
      <line x1="${sx(aHi)}" y1="0" x2="${sx(aHi)}" y2="${LAT}" stroke="var(--blue)" stroke-opacity=".6" stroke-dasharray="2 2" stroke-width=".5"/><line x1="${sx(bLo)}" y1="0" x2="${sx(bLo)}" y2="${LAT}" stroke="var(--red)" stroke-opacity=".6" stroke-dasharray="2 2" stroke-width=".5"/>`;
    for (const x of troops()) {
      const b = boxOf(x.side, x.t), c = x.side === "A" ? "blue" : "red";
      s += `<rect x="${sx(b.x0)}" y="${b.z0}" width="${b.d.D}" height="${b.d.W}" fill="var(--${c})" fill-opacity=".7" stroke="var(--${c}L)" stroke-width=".5"/>`;
    }
    mini.setAttribute("viewBox", `0 0 ${W} ${LAT}`);
    mini.innerHTML = s;
    /* Étiquettes à ~12 px À L'ÉCRAN quelle que soit l'échelle de la carte
       (plein écran : la carte s'adapte à la place libre). */
    const mr = mini.getBoundingClientRect(), sc = Math.min(mr.width / W, mr.height / LAT) || 4;
    const fs = isNarrow() ? Math.max(3.5, W / 70) : Math.max(2.5, Math.min(14, 12 / sc)); // étroit : taille d'avant (pas de chevauchement)
    s = "";
    for (const x of troops()) {
      const b = boxOf(x.side, x.t);
      s += `<text x="${x.side === "A" ? sx(b.x1) + 2 : sx(b.x0) - 2}" y="${b.z + fs / 3}" font-size="${fs}" text-anchor="${x.side === "A" ? "start" : "end"}" fill="var(--ink2)" font-family="var(--mono)">${esc(tName(x.side, x.t))} <tspan fill="var(--ink3)">${x.t.count}</tspan></text>`;
    }
    mini.insertAdjacentHTML("beforeend", s);
    mini.setAttribute("aria-label", "Mini-carte du déploiement : " + SIDES.map((sd) => SIDE[sd].nom + " : " + draft[sd].map((t) => tName(sd, t)).join(", ")).join(" ; "));
    $c("[data-w-msum]").textContent = `${fmtN(G)} m entre les lignes de départ · ${draft.A.length + draft.B.length} troupes`;
  }

  /* ── Toast ── */
  let tt;
  function toast(m) { const t = $c("[data-w-toast]"); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 2600); }

  /* ── Lancer / copier (étape 4) ── */
  copyLink = async (hash, out) => {
    const url = shareUrl(hash);
    try { await navigator.clipboard.writeText(url); out.textContent = "Lien copié."; }
    catch { out.textContent = url; }
    setTimeout(() => { if (out.textContent === "Lien copié.") out.textContent = ""; }, 2500);
  };
  compose.addEventListener("click", async (e) => {
    if (e.target.closest("[data-c-copy]")) {
      const er = firstErr(); if (er) { goTo(er.step); return; }
      const url = shareUrl(ENGINE.encodeLab(draft));
      try { await navigator.clipboard.writeText(url); toast("Lien copié : il rejoue exactement cette bataille."); }
      catch { toast("Copie impossible ici : " + url); }
      return;
    }
    const go = e.target.closest("[data-c-launch]");
    if (!go) return;
    const er = firstErr();
    if (er) { if (step !== er.step) goTo(er.step); showStepErr(); return; }
    const h = ENGINE.encodeLab(draft);
    if (h === CURRENT_HASH) { // même bataille, même placement : on rejoue sans recharger
      closeCompose(false);
      reportDismissed = false; select(null);
      paused = false; syncPauseBtn(); seek(0);
      return;
    }
    go.textContent = "Simulation…";
    location.hash = h.slice(1); // → hashchange → rechargement (re-simulation dans la page)
  });

  /* ── Ouverture / fermeture + piège du focus ── */
  openCompose = (lab, why) => {
    draft = cloneLab(lab || PLACEMENT);
    zpos = {};
    presetSel = null;
    step = 1; reached = 4; // composition existante complète : retour libre sur toutes les étapes valides
    if (checkArmies(draft)) reached = 2;
    lastFocus = document.activeElement;
    resumeAfter = !paused && simT < TOTAL;
    paused = true; syncPauseBtn();
    compose.hidden = false;
    document.body.classList.add("lab-composing");
    const al = $c("[data-c-alert]");
    al.hidden = !why;
    al.textContent = why ? "Lien de partage non lu : " + why + ". La grande bataille par défaut est chargée à la place." : "";
    render();
    compose.scrollTop = 0;
    $c(".w-q h1").focus({ preventScroll: true });
  };
  closeCompose = (resume) => {
    closeDrawer();
    compose.hidden = true;
    document.body.classList.remove("lab-composing");
    if (resume && resumeAfter) { paused = false; syncPauseBtn(); }
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  };
  $c("[data-c-close]").addEventListener("click", () => closeCompose(true));
  compose.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && closeTips()) { e.stopPropagation(); return; }
    if (e.key === "Escape" && fs3() && sel && drawer.hidden) { e.stopPropagation(); const b = $c("[data-w-sclose]"); if (b) b.click(); return; }
    if (e.key !== "Tab" || !drawer.hidden) return;
    const f = $$c("button:not([disabled]),input:not([disabled]),summary,[tabindex='0'],a[href]").filter((x) => x.offsetParent && !drawer.contains(x));
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { f.at(-1).focus(); e.preventDefault(); }
    else if (!e.shiftKey && document.activeElement === f.at(-1)) { f[0].focus(); e.preventDefault(); }
  });
  /* Sonde de vérification (tests d'interaction). */
  window.__compose = {
    step: () => step, reached: () => reached, g: () => G, lat: () => LAT,
    draft: () => JSON.parse(JSON.stringify(draft)), zpos: () => ({ ...zpos }),
    hash: () => ENGINE.encodeLab(draft), enginePlaces: ENGINE_PLACES, kpx: () => kpx, get pad() { return PAD; }, zoom: () => zoom,
    box: (key) => { const x = troopOf(key); return x ? boxOf(x.side, x.t) : null; },
    goTo,
  };
}
