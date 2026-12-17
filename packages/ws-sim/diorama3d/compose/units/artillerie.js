/* compose/units/artillerie.js — lane C — types art.* (diorama-v4)
   Fragment de script (ni import ni export) : UNE instruction DIO.units(…).
   17 portages diorama-v3 (K.legacy) + servants, 6 types neufs (chars,
   blindés à roues, Goliath) et leurs variantes. Repère SOLDAT : sol y = 0,
   regard +x, z = largeur. Matériaux = SLOTS uniquement, aucune couleur. */
DIO.units((() => {
  const PI = Math.PI;
  /* Pose un sous-modèle (servant, tourelle…) translaté (x, z) et tourné ry. */
  const at = (o, K, x, z, ry, fn, y = 0) => {
    const t = Object.fromEntries(K.SLOTS.map((s) => [s, []]));
    fn(t);
    const M = new K.THREE.Matrix4().compose(
      new K.THREE.Vector3(x, y, z),
      new K.THREE.Quaternion().setFromEuler(new K.THREE.Euler(0, ry, 0)),
      new K.THREE.Vector3(1, 1, 1),
    );
    for (const s of K.SLOTS) for (const g of t[s]) o[s].push(g.applyMatrix4(M));
  };
  /* Servant : homme debout + casque/bonnet selon l'époque. */
  const crew = (o, K, x, z, ry, hat = "steel", extra) =>
    at(o, K, x, z, ry, (t) => {
      K.man(t);
      if (hat === "steel") t.steel.push(K.cyl(0.2, 0.24, 0.12, 0, 1.92, 0, 0, 0, 0, 8));
      else if (hat) t[hat].push(K.cyl(0.17, 0.19, 0.2, 0, 1.95, 0, 0, 0, 0, 8));
      if (extra) extra(t);
    });
  /* Chenilles : patin + galets (n) — z = ±zc. */
  const tracks = (o, K, L, h, w, zc, n, y = 0) => {
    for (const z of [zc, -zc]) {
      o.dark.push(K.box(L, h, w, 0, y + h / 2, z));
      for (let i = 0; i < n; i++) o.steel.push(K.cyl(h * 0.32, h * 0.32, w * 1.08, -L / 2 + h * 0.4 + (i * (L - h * 0.8)) / Math.max(1, n - 1), y + h * 0.36, z, PI / 2, 0, 0, 6));
    }
  };
  const ROOF_RAM = (o, K) => { // bélier v3 re-tracé (variante « div » : toit acier + tête de démon)
    K.wheels(o, [0.95, -0.95], [0.82, -0.82], 0.4);
    for (const z of [0.7, -0.7]) o.wood.push(K.box(2.9, 0.2, 0.2, 0, 0.55, z));
    for (const [x, z] of [[1.2, 0.7], [1.2, -0.7], [-1.2, 0.7], [-1.2, -0.7]]) o.dark.push(K.box(0.2, 1.5, 0.2, x, 1.35, z));
    for (const z of [0.44, -0.44]) o.steel.push(K.box(3.2, 0.12, 1.05, 0, 2.3, z, Math.sign(z) * 0.62, 0, 0));
    o.dark.push(K.box(3.2, 0.2, 0.2, 0, 2.65, 0));
    o.wood.push(K.cyl(0.2, 0.2, 3.3, 0.35, 1.3, 0, 0, 0, -PI / 2, 8));
    o.dark.push(K.cone(0.34, 0.7, 2.3, 1.3, 0, 0, 0, -PI / 2)); // tête de démon
    o.bone.push(K.cone(0.07, 0.6, 2.1, 1.75, 0.22, 0.5, 0, -0.4), K.cone(0.07, 0.6, 2.1, 1.75, -0.22, -0.5, 0, -0.4));
    for (const z of [0.8, -0.8]) o.camp.push(K.box(2.5, 0.55, 0.04, 0, 1.25, z));
  };
  const TYPES = {
    "art.catapult": {
      label: ["catapulte", "catapultes", 1], ids: ["3/ee/catapult"],
      glyph: "M1.5 11.5 H12.5 M4 11.5 L10.5 3 M9.5 2 H12 V4.5",
      model(o, K) {
        K.legacy("catapult")(o);
        crew(o, K, -2.0, 0.55, 0, "hide", (t) => t.wood.push(K.box(0.1, 0.1, 0.6, 0.3, 1.2, -0.3)));
        crew(o, K, -2.0, -0.55, 0, "hide", (t) => t.wood.push(K.box(0.1, 0.1, 0.6, 0.3, 1.2, 0.3)));
        o.wood.push(K.cyl(0.14, 0.14, 1.5, -1.6, 0.85, 0, PI / 2, 0, 0, 8)); // treuil
      },
    },
    "art.onager": {
      label: ["onagre", "onagres"], ids: ["3/ew/onager"],
      glyph: "M1.5 11.5 H12.5 M5 11.5 L7 2.5 M9.5 11.5 V5.5 H6.2",
      model(o, K) { K.legacy("onager")(o); crew(o, K, -1.7, 0.7, 0.3, "hide"); },
    },
    "art.ballista": {
      label: ["baliste", "balistes", 1], ids: ["3/aw/ballista"],
      glyph: "M2 7 H12.5 M8 2 Q4.5 7 8 12 M10.5 5 L12.5 7 L10.5 9",
      model(o, K) { K.legacy("ballista")(o); crew(o, K, -1.6, 0, 0, "bone"); },
    },
    "art.springald": {
      label: ["espringale", "espringales", 1], ids: ["3/ae/springald"],
      glyph: "M3 3 V11 H11 V3 Z M3 7 H13",
      model(o, K) { K.legacy("springald")(o); },
    },
    "art.ram": {
      label: ["bélier", "béliers"], ids: ["3/ee/ram", "4/ps/ram:div"],
      glyph: "M2 5 L7 2 L12 5 M3 8.5 H12.5 M3 11.5 H11",
      model(o, K, v) { if (v === "div") ROOF_RAM(o, K); else K.legacy("ram")(o); },
    },
    "art.bombard": {
      label: ["bombarde", "bombardes", 1], ids: ["3/ew/bombard/elevation"],
      glyph: "M2 10 L11 6.5 M10 4 L12.5 9 M3 12 H8",
      model(o, K) { K.legacy("bombard")(o); },
    },
    "art.cannon": {
      label: ["canon", "canons"], ids: ["3/aw/cannon/elevation", "3/ee/cannon/elevation", "3/ew/cannon/elevation"],
      glyph: "M2 9 L12 5 M4.5 11 m-1.5 0 a1.5 1.5 0 1 0 3 0 a1.5 1.5 0 1 0 -3 0",
      model(o, K) {
        K.legacy("cannon")(o);
        crew(o, K, 0.2, 1.25, 0, "dark", (t) => t.wood.push(K.cyl(0.03, 0.03, 2.0, 0.45, 1.1, 0.36, 0, 0, -1.25, 4), K.cyl(0.08, 0.08, 0.18, 1.35, 1.48, 0.36, 0, 0, -1.25, 6)));
        crew(o, K, -1.6, -1.0, 0.4, "dark");
      },
    },
    "art.handcannon": {
      label: ["canon à main", "canons à main"], ids: ["3/ae/cannon/elevation"],
      glyph: "M2 9 L12 6 M9 7 V12.5 M7.5 12.5 H10.5",
      model(o, K) { // ajout v4 : équipe de pièce (chargeur à la poudre + porte-mèche), caisson
        K.legacy("handcannon")(o);
        crew(o, K, -0.9, 1.0, 0.3, "dark", (t) => t.wood.push(K.cyl(0.03, 0.03, 1.6, 0.35, 0.95, 0.36, 0, 0, -0.25, 4)));
        crew(o, K, -1.0, -1.3, -0.2, "hide", (t) => t.wood.push(K.box(0.35, 0.3, 0.3, 0.25, 1.1, 0.36)));
        o.wood.push(K.box(0.8, 0.5, 0.55, -1.9, 0.25, 0));
      },
    },
    "art.rocketcart": {
      label: ["canon à fusées", "canons à fusées"], ids: ["3/ae/rocket_dragon"],
      glyph: "M3 12 L11 3 M11 3 L8.5 3.5 M11 3 L10.5 5.5 M2 8.5 L6 12.5",
      model(o, K) { K.legacy("rocketcart")(o); },
    },
    "art.lightmortar": {
      label: ["mortier léger", "mortiers légers"], ids: ["4/chn/mortar", "4/it/grenadetrower", "5/trench_mortar", "4/hu/mortar:gaz"],
      glyph: "M5 11.5 L9 3 M3 12 H10 M9 12 L11 8",
      model(o, K, v) {
        K.legacy("lightmortar")(o);
        /* ajout v4 : pourvoyeur debout avec obus, chef de pièce, caisses de munitions */
        crew(o, K, -0.7, 1.05, 0, "steel", (t) => t.dark.push(K.cyl(0.07, 0.06, 0.4, 0.3, 1.25, 0.36, 0, 0, 0.3, 6)));
        crew(o, K, -1.3, -0.8, 0.3, "steel");
        o.wood.push(K.box(0.7, 0.35, 0.45, -1.6, 0.18, 0.4), K.box(0.7, 0.35, 0.45, -1.6, 0.53, 0.4));
        if (v === "gaz") { // masque à gaz (groin + cartouche) + caisse à bande de camp
          o.dark.push(K.box(0.14, 0.18, 0.22, 0.17, 1.12, 0), K.cyl(0.07, 0.07, 0.16, 0.3, 1.0, 0, 0, 0, -0.9, 6));
          o.wood.push(K.box(0.6, 0.45, 0.45, -0.45, 0.22, 0.6));
          o.camp.push(K.box(0.62, 0.1, 0.47, -0.45, 0.3, 0.6));
        }
      },
    },
    "art.mortar": {
      label: ["mortier", "mortiers"], ids: ["4/tutu/mortus/elevation"],
      glyph: "M4 11 L9 3 M2.5 12 H11.5 M8 2.5 L10.5 3.8",
      model(o, K) { K.legacy("mortar")(o); crew(o, K, -1.3, 0.9, 0, "steel", (t) => t.wood.push(K.cyl(0.03, 0.03, 1.8, 0.4, 1.1, 0.36, 0, 0, -0.5, 4))); },
    },
    "art.howitzer": {
      label: ["obusier", "obusiers"], ids: ["4/it/howitzer", "5/cannon", "5/chn/cannon"],
      glyph: "M2 11 L11 4 M4 12 m-1.5 0 a1.5 1.5 0 1 0 3 0 M8 7 V12",
      model(o, K) {
        K.legacy("howitzer")(o);
        crew(o, K, -1.2, 1.2, 0);
        crew(o, K, -2.3, -0.9, 0.5, "steel", (t) => t.steel.push(K.cyl(0.1, 0.1, 0.5, 0.25, 1.1, 0.36, 0, 0, 0, 6))); // obus
      },
    },
    "art.bertha": {
      label: ["grosse Bertha", "grosses Bertha", 1], ids: ["4/de/cannon/big_bertha"],
      glyph: "M1.5 11 L12 2.5 M4.5 10.5 m-2.5 0 a2.5 2.5 0 1 0 5 0 a2.5 2.5 0 1 0 -5 0",
      model(o, K) { K.legacy("bertha")(o); },
    },
    "art.fieldgun": {
      label: ["canon de campagne", "canons de campagne"], ids: ["5/squadron_cannon", "5/chn/squadron_cannon", "4/tutu/cannon/elevation:leger"],
      glyph: "M1.5 8 L13 5.5 M4 11 m-1.5 0 a1.5 1.5 0 1 0 3 0 M6 5 V10",
      model(o, K, v) { // ajout v4 : 2 servants (pointeur, chargeur avec obus) + caisson de munitions
        K.legacy(v === "leger" ? "lightgun" : "fieldgun")(o);
        crew(o, K, -0.6, 1.0, 0);
        crew(o, K, -1.9, -1.0, 0.4, "steel", (t) => t.steel.push(K.cyl(0.08, 0.08, 0.5, 0.28, 1.15, 0.36, 0, 0, 0.2, 6)));
        o.wood.push(K.box(0.9, 0.6, 0.6, -2.6, 0.3, 0.9));
      },
    },
    "art.volleygun": {
      label: ["canon à tubes", "canons à tubes"], ids: ["5/plu/cannon/elevation"],
      glyph: "M2 5 H12 M2 7.5 H12 M2 10 H12 M4 12.5 V3",
      model(o, K) { K.legacy("volleygun")(o); crew(o, K, -0.9, 1.05, 0, "dark"); crew(o, K, -1.6, -0.9, 0.3, "dark", (t) => t.wood.push(K.box(0.4, 0.3, 0.3, 0.25, 1.1, 0.36))); },
    },
    "art.katyusha": {
      label: ["lance-roquettes", "lance-roquettes"], ids: ["5/plu/rocketlauncher/wheels"],
      glyph: "M1.5 11 H12.5 M3 9 L11 3.5 M5 9 L12.5 5",
      model(o, K) { K.legacy("katyusha")(o); },
    },
    "art.spgun": {
      label: ["automoteur", "automoteurs"], ids: ["4/it/semovente", "4/hu/tank:casemate", "4/hu/zrinyi_i:casemate", "5/gb/destroyer:casemate"],
      glyph: "M1.5 11 H11 M2.5 8.5 H10 V11 M6 8.5 L13 4",
      model(o, K, v) {
        if (v !== "casemate") return K.legacy("spgun")(o);
        tracks(o, K, 3.5, 0.68, 0.46, 0.68, 5);
        o.camp.push(K.box(3.1, 0.5, 1.4, -0.1, 0.92, 0)); // caisse basse
        o.camp.push(K.box(1.2, 0.5, 1.3, 1.6, 0.88, 0, 0, 0, 0.5), K.box(2.0, 0.55, 1.2, -0.5, 1.4, 0)); // glacis + casemate
        for (const z of [0.62, -0.62]) o.camp.push(K.box(2.0, 0.55, 0.12, -0.5, 1.38, z, Math.sign(z) * 0.5, 0, 0));
        o.steel.push(K.box(0.5, 0.42, 0.5, 0.75, 1.32, 0, 0, 0, 0.5)); // rotule
        K.barrel(o.dark, 0.13, 0.1, 3.3, 0.7, 1.38, 0, 0.04, 8);
      },
    },
    "art.tank1": {
      label: ["char", "chars"], ids: ["4/gb/tank_mark", "4/chn/tank_mark", "4/fr/tank_heavy:2c", "4/fr/apc:stchamond"],
      glyph: "M1.5 9 L3.5 5 H10.5 L12.5 9 L10.5 12 H3.5 Z M5 5 V3.5 H8 V5",
      model(o, K, v) {
        if (v === "2c") { // caisse TRÈS longue, chenilles enveloppantes, 2 tourelles
          for (const z of [0.82, -0.82]) {
            o.dark.push(K.box(4.4, 1.1, 0.44, -0.1, 0.75, z), K.box(1.0, 0.5, 0.44, 2.3, 1.05, z, 0, 0, 0.7));
            for (let i = 0; i < 7; i++) o.steel.push(K.cyl(0.22, 0.22, 0.48, -2.0 + i * 0.62, 0.4, z, PI / 2, 0, 0, 6));
          }
          o.camp.push(K.box(4.3, 1.05, 1.2, -0.1, 1.15, 0));
          for (const x of [1.15, -1.45]) o.steel.push(K.cyl(0.42, 0.46, 0.55, x, 1.95, 0, 0, 0, 0, 8));
          K.barrel(o.dark, 0.08, 0.07, 1.4, 1.4, 1.98, 0, 0, 6);
          K.barrel(o.dark, 0.05, 0.05, 0.8, -1.4, 2.0, 0, PI, 6);
          return;
        }
        if (v === "stchamond") { // caisse longue à NEZ POINTU débordant, chenilles courtes sous la caisse
          tracks(o, K, 2.6, 0.55, 0.36, 0.55, 5);
          o.camp.push(K.box(3.4, 0.95, 1.5, -0.1, 1.15, 0));
          o.camp.push(K.box(1.1, 0.75, 1.5, 1.95, 1.0, 0, 0, 0, -0.45)); // nez
          o.steel.push(K.box(0.6, 0.3, 0.6, 1.0, 1.78, 0), K.box(0.6, 0.3, 0.6, -1.0, 1.78, 0));
          K.barrel(o.dark, 0.09, 0.08, 1.1, 2.2, 0.95, 0, 0, 6);
          return;
        }
        K.legacy("tank")(o);
      },
    },
    "art.tanklight": {
      label: ["char léger", "chars légers"],
      ids: ["4/fr/tank_light", "4/chn/tank_ft", "4/chn/tank_light", "4/it/tank_light", "5/tank_light", "5/hu/tank_light:aa", "4/pl/tank_heavy:tankette", "4/pl/tank_light:tankette"],
      glyph: "M2 12 H11 M2.5 9.5 H10 V12 M6 9.5 V6.5 H8.5 V9.5 M8.5 7.5 H12.5",
      model(o, K, v) {
        if (v === "tankette") return K.legacy("tankette")(o);
        if (v === "aa") { // châssis bas + affût jumelé relevé (1,1 rad)
          tracks(o, K, 3.0, 0.55, 0.36, 0.62, 5);
          o.camp.push(K.box(2.8, 0.5, 1.0, 0, 0.8, 0));
          o.camp.push(K.box(1.3, 0.55, 1.1, -0.3, 1.32, 0));
          o.steel.push(K.box(0.4, 0.5, 0.5, -0.2, 1.8, 0));
          for (const z of [0.16, -0.16]) K.barrel(o.dark, 0.06, 0.05, 2.0, -0.2, 1.9, z, 1.1, 6);
          return;
        }
        // FT : chenilles étroites hautes, caisse haute et courte, tourelle ronde arrière, queue
        for (const z of [0.5, -0.5]) {
          o.dark.push(K.box(2.4, 0.9, 0.3, 0, 0.55, z), K.box(0.7, 0.5, 0.3, 1.25, 0.75, z, 0, 0, 0.6));
          for (let i = 0; i < 4; i++) o.steel.push(K.cyl(0.2, 0.2, 0.34, -0.9 + i * 0.6, 0.3, z, PI / 2, 0, 0, 6));
        }
        o.camp.push(K.box(1.8, 0.8, 0.9, 0, 1.2, 0), K.box(0.6, 0.55, 0.9, 1.0, 1.0, 0, 0, 0, -0.5));
        o.camp.push(K.cyl(0.35, 0.38, 0.55, -0.3, 1.88, 0, 0, 0, 0, 10));
        o.steel.push(K.cone(0.28, 0.22, -0.3, 2.26, 0));
        K.barrel(o.dark, 0.06, 0.05, 0.75, -0.05, 1.9, 0, 0, 6);
        o.dark.push(K.box(0.9, 0.12, 0.6, -1.4, 0.55, 0, 0, 0, 0.5)); // queue
      },
    },
    "art.tankmed": {
      label: ["char moyen", "chars moyens"],
      ids: ["4/de/tank_medium", "4/it/tank_medium", "5/plu/tank_medium", "5/chn/tank_medium", "4/pl/tank_waterprof/land:amphibie", "5/plu/gephest:flamme"],
      glyph: "M1.5 11.5 H12 M2 8.5 L3.5 7 H10 L12 8.5 M5 7 V5 H8.5 V7 M8.5 5.8 H13",
      model(o, K, v) {
        if (v === "amphibie") { // coque de bateau + hélice
          tracks(o, K, 3.0, 0.55, 0.36, 0.72, 5);
          o.camp.push(K.box(3.3, 0.6, 1.5, 0, 0.95, 0), K.box(1.0, 0.6, 1.5, 1.95, 0.95, 0, 0, 0, 0.7));
          o.camp.push(K.cyl(0.42, 0.45, 0.4, -0.2, 1.45, 0, 0, 0, 0, 8));
          K.barrel(o.dark, 0.05, 0.05, 1.0, 0.1, 1.45, 0, 0, 6);
          for (const r of [0, PI / 2]) o.steel.push(K.box(0.04, 0.6, 0.12, -1.8, 0.75, 0, r, 0, 0));
          return;
        }
        // glacis incliné, 5 galets sur chenilles larges, tourelle centrale à pans coupés
        tracks(o, K, 3.8, 0.75, 0.45, 0.78, 5);
        o.camp.push(K.box(3.0, 0.55, 1.6, -0.25, 1.02, 0));
        o.camp.push(K.box(1.2, 0.18, 1.6, 1.55, 0.98, 0, 0, 0, -(PI / 2 - 0.9))); // glacis incliné à 0,9 rad de la verticale
        o.camp.push(K.box(1.5, 0.6, 1.3, -0.35, 1.6, 0));
        o.camp.push(K.box(0.5, 0.5, 1.2, 0.5, 1.58, 0, 0, 0, -0.6)); // biseau
        if (v === "flamme") {
          K.barrel(o.dark, 0.1, 0.12, 0.9, 0.6, 1.6, 0, 0, 8);
          o.dark.push(K.cyl(0.25, 0.25, 1.3, -1.6, 1.55, 0, PI / 2, 0, 0, 8)); // réservoir arrière
          return;
        }
        K.barrel(o.dark, 0.08, 0.07, 3.0, 0.4, 1.66, 0, 0.02, 8);
        K.barrel(o.dark, 0.11, 0.11, 0.25, 3.35, 1.72, 0, 0.02, 8); // frein de bouche
        K.barrel(o.dark, 0.035, 0.035, 0.4, 1.3, 1.15, 0.4, 0, 4); // MG de caisse
      },
    },
    "art.tankheavy": {
      label: ["char lourd", "chars lourds"],
      ids: ["4/de/tank_heavy", "5/plu/tank_heavy", "5/tank_heavy/elevation", "5/fr/tank_heavy", "5/gb/churchill:churchill", "5/chn/churchill:churchill"],
      glyph: "M1 11.5 H12 M1.5 8.5 H12 V11.5 M3.5 8.5 V5.5 H9 V8.5 M9 6.5 H13.5",
      model(o, K, v) {
        if (v === "churchill") { // boîte haute, chenilles enveloppant la caisse, petite tourelle carrée
          for (const z of [0.85, -0.85]) {
            o.dark.push(K.box(3.9, 1.15, 0.4, 0, 0.8, z));
            for (let i = 0; i < 9; i++) o.steel.push(K.cyl(0.13, 0.13, 0.44, -1.7 + i * 0.42, 0.3, z, PI / 2, 0, 0, 6));
          }
          o.camp.push(K.box(3.7, 1.25, 1.3, 0, 1.15, 0));
          o.steel.push(K.box(1.0, 0.6, 1.0, 0.1, 2.08, 0));
          K.barrel(o.dark, 0.07, 0.06, 1.6, 0.6, 2.08, 0, 0, 6);
          return;
        }
        // caisse massive 4,2 × 1,9, jupes, tourelle large et basse + mantelet, canon très long
        tracks(o, K, 4.4, 0.8, 0.5, 0.95, 6);
        o.camp.push(K.box(4.2, 0.7, 1.9, 0, 1.15, 0));
        for (const z of [1.2, -1.2]) o.camp.push(K.box(3.8, 0.55, 0.06, 0, 0.95, z)); // jupes
        o.camp.push(K.box(1.6, 0.7, 1.5, -0.4, 1.85, 0));
        o.steel.push(K.box(0.3, 0.6, 0.9, 0.5, 1.85, 0)); // mantelet
        K.barrel(o.dark, 0.11, 0.09, 3.6, 0.6, 1.88, 0, 0.02, 8);
        K.barrel(o.dark, 0.17, 0.17, 0.35, 4.2, 1.95, 0, 0.02, 8);
      },
    },
    "art.wheeled": {
      label: ["blindé à roues", "blindés à roues"],
      ids: ["5/armored_car", "4/chn/armored_car", "4/it/armored_car_terni", "5/it/armored_car_ab41", "5/ind/tank_wheeled", "5/apc:apc", "4/hu/apc:apc", "4/hu/apc_at:apc", "4/ps/apc:apc", "5/aad_truck:aa"],
      glyph: "M2 9 H12 L11 6 H3 Z M4 12 m-1.2 0 a1.2 1.2 0 1 0 2.4 0 M10 12 m-1.2 0 a1.2 1.2 0 1 0 2.4 0 M6 6 V4 H8 V6",
      model(o, K, v) {
        if (v === "aa") { // camion : cabine + plateau, affût AA quadruple relevé
          K.wheels(o, [1.5, -0.6, -1.4], [0.62, -0.62], 0.42);
          o.dark.push(K.box(3.8, 0.25, 1.1, 0, 0.75, 0));
          o.camp.push(K.box(0.9, 0.95, 1.25, 1.35, 1.35, 0), K.box(0.7, 0.55, 1.1, 2.05, 1.1, 0));
          o.wood.push(K.box(2.4, 0.4, 1.5, -0.75, 1.08, 0));
          o.steel.push(K.cyl(0.3, 0.35, 0.4, -0.75, 1.5, 0, 0, 0, 0, 8));
          for (const [y, z] of [[0, 0.18], [0, -0.18], [0.22, 0.18], [0.22, -0.18]]) K.barrel(o.dark, 0.04, 0.035, 1.7, -0.85, 1.75 + y, z, 1.1, 5);
          o.steel.push(K.box(0.05, 0.5, 0.8, -0.45, 1.9, 0, 0, 0, -0.45));
          return;
        }
        if (v === "apc") { // caisse haute sans tourelle, hublots, 6 roues
          K.wheels(o, [1.1, 0, -1.1], [0.66, -0.66], 0.4);
          o.camp.push(K.box(3.4, 1.25, 1.3, 0, 1.25, 0), K.box(0.8, 0.8, 1.3, 1.9, 1.05, 0, 0, 0, -0.6));
          for (const x of [0.5, -0.5]) o.dark.push(K.cyl(0.13, 0.13, 1.34, x, 1.5, 0, PI / 2, 0, 0, 8));
          return;
        }
        K.wheels(o, [0.95, -0.95], [0.66, -0.66], 0.42);
        o.camp.push(K.box(2.6, 0.7, 1.3, 0, 0.95, 0));
        for (const [x, rz] of [[1.45, 0.6], [-1.45, -0.6]]) o.camp.push(K.box(0.6, 0.55, 1.3, x, 0.95, 0, 0, 0, rz));
        o.camp.push(K.cone(0.55, 0.65, -0.1, 1.62, 0));
        K.barrel(o.dark, 0.05, 0.045, 1.2, 0.1, 1.55, 0, 0, 6);
      },
    },
    "art.goliath": {
      label: ["Goliath", "Goliath"], ids: ["4/de/agent"],
      glyph: "M2 9 L4 6 H10 L12 9 L10 12 H4 Z M10.5 9 H13",
      fall: { flag: 2.2 },
      model(o, K) { // mini-chenillette en losange aplati + câble enroulé, sans soldat
        for (const z of [0.42, -0.42]) {
          o.dark.push(K.box(1.0, 0.36, 0.22, 0, 0.2, z), K.box(0.42, 0.24, 0.22, 0.62, 0.22, z, 0, 0, 0.7), K.box(0.42, 0.24, 0.22, -0.62, 0.22, z, 0, 0, -0.7));
        }
        o.dark.push(K.box(1.3, 0.3, 0.62, 0, 0.28, 0), K.box(0.6, 0.14, 0.62, 0, 0.47, 0));
        o.wood.push(K.cyl(0.16, 0.16, 0.5, -0.82, 0.32, 0, PI / 2, 0, 0, 10)); // tambour de câble
        o.wood.push(K.box(1.6, 0.03, 0.03, -1.65, 0.02, 0));
        o.camp.push(K.box(0.04, 0.12, 0.66, 0.66, 0.36, 0, 0, 0, 0.7));
      },
    },
  };
  return { family: "artillerie", types: TYPES };
})());
