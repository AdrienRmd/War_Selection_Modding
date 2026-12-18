/* compose/details/infanterie.js — m31 — PETITS DÉTAILS des types inf.*
   Fragment de script : une instruction DIO.details({...}). Chaque fonction
   (o, K, v) AJOUTE des pièces au modèle v4 (repère SOLDAT : sol y = 0,
   regard +x, z = largeur ; bras droit z = +0,36, gauche z = −0,36), dans
   les SLOTS existants uniquement (0 matériau ; LOD : rien au loin).
   Règle : ce qui tient à l'arme va dans w* (tombe avec l'arme), le reste
   (sangles, besaces, plumets) suit le corps. Pièces ≥ 4 cm, contrastées
   (bone / steel / camp) : lisibles en gros plan, ignorées au loin (LOD). */
DIO.details((() => {
  const PI = Math.PI;
  /* Ceinturon (y = taille). */
  const belt = (o, K, slot = "dark", y = 0.66, k = 1) => o[slot].push(K.box(0.36 * k, 0.07, 0.56 * k, 0, y, 0));
  /* Baudrier en écharpe, devant + dos (side = +1 : épaule gauche → hanche droite). */
  const strap = (o, K, slot = "hide", side = 1, k = 1) => {
    for (const x of [0.178 * k, -0.178 * k]) o[slot].push(K.box(0.02, 1.02, 0.07, x, 1.1, 0, side * 0.52, 0, 0));
  };
  /* Épée au fourreau sur la hanche gauche (fourreau sombre + garde d'acier). */
  const scabbard = (o, K, z = -0.33) => {
    o.dark.push(K.box(0.62, 0.05, 0.06, -0.12, 0.64, z, 0, 0, 0.35));
    o.steel.push(K.box(0.04, 0.04, 0.2, 0.17, 0.75, z), K.box(0.13, 0.04, 0.04, 0.24, 0.78, z, 0, 0, 0.35));
  };
  /* Plume (penchée vers l'arrière ; rz > 0 = sommet vers −x). */
  const plume = (o, K, x, y, z, len = 0.42, rz = 0.6, slot = "bone") => o[slot].push(K.cyl(0.015, 0.055, len, x, y, z, 0, 0, rz, 4));
  /* Besace sur la hanche gauche, sangle en écharpe. */
  const satchel = (o, K) => { o.hide.push(K.box(0.26, 0.24, 0.09, -0.05, 0.76, -0.32)); strap(o, K, "hide", -1); };
  /* Paquetage : sac + couverture roulée + gourde. */
  const pack = (o, K, small = false) => {
    o.hide.push(K.box(0.16, small ? 0.3 : 0.42, 0.42, -0.26, small ? 1.24 : 1.18, 0));
    if (!small) o.bone.push(K.cyl(0.08, 0.08, 0.5, -0.27, 1.46, 0, PI / 2, 0, 0, 6));
    o.dark.push(K.cyl(0.08, 0.08, 0.06, -0.12, 0.74, 0.31, PI / 2, 0, 0, 8));
  };
  /* Croix d'insigne sur un bouclier rond (axe z, face extérieure en zf). */
  const roundCross = (o, K, r, x, y, zf) => o.bone.push(K.box(0.07, r * 1.7, 0.02, x, y, zf), K.box(r * 1.7, 0.07, 0.02, x, y, zf));
  /* Empennages au sommet d'un carquois (cx, cy, cz). */
  const fletch = (o, K, cx, cy, cz, rx = 0.3) => {
    for (const [dx, dz] of [[-0.035, 0.02], [0.035, -0.015], [0, 0.05]]) o.bone.push(K.box(0.04, 0.16, 0.035, cx + dx, cy, cz + dz, rx, 0, 0));
  };

  return {
    family: "infanterie",
    details: {
      "inf.stone"(o, K) { // collier de dents + plume dans les cheveux
        o.bone.push(K.box(0.04, 0.05, 0.5, 0.18, 1.48, 0));
        for (const z of [-0.12, 0, 0.12]) o.bone.push(K.cone(0.03, 0.1, 0.2, 1.4, z, PI, 0, 0));
        plume(o, K, -0.1, 2.1, 0.08, 0.36, 0.4);
      },
      "inf.sword"(o, K, v) { // ceinturon, insigne de bouclier, fourreau
        belt(o, K);
        if (v === "hache") { o.hide.push(K.box(0.2, 0.22, 0.08, -0.1, 0.78, -0.32)); return; }
        if (v === "scutum") o.bone.push(K.box(0.02, 0.8, 0.07, 0.345, 1.05, -0.42), K.box(0.02, 0.07, 0.5, 0.345, 1.05, -0.42));
        else roundCross(o, K, 0.4, 0.26, 1.15, -0.455);
        scabbard(o, K, 0.33);
      },
      "inf.spear"(o, K, v) { // insigne de bouclier, crête de casque, ceinturon + épée, talon de lance
        const r = v === "lourd" ? 0.46 : 0.36;
        roundCross(o, K, r, 0.26, 1.18, -0.445);
        belt(o, K);
        scabbard(o, K, 0.33);
        if (v !== "azap") o.camp.push(K.box(0.34, 0.1, 0.05, -0.03, 2.15, 0, 0, 0, 0.2));
        o.wsteel.push(K.cone(0.045, 0.18, 0.09, 0.08, 0.36, PI, 0, -0.14));
      },
      "inf.ashigaru"(o, K) { // dō sombre (plastron), katana au côté, sangles du sashimono
        o.dark.push(K.box(0.04, 0.5, 0.44, 0.18, 1.22, 0));
        belt(o, K, "camp", 0.66);
        scabbard(o, K);
        o.hide.push(K.box(0.03, 0.9, 0.06, -0.18, 1.15, 0.12), K.box(0.03, 0.9, 0.06, -0.18, 1.15, -0.12));
      },
      "inf.samurai"(o, K) { // sashimono (hampe + bannière de camp), daishō
        o.wood.push(K.cyl(0.02, 0.02, 1.2, -0.28, 2.05, 0, 0, 0, 0, 4));
        o.camp.push(K.box(0.03, 0.55, 0.32, -0.3, 2.35, 0));
        scabbard(o, K);
        o.dark.push(K.box(0.42, 0.045, 0.05, -0.08, 0.72, -0.28, 0, 0, 0.3));
      },
      "inf.pike"(o, K) { // plumet blanc, crête de morion, plastron + tassettes, épée, attelles de pique
        plume(o, K, -0.12, 2.14, 0);
        o.steel.push(K.box(0.34, 0.1, 0.03, 0, 2.04, 0));
        o.steel.push(K.box(0.04, 0.44, 0.38, 0.185, 1.28, 0), K.box(0.05, 0.2, 0.46, 0.17, 0.8, 0));
        scabbard(o, K);
        const a = 0.55, P = (d) => [0.15 + Math.sin(a) * d, 1.15 + Math.cos(a) * d, 0.36];
        K.rod(o.wsteel, ...P(2.7), ...P(3.14), 0.065);
      },
      "inf.halberd"(o, K) { // plume au chapeau, fourreau, attelles de fer
        plume(o, K, -0.1, 2.2, 0.05, 0.4, 0.5);
        belt(o, K);
        scabbard(o, K);
        K.rod(o.wsteel, 0.22, 2.0, 0.36, 0.22, 2.25, 0.36, 0.06);
      },
      "inf.shock"(o, K, v) { // dague, 2e plume de camp, crevés aux manches (bandes claires)
        belt(o, K);
        o.wsteel.push(K.box(0.3, 0.04, 0.04, 0.02, 0.7, 0.32, 0, 0, -0.3));
        for (const z of [0.36, -0.36]) o.bone.push(K.box(0.31, 0.05, 0.31, 0.05, 1.2, z));
        if (v !== "masse") plume(o, K, -0.14, 2.12, -0.1, 0.4, 0.75, "camp");
      },
      "inf.janissary"(o, K) { // ceinture-écharpe de camp, poire à poudre, bandoulière, plume de börk
        belt(o, K, "camp", 0.7, 1.04);
        strap(o, K, "hide", 1);
        o.bone.push(K.cone(0.06, 0.24, 0.12, 0.76, 0.3, 0, 0, 2.4));
        plume(o, K, -0.05, 2.5, 0, 0.36, 0.3);
      },
      "inf.archer"(o, K, v) { // empennages, flèche encochée, brassard, ceinturon + couteau, plume
        fletch(o, K, -0.24, 1.66, 0.2);
        o.wwood.push(K.box(0.82, 0.025, 0.025, 0.22, 1.3, 0.34));
        o.hide.push(K.box(0.12, 0.2, 0.23, 0.08, 0.98, -0.36));
        belt(o, K);
        o.steel.push(K.box(0.2, 0.04, 0.04, 0.12, 0.62, 0.3, 0, 0, -0.4));
        strap(o, K, "hide", 1);
        if (v !== "lourd" && v !== "yumi") plume(o, K, -0.1, 2.08, 0.05, 0.32, 0.9);
      },
      "inf.longbow"(o, K) { // empennages, flèches plantées devant, plume, coutelas
        fletch(o, K, -0.24, 1.74, 0.22);
        for (const [x, z, r] of [[0.55, -0.05, 0.15], [0.62, 0.08, -0.1], [0.5, 0.18, 0.2], [0.68, -0.16, -0.18]]) {
          o.wwood.push(K.cyl(0.018, 0.018, 0.8, x, 0.4, z, r, 0, -0.12, 4));
          o.bone.push(K.box(0.03, 0.12, 0.05, x - 0.05, 0.77, z + r * 0.38));
        }
        plume(o, K, -0.12, 2.06, 0.06, 0.36, 1.0);
        belt(o, K);
        scabbard(o, K);
      },
      "inf.crossbow"(o, K) { // étui à carreaux + empennages, cranequin, insigne du pavois
        o.hide.push(K.box(0.12, 0.34, 0.2, -0.08, 0.86, 0.33));
        fletch(o, K, -0.08, 1.08, 0.33, 0);
        belt(o, K);
        o.steel.push(K.cyl(0.07, 0.07, 0.08, 0.1, 0.62, -0.31, PI / 2, 0, 0, 8));
        o.bone.push(K.box(0.02, 0.56, 0.1, -0.36, 1.27, 0, 0, 0, 0.15), K.box(0.02, 0.1, 0.4, -0.355, 1.36, 0, 0, 0, 0.15));
      },
      "inf.musket"(o, K, v) { // bandoulière des « douze apôtres », poire à poudre, plume, épée
        strap(o, K, "dark", 1, v === "strelets" ? 1.02 : 1);
        for (let i = 0; i < 5; i++) {
          const t = -0.32 + i * 0.16;
          o.bone.push(K.cyl(0.035, 0.035, 0.13, 0.2, 1.08 + t * Math.cos(0.52) - 0.08, t * Math.sin(0.52), 0, 0, 0, 5));
        }
        o.bone.push(K.cone(0.06, 0.24, -0.08, 0.72, 0.31, 0, 0, 2.3));
        belt(o, K);
        scabbard(o, K);
        if (!v) plume(o, K, -0.12, 2.1, 0.12, 0.42, 1.0);
      },
      "inf.grenadier"(o, K) { // buffleteries blanches croisées, ceinturon blanc, sabre-briquet
        strap(o, K, "bone", 1); strap(o, K, "bone", -1);
        belt(o, K, "bone");
        scabbard(o, K);
      },
      "inf.melee5"(o, K, v) { // paquetage + gourde, ceinturon à cartouchières
        if (v === "sikh") { belt(o, K, "camp", 0.7); return; }
        pack(o, K, v === "milice");
        belt(o, K);
        for (const z of [-0.14, 0.14]) o.dark.push(K.box(0.08, 0.12, 0.12, 0.2, 0.7, z));
      },
      "inf.rifle"(o, K) { // paquetage + couverture + gourde, pelle-bêche, cartouchières de ceinture
        pack(o, K);
        belt(o, K);
        for (const z of [-0.14, 0.14]) o.dark.push(K.box(0.08, 0.12, 0.12, 0.2, 0.7, z));
        o.steel.push(K.box(0.04, 0.26, 0.18, -0.2, 0.72, -0.28));
        o.wood.push(K.box(0.03, 0.3, 0.04, -0.2, 0.95, -0.28));
      },
      "inf.smg"(o, K) { // chargeurs au ceinturon, petit sac
        belt(o, K);
        for (const z of [-0.16, 0, 0.16]) o.dark.push(K.box(0.07, 0.18, 0.08, 0.21, 0.74, z));
        pack(o, K, true);
      },
      "inf.mg"(o, K, v) { // sacs de sable devant la pièce ; bande de cartouches (léger)
        if (v === "leger") { o.wsteel.push(K.box(0.3, 0.04, 0.1, 0.35, 0.3, 0.3, 0.4, 0, 0)); return; }
        for (const [y, z] of [[0.1, 0.05], [0.1, 0.62], [0.3, 0.34]]) o.hide.push(K.box(0.3, 0.2, 0.5, 1.42, y, z));
        o.bone.push(K.box(0.35, 0.03, 0.08, 0.5, 0.52, 0.5, 0, 0, -0.2));
      },
      "inf.sniper"(o, K) { // touffes de camouflage sur la cape
        for (const [x, z] of [[-0.6, 0.2], [-0.2, -0.22], [-0.9, -0.1], [0.05, 0.25]]) o.hide.push(K.cone(0.1, 0.16, x, 0.42, z));
      },
      "inf.antitank"(o, K, v) { // musette de munitions
        if (v === "faust") { belt(o, K); satchel(o, K); return; }
        o.hide.push(K.box(0.3, 0.2, 0.25, -0.6, 0.12, -0.4));
      },
      "inf.flame"(o, K) { // tuyau réservoir → lance, sangles des réservoirs
        K.rod(o.dark, -0.3, 0.95, 0.18, 0.22, 0.86, 0.3, 0.05);
        for (const y of [1.0, 1.38]) o.hide.push(K.box(0.04, 0.06, 0.5, -0.19, y, 0));
      },
      "inf.handram"(o, K) { // frettes d'acier sur le tronc
        for (const x of [-0.5, 0.6, 1.7]) o.steel.push(K.cyl(0.2, 0.2, 0.08, x, 1.3, 0, 0, 0, PI / 2, 8));
      },
    },
  };
})());
