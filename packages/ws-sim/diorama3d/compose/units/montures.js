/* compose/units/montures.js — lane B — types mon.* (diorama-v4)
 * Fragment de script (ni import ni export) : une seule instruction DIO.units({...}).
 * Repère SOLDAT : sol y = 0, regard +x, z = largeur. Matériaux = SLOTS uniquement.
 * Helpers LOCAUX à la fermeture (aucun nom global) : steed, rider, camel, elephantBody.
 */
DIO.units((() => {
  const PI = Math.PI;
  /* Cheval (géométrie v3 de K.horse) avec ROBE paramétrable par slot (hide/dark/grey/bone).
     s = échelle ; selle à 1,57·s ; cap = drap de camp ("full" | "bands" | null). */
  const steed = (o, K, s, coat, cap) => {
    const T = K.THREE, S = new T.Matrix4().makeScale(s, s, s), L = [], D = [], C = [];
    L.push(K.box(1.75, 0.7, 0.62, 0, 1.25, 0));
    L.push(K.box(0.36, 0.78, 0.34, 0.86, 1.62, 0, 0, 0, -0.55));
    L.push(K.box(0.64, 0.28, 0.28, 1.2, 1.96, 0, 0, 0, -0.35));
    for (const [x, z] of [[0.66, 0.2], [0.66, -0.2], [-0.66, 0.2], [-0.66, -0.2]]) L.push(K.box(0.16, 0.95, 0.16, x, 0.47, z));
    D.push(K.cyl(0.04, 0.1, 0.62, -0.98, 1.2, 0, 0, 0, 0.6)); // queue
    D.push(K.box(0.5, 0.1, 0.66, -0.05, 1.62, 0)); // selle
    if (cap === "full") C.push(K.box(1.9, 0.42, 0.7, -0.05, 1.12, 0));
    if (cap === "bands") for (const x of [-0.62, -0.05, 0.52]) C.push(K.box(0.42, 0.62, 0.7, x, 1.02, 0)); // pans découpés
    for (const g of L) o[coat].push(g.applyMatrix4(S));
    for (const g of D) o.dark.push(g.applyMatrix4(S));
    for (const g of C) o.camp.push(g.applyMatrix4(S));
  };
  /* Cavalier assis : y0 tel que le bas du torse touche la selle (1,57·s). Retourne y0. */
  const rider = (o, K, s) => { const y0 = 1.57 * s - 0.62; K.man(o, y0, true); return y0; };
  /* Corps d'éléphant v3 (sans howdah) ; tapis = slot du tapis de dos. */
  const elephantBody = (o, K) => {
    o.grey.push(K.box(3.0, 1.8, 1.7, 0, 2.5, 0));
    for (const [x, z] of [[1.05, 0.55], [1.05, -0.55], [-1.05, 0.55], [-1.05, -0.55]]) o.grey.push(K.cyl(0.38, 0.34, 1.7, x, 0.85, z, 0, 0, 0, 7));
    o.grey.push(K.box(1.0, 1.15, 1.05, 1.75, 2.85, 0));
    o.grey.push(K.cyl(0.2, 0.11, 1.8, 2.3, 1.7, 0, 0, 0, 0.22, 7));
    o.grey.push(K.box(0.12, 1.0, 0.85, 1.42, 2.95, 0.78), K.box(0.12, 1.0, 0.85, 1.42, 2.95, -0.78));
    o.grey.push(K.cyl(0.05, 0.1, 0.6, -1.6, 2.4, 0, 0, 0, 0.5));
    o.bone.push(K.cyl(0.035, 0.08, 1.0, 2.55, 2.2, 0.3, 0, 0, -1.15), K.cyl(0.035, 0.08, 1.0, 2.55, 2.2, -0.3, 0, 0, -1.15));
    o.camp.push(K.box(0.3, 0.55, 0.42, 1.25, 3.75, 0)); // cornac
    o.skin.push(K.box(0.24, 0.26, 0.24, 1.25, 4.18, 0));
  };
  /* Chameau v3 (bosse, long cou, selle de camp). */
  const camel = (o, K) => {
    o.hide.push(K.box(1.6, 0.7, 0.6, 0, 1.75, 0), K.ball(0.42, -0.15, 2.15, 0, 1.15, 0.75, 0.85));
    for (const [x, z] of [[0.6, 0.2], [0.6, -0.2], [-0.6, 0.2], [-0.6, -0.2]]) o.hide.push(K.box(0.14, 1.45, 0.14, x, 0.72, z));
    o.hide.push(K.box(0.24, 1.05, 0.24, 1.0, 2.15, 0, 0, 0, -0.75), K.box(0.55, 0.24, 0.24, 1.42, 2.6, 0));
    o.camp.push(K.box(1.0, 0.14, 0.78, -0.15, 2.18, 0));
  };
  /* Mitrailleuse à bouclier (canon à manchon + bouclier d'acier). a = cap (0 → +x, π → arrière). */
  const mg = (o, K, x, y, z, a = 0) => {
    const c = Math.cos(a);
    K.barrel(o.dark, 0.07, 0.06, 1.0, x, y, z, a, 8);
    o.steel.push(K.box(0.05, 0.5, 0.55, x + 0.2 * c, y + 0.05, z));
    o.dark.push(K.cyl(0.04, 0.04, 0.4, x, y - 0.22, z, 0, 0, 0, 4));
  };
  const plume = (o, K, x, y, z) => o.camp.push(K.cyl(0.02, 0.06, 0.5, x, y, z, 0, 0, 0.3, 4));

  return {
    family: "montures",
    types: {
      "mon.rider": {
        label: ["cavalier antique", "cavaliers antiques"],
        ids: ["2/a/horseman", "2/e/horseman"],
        glyph: "M2 12 V8 Q4 5 7 7 H11 M9 2 V12 M11 2 V12",
        model(o, K) { // petit cheval sans caparaçon, tapis de camp, javelots droits, petit bouclier
          const s = 0.82; steed(o, K, s, "hide", null);
          o.camp.push(K.box(0.8, 0.06, 0.72, -0.05 * s, 1.5 * s, 0)); // tapis de selle
          const y0 = rider(o, K, s);
          o.hide.push(K.ball(0.17, 0, y0 + 1.85, 0, 1, 0.8, 1)); // tête nue, cheveux
          o.wwood.push(K.cyl(0.025, 0.025, 1.4, 0.12, y0 + 1.55, 0.44, 0, 0, 0.12, 4), K.cyl(0.025, 0.025, 1.4, 0.22, y0 + 1.55, 0.44, 0, 0, 0.12, 4));
          o.wsteel.push(K.cone(0.05, 0.16, 0.03, y0 + 2.3, 0.44), K.cone(0.05, 0.16, 0.13, y0 + 2.3, 0.44));
          o.camp.push(K.cyl(0.36, 0.36, 0.05, 0.05, y0 + 1.1, -0.46, PI / 2, 0, 0, 8)); o.steel.push(K.ball(0.08, 0.05, y0 + 1.1, -0.5)); // bouclier rond + umbo
        },
      },
      "mon.horsearcher": {
        label: ["archer monté", "archers montés"],
        ids: ["2/a/mounted_archer", "3/ee/mounted_archer", "3/aw/oglan", "3/ew/horse_archer", "3/ew/mounted_crossbow:arbalete"],
        glyph: "M2 12 H12 M6 2 Q12 6.5 6 11 M6 2 V11",
        model(o, K, v) { // cheval léger (robe claire) + arc composite + carquois à la hanche + bonnet de fourrure
          const s = 0.86; steed(o, K, s, "bone", null);
          const y0 = rider(o, K, s);
          o.wood.push(K.box(0.14, 0.6, 0.14, -0.55, 1.45, 0.42, 0.25, 0, 0.5)); // carquois sur la hanche du cheval
          if (v === "arbalete") {
            o.wwood.push(K.box(0.9, 0.08, 0.08, 0.5, y0 + 1.42, 0.36));
            o.wsteel.push(K.arc(0.38, 0.03, 0.92, y0 + 1.42, 0.36, PI / 2, 0, 0, 0.5));
            o.steel.push(K.cyl(0.32, 0.32, 0.04, 0, y0 + 1.9, 0, 0, 0, 0, 8), K.cyl(0.16, 0.18, 0.18, 0, y0 + 1.98, 0, 0, 0, 0, 8));
          } else {
            o.wwood.push(K.arc(0.66, 0.05, 0.2, y0 + 1.26, 0.38, 0, 0, -PI / 2, 0.55));
            o.hide.push(K.cyl(0.19, 0.22, 0.24, 0, y0 + 1.9, 0, 0, 0, 0, 8)); // bonnet de fourrure
          }
        },
      },
      "mon.knight": {
        label: ["chevalier", "chevaliers"],
        ids: ["3/ew/knight", "3/ee/knight:leger"],
        glyph: "M1.5 12 L12.5 3 M3 6.5 V11 Q5 12.5 7 11 V6.5 Z",
        model(o, K, v) { // v3 knight + heaume à cimier ; leger : sans caparaçon, cotte
          steed(o, K, 1, "hide", v === "leger" ? null : "full");
          K.man(o, 0.95, true);
          if (v === "leger") o.steel.push(K.box(0.38, 0.6, 0.58, 0, 1.9, 0));
          o.steel.push(K.cone(0.2, 0.42, 0, 2.86, 0));
          o.camp.push(K.ball(0.14, 0, 3.12, 0));
          o.wwood.push(K.cyl(0.04, 0.05, 3.4, 0.95, 2.05, 0.4, 0, 0, -PI / 2 + 0.12, 5));
          o.wsteel.push(K.cone(0.07, 0.3, 2.68, 2.26, 0.4, 0, 0, -PI / 2 + 0.12));
          o.camp.push(K.cyl(0.34, 0.3, 0.06, 0.05, 1.95, -0.46, PI / 2, 0, 0, 3));
        },
      },
      "mon.sipahi": {
        label: ["sipahi", "sipahis"],
        ids: ["3/aw/sipah", "3/aw/mamluk"],
        glyph: "M2 12 V7 L7 2 L12 7 V12 M4 5 Q8 1 12 4",
        model(o, K) { // cheval gris à caparaçon en 3 pans, casque à pointe + camail, sabre courbe levé
          steed(o, K, 1, "grey", "bands");
          const y0 = rider(o, K, 1);
          o.steel.push(K.cone(0.19, 0.62, 0, y0 + 2.12, 0));
          o.dark.push(K.box(0.34, 0.3, 0.5, -0.06, y0 + 1.62, 0)); // camail
          o.wsteel.push(K.arc(0.5, 0.035, 0.25, y0 + 2.15, 0.42, 0, 0, 0.3));
          o.camp.push(K.cyl(0.24, 0.24, 0.05, 0.05, y0 + 1.15, -0.44, PI / 2, 0, 0, 8));
        },
      },
      "mon.samurai": {
        label: ["samouraï monté", "samouraïs montés"],
        ids: ["3/ae/samurai_mounted", "3/ae/horseman:ronin"],
        glyph: "M3 12 L11 2 M2 6 Q5 2 8 5 M5 9 A3 3 0 1 1 5 8.9",
        model(o, K, v) { // cheval sombre, kabuto à cornes + HORO (cape gonflée) + sashimono, naginata oblique
          const s = 0.9; steed(o, K, s, "dark", null);
          const y0 = rider(o, K, s);
          o.wwood.push(K.cyl(0.03, 0.03, 2.4, 0.55, y0 + 1.75, 0.42, 0, 0, -0.7, 5));
          o.wsteel.push(K.arc(0.32, 0.03, 1.32, y0 + 2.6, 0.42, 0, 0, -0.9, 0.5));
          if (v === "ronin") { o.bone.push(K.cone(0.42, 0.22, 0, y0 + 1.98, 0)); return; }
          o.dark.push(K.cyl(0.2, 0.22, 0.2, 0, y0 + 1.92, 0, 0, 0, 0, 8));
          o.wsteel.push(K.box(0.04, 0.36, 0.04, 0.14, y0 + 2.15, 0.1, 0.35, 0, -0.2), K.box(0.04, 0.36, 0.04, 0.14, y0 + 2.15, -0.1, -0.35, 0, -0.2));
          o.camp.push(K.ball(0.45, -0.42, y0 + 1.25, 0, 1, 1.1, 1.05)); // horo
          o.wood.push(K.cyl(0.02, 0.02, 1.1, -0.28, y0 + 2.2, 0, 0, 0, 0, 4));
          o.camp.push(K.box(0.04, 0.6, 0.35, -0.3, y0 + 2.45, 0)); // sashimono
        },
      },
      "mon.cuirassier": {
        label: ["cuirassier", "cuirassiers"],
        ids: ["3/ee/cuirassier", "3/ew/cuirassier"],
        glyph: "M3.5 12 V7 Q7 2 10.5 7 V12 M7 3.5 L11 1.5",
        model(o, K) { // v3 cuirassier (cheval bai) + pistolets d'arçon + bottes hautes
          steed(o, K, 1, "hide", null);
          K.man(o, 0.95, true);
          o.steel.push(K.box(0.4, 0.52, 0.6, 0, 1.84, 0), K.ball(0.2, 0, 2.72, 0));
          o.camp.push(K.box(0.5, 0.14, 0.06, -0.05, 2.92, 0));
          o.wsteel.push(K.box(0.06, 0.95, 0.05, 0.32, 2.62, 0.42, 0, 0, -0.5));
          o.dark.push(K.box(0.3, 0.08, 0.08, 0.3, 1.5, 0.38, 0, 0, -0.4), K.box(0.3, 0.08, 0.08, 0.3, 1.5, -0.38, 0, 0, -0.4)); // fontes
          o.dark.push(K.box(0.2, 0.75, 0.16, 0.08, 1.2, 0.38), K.box(0.2, 0.75, 0.16, 0.08, 1.2, -0.38)); // bottes
        },
      },
      "mon.hussar": {
        label: ["hussard ailé", "hussards ailés"],
        ids: ["3/ee/husaria"],
        glyph: "M2 12 L12 2 M4 3 Q1 7 4 11 M6 3 Q3 7 6 11",
        model(o, K) { // cheval gris, AILES dans le dos (2 arcs + 12 plumes), lance 5 m à flamme, peau de léopard
          steed(o, K, 1, "grey", null);
          const y0 = rider(o, K, 1);
          o.steel.push(K.ball(0.18, 0, y0 + 1.88, 0, 1, 1.1, 1));
          for (const z of [0.16, -0.16]) {
            o.wwood.push(K.arc(0.7, 0.03, -0.38, y0 + 1.9, z, 0, 0, PI / 2 + 0.25));
            for (let i = 0; i < 6; i++) { const a = 0.35 + i * 0.42; o.bone.push(K.box(0.05, 0.22, 0.12, -0.38 - 0.74 * Math.sin(a) * 0.6, y0 + 1.9 + 0.74 * Math.cos(a), z)); }
          }
          o.wwood.push(K.cyl(0.035, 0.05, 5.0, 1.3, y0 + 1.55, 0.42, 0, 0, -PI / 2 + 0.22, 5));
          o.camp.push(K.box(0.6, 0.3, 0.02, 3.2, y0 + 2.15, 0.42, 0, 0, 0.22)); // flamme de lance
          o.hide.push(K.box(0.42, 0.55, 0.62, -0.06, y0 + 1.3, 0)); // peau de léopard
        },
      },
      "mon.saber": {
        label: ["cavalier au sabre", "cavaliers au sabre"],
        ids: ["3/ee/cossack", "5/cavalryman:age6", "5/plu/reddevil:age6"],
        glyph: "M3 12 L10 2 M5 3 Q10 4 11 9",
        model(o, K, v) { // cheval s 0,88 bai, papakha, shashka levée, lance oblique 3 m ; age6 : budenovka + carabine
          const s = 0.88; steed(o, K, s, "hide", null);
          const y0 = rider(o, K, s);
          o.wsteel.push(K.arc(0.45, 0.03, 0.15, y0 + 2.25, 0.4, 0, 0, 0.55));
          if (v === "age6") {
            o.camp.push(K.cone(0.2, 0.45, 0, y0 + 2.05, 0));
            o.dark.push(K.box(1.0, 0.07, 0.07, -0.12, y0 + 1.25, -0.3, 0, 0, 0.7)); // carabine dans le dos
            return;
          }
          o.hide.push(K.cyl(0.2, 0.18, 0.32, 0, y0 + 2.0, 0, 0, 0, 0, 8)); // papakha
          o.wwood.push(K.cyl(0.03, 0.03, 3.0, -0.2, y0 + 1.9, -0.4, 0, 0, 1.0, 5));
        },
      },
      "mon.dragoon": {
        label: ["dragon", "dragons"],
        ids: ["3/ae/dragoon", "3/ee/dragoon", "3/ew/dragoon"],
        glyph: "M2 9 H12 M3 4 L7 2 L11 4 L7 6 Z M2 12 H8",
        model(o, K) { // cheval noir s 0,95, tricorne, mousquet court à l'horizontale, épée au côté
          const s = 0.95; steed(o, K, s, "hide", null);
          o.camp.push(K.box(1.0, 0.5, 0.74, -0.2, 1.3, 0)); // chabraque de camp
          const y0 = rider(o, K, s);
          for (const a of [0, 2.1, 4.2]) o.dark.push(K.box(0.36, 0.12, 0.14, 0.1 * Math.cos(a), y0 + 1.9, 0.1 * Math.sin(a), 0, a, 0));
          o.dark.push(K.cyl(0.17, 0.17, 0.12, 0, y0 + 1.98, 0, 0, 0, 0, 8));
          o.wwood.push(K.box(1.15, 0.08, 0.07, 0.55, y0 + 1.45, 0.36));
          o.dark.push(K.cyl(0.03, 0.03, 0.5, 1.3, y0 + 1.47, 0.36, 0, 0, PI / 2, 5));
          o.wsteel.push(K.box(0.05, 0.85, 0.04, -0.2, y0 + 0.8, -0.34, 0, 0, 0.9));
        },
      },
      "mon.carbine": {
        label: ["ulan", "ulans"],
        ids: ["4/pl/horseman", "4/chn/guard_mounted:garde"],
        glyph: "M3 12 L11 2 M9 2 L12 4 M2 7 H7",
        model(o, K, v) { // cheval blanc s 0,95, czapka carrée, lance à flamme 3 m + carabine ; garde : casquette + sabre
          const s = 0.95; steed(o, K, s, "bone", null);
          const y0 = rider(o, K, s);
          o.dark.push(K.box(0.9, 0.07, 0.07, -0.1, y0 + 1.2, -0.3, 0, 0, -0.7)); // carabine en bandoulière
          if (v === "garde") {
            o.camp.push(K.cyl(0.18, 0.18, 0.1, 0, y0 + 1.92, 0, 0, 0, 0, 8)); o.dark.push(K.box(0.18, 0.03, 0.3, 0.16, y0 + 1.88, 0));
            o.wsteel.push(K.box(0.05, 0.85, 0.04, 0.3, y0 + 2.0, 0.42, 0, 0, -0.5));
            return;
          }
          o.dark.push(K.cyl(0.16, 0.17, 0.16, 0, y0 + 1.94, 0, 0, 0, 0, 8));
          o.camp.push(K.box(0.36, 0.18, 0.36, 0, y0 + 2.14, 0, 0, PI / 4, 0)); // czapka
          o.wwood.push(K.cyl(0.03, 0.03, 3.0, 0.2, y0 + 2.4, 0.42, 0, 0, -0.25, 5));
          o.camp.push(K.box(0.45, 0.25, 0.02, 0.32, y0 + 3.62, 0.42, 0, 0, -0.25));
        },
      },
      "mon.elephant": {
        label: ["éléphant", "éléphants"],
        ids: ["3/aw/elephant", "3/aw/elephant_armored:armure", "3/aw/elephant_taran:belier", "3/aw/elephant_archer:archers", "3/aw/elephant_basibozuk:fusils"],
        glyph: "M2 11 V6 Q2 3 6 3 H9 Q12.5 3 12.5 7 V12 M5 11 V12.5 M9.5 9 V12.5",
        fall: { sh: [2.0, 1.15], flag: 8.2 },
        model(o, K, v) { // v3 elephant (corps, trompe, défenses, howdah, cornac) + variantes de howdah/armure
          elephantBody(o, K);
          o.camp.push(K.box(1.7, 0.08, 1.9, -0.2, 3.44, 0));
          o.wood.push(K.box(1.5, 0.7, 1.5, -0.3, 3.82, 0));
          for (const [x, z] of [[0.35, 0.65], [0.35, -0.65], [-0.95, 0.65], [-0.95, -0.65]]) o.wood.push(K.cyl(0.05, 0.05, 0.9, x, 4.6, z, 0, 0, 0, 4));
          o.camp.push(K.box(1.8, 0.14, 1.75, -0.3, 5.1, 0));
          if (v === "armure") { o.steel.push(K.box(2.4, 1.0, 0.06, 0, 2.4, 0.88), K.box(2.4, 1.0, 0.06, 0, 2.4, -0.88), K.box(0.08, 0.9, 0.8, 2.27, 2.95, 0)); }
          if (v === "belier") { o.dark.push(K.box(0.4, 0.7, 0.9, 2.4, 2.95, 0)); o.wood.push(K.cyl(0.14, 0.14, 2.2, 2.0, 3.35, 0, 0, 0, PI / 2, 6)); }
          if (v === "archers" || v === "fusils") for (const z of [0.4, -0.4]) {
            o.camp.push(K.box(0.3, 0.5, 0.3, -0.3, 4.5, z)); o.skin.push(K.box(0.22, 0.22, 0.22, -0.3, 4.9, z));
            if (v === "archers") o.wwood.push(K.arc(0.45, 0.03, -0.05, 4.6, z, 0, 0, -PI / 2, 0.55));
            else o.wwood.push(K.box(1.1, 0.06, 0.06, 0.25, 4.6, z));
          }
        },
      },
      "mon.elephant5": {
        label: ["éléphant d'appui", "éléphants d'appui"],
        ids: ["4/ind/elephant:mortier", "4/ind/elephant_armored:mitrailleuse"],
        glyph: "M2 11 V6 Q2 3 6 3 H9 Q12.5 3 12.5 7 V12 M4 2 H10 M7 2 L9 0",
        fall: { sh: [2.0, 1.15], flag: 7.4 },
        model(o, K, v) { // corps v3 + caparaçon de PLAQUES d'acier + plateforme plate ; arme selon variante
          elephantBody(o, K);
          for (const x of [-1.0, 0, 1.0]) o.steel.push(K.box(0.92, 1.2, 1.82, x, 2.5, 0));
          o.steel.push(K.box(0.9, 0.7, 1.12, 1.78, 3.0, 0));
          o.wood.push(K.box(2.2, 0.12, 2.0, -0.3, 3.46, 0)); // plateforme
          /* parapet de camp (intégration : distingue la plateforme du howdah v3 au P1, D 0,095 → ≥ 0,10) */
          o.camp.push(K.box(2.2, 0.5, 0.06, -0.3, 3.75, 1.0), K.box(2.2, 0.5, 0.06, -0.3, 3.75, -1.0));
          if (v === "mitrailleuse") { mg(o, K, 0.1, 3.95, 0, 0); return; }
          K.barrel(o.dark, 0.32, 0.26, 0.85, -0.5, 3.55, 0, 1.0, 10); // mortier trapu
          o.dark.push(K.box(0.7, 0.3, 0.7, -0.5, 3.65, 0));
        },
      },
      "mon.camel": {
        label: ["chameau armé", "chameaux armés"],
        ids: ["4/ps/camel_cannon", "4/tutu/camel_granedeer:grenade", "4/ps/camel_machinegun:mitrailleuse"],
        glyph: "M2 12 V8 Q4 5 7 7 Q9 3 11 6 V12 M8 4 L13 3",
        fall: { sh: [1.2, 0.5], flag: 6.2 },
        model(o, K, v) { // v3 camelgun (zamburak sur fourche) ; grenade : tube court relevé ; mitrailleuse : MG à bouclier, 2 cavaliers
          camel(o, K);
          K.man(o, 1.15, true);
          if (v === "mitrailleuse") { mg(o, K, -0.65, 2.75, 0, PI); o.camp.push(K.box(0.3, 0.7, 0.45, -0.65, 2.4, 0)); o.skin.push(K.box(0.24, 0.26, 0.24, -0.65, 2.9, 0)); return; }
          o.dark.push(K.cyl(0.03, 0.03, 0.45, 0.45, 2.55, 0, 0, 0, 0, 4));
          if (v === "grenade") { K.barrel(o.dark, 0.1, 0.09, 0.6, 0.3, 2.8, 0, 0.6, 8); return; }
          K.barrel(o.dark, 0.08, 0.065, 1.05, 0.05, 2.82, 0, 0.06, 8);
        },
      },
      "mon.tachanka": {
        label: ["tachanka", "tachankas", 1],
        ids: ["4/plu/tachanka"],
        glyph: "M1 9 H9 M3 12 A1.5 1.5 0 1 1 3 11.9 M8 12 A1.5 1.5 0 1 1 8 11.9 M9 7 H13",
        model(o, K) { // charrette 4 roues + 2 chevaux attelés devant + MG à bouclier tournée vers l'ARRIÈRE + servant assis
          const T = K.THREE;
          for (const x of [-0.75, 0.55]) for (const z of [0.62, -0.62]) K.wheel(o.wood, 0.45, x, z, 0.1, 10);
          o.camp.push(K.box(1.9, 0.45, 1.1, -0.1, 1.0, 0));
          o.wood.push(K.box(1.2, 0.08, 0.06, 1.45, 0.85, 0)); // timon
          for (const z of [0.38, -0.38]) {
            const h = { hide: [], dark: [], camp: [] }; steed(h, K, 0.8, "hide", null);
            const M = new T.Matrix4().makeTranslation(2.35, 0, z);
            for (const k in h) for (const g of h[k]) o[k].push(g.applyMatrix4(M));
          }
          mg(o, K, -0.55, 1.55, 0, PI);
          K.man(o, 0.62, true); // servant assis (bas du torse sur la caisse)
          o.dark.push(K.box(0.28, 0.12, 0.28, 0, 2.38, 0)); // casquette
        },
      },
      "mon.moto": {
        label: ["moto", "motos", 1],
        ids: ["5/motorcycle", "4/it/motorcycle:sidecar_ac", "4/ja/motorcycle:sidecar_lg"],
        glyph: "M3 12 A2 2 0 1 1 3 11.9 M11 12 A2 2 0 1 1 11 11.9 M3 10 L7 7 H10 L11 10",
        model(o, K, v) { // moto (2 roues, réservoir, guidon) + pilote casqué à lunettes ; side-car selon variante
          K.wheel(o.dark, 0.32, 0.75, 0, 0.12, 10); K.wheel(o.dark, 0.32, -0.75, 0, 0.12, 10);
          o.dark.push(K.box(1.3, 0.22, 0.2, 0, 0.62, 0)); o.camp.push(K.box(0.6, 0.32, 0.36, 0.28, 0.86, 0), K.box(0.4, 0.3, 0.5, 0.75, 0.95, 0, 0, 0, -0.3)); // réservoir + carénage
          o.hide.push(K.box(0.4, 0.32, 0.18, -0.5, 0.8, 0.22), K.box(0.4, 0.32, 0.18, -0.5, 0.8, -0.22)); // sacoches
          o.steel.push(K.box(0.06, 0.06, 0.6, 0.55, 1.12, 0), K.box(0.05, 0.5, 0.05, 0.62, 0.86, 0, 0, 0, 0.35));
          K.man(o, 0.35, true); o.dark.push(K.box(0.5, 0.16, 0.2, 0.2, 0.95, 0.2), K.box(0.5, 0.16, 0.2, 0.2, 0.95, -0.2)); // pilote + jambes
          o.steel.push(K.ball(0.18, 0, 2.12, 0, 1, 0.8, 1));
          o.bone.push(K.box(0.06, 0.08, 0.3, 0.15, 2.07, 0)); // lunettes
          if (!v) { o.dark.push(K.box(1.0, 0.07, 0.07, -0.12, 1.5, -0.3, 0, 0, 0.6)); return; }
          K.wheel(o.dark, 0.28, 0.2, 1.05, 0.12, 10);
          o.camp.push(K.box(1.3, 0.45, 0.6, 0.1, 0.7, 1.0, 0, 0, 0)); // nacelle
          o.camp.push(K.box(0.3, 0.6, 0.45, -0.1, 1.2, 1.0)); o.skin.push(K.box(0.24, 0.26, 0.24, -0.1, 1.65, 1.0));
          if (v === "sidecar_ac") { K.barrel(o.dark, 0.05, 0.04, 1.7, 0.2, 1.08, 1.0, 0.02, 6); o.dark.push(K.cyl(0.07, 0.07, 0.18, 1.85, 1.1, 1.0, 0, 0, PI / 2, 6)); }
          else K.barrel(o.dark, 0.08, 0.07, 0.6, 0.45, 1.05, 1.0, 0.7, 8);
        },
      },
    },
  };
})());
