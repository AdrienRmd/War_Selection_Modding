/* compose/units/infanterie.js — lane A — types inf.* (diorama-v4)
   Repère SOLDAT : sol y = 0, regard +x, z = largeur. Matériaux = SLOTS
   seulement (camp teinté par instance). Helpers LOCAUX (fermeture). */
DIO.units((() => {
  const PI = Math.PI;
  /* Corps paramétrable (variante de K.man) : torso = slot du torse, arms =
     slot des bras, raise = bras droit levé, puff = manches bouffantes,
     long = kaftan jusqu'aux genoux, lean = buste penché (rad), k = largeur. */
  const body = (o, K, p = {}) => {
    const t = p.torso || "camp", a = p.arms || t, k = p.k || 1, ln = p.lean || 0, dx = Math.sin(ln) * 0.45;
    if (p.legs !== false) o[p.legs || "dark"].push(K.box(0.28, 0.62, 0.42, 0, 0.31, 0));
    o[t].push(K.box(0.34 * k, p.long ? 1.3 : 0.92, 0.54 * k, dx * 0.5, p.long ? 0.89 : 1.08, 0, 0, 0, -ln));
    const aw = p.puff ? 0.3 : 0.2;
    o[a].push(p.raise ? K.box(0.18, 0.62, aw, -0.02 + dx, 1.86, 0.36) : K.box(0.2, 0.62, aw, 0.05 + dx, 1.12, 0.36, 0, 0, p.armF || 0));
    o[a].push(K.box(0.2, 0.62, aw, 0.05 + dx, 1.12, -0.36, 0, 0, p.armF || 0));
    o.skin.push(K.box(0.28, 0.3, 0.28, dx, 1.72, 0));
    return dx;
  };
  /* Bouclier rond (axe z) de camp + umbo d'acier. */
  const roundShield = (o, K, r, x, y, z) => { o.camp.push(K.cyl(r, r, 0.06, x, y, z, PI / 2, 0, 0, 12)); o.steel.push(K.ball(r * 0.25, x, y, z - Math.sign(z) * 0.04, 1, 1, 0.6)); };
  /* Hampe oblique (a = inclinaison depuis la verticale vers l'avant). */
  const pole = (o, K, len, a, gx, gy, z, slot = "wwood", r = 0.035) => {
    o[slot].push(K.cyl(r, r, len, gx + Math.sin(a) * (len / 2 - 0.6), gy + Math.cos(a) * (len / 2 - 0.6), z, 0, 0, -a, 5));
    return [gx + Math.sin(a) * (len - 0.6), gy + Math.cos(a) * (len - 0.6)];
  };
  const jingasa = (o, K, y = 1.92) => o.dark.push(K.cone(0.32, 0.16, 0, y, 0));
  const brimHat = (o, K, R = 0.31, slot = "dark") => o[slot].push(K.cyl(R, R, 0.03, 0, 1.89, 0, 0, 0, 0, 10), K.cyl(0.15, 0.17, 0.16, 0, 1.98, 0, 0, 0, 0, 8));
  const steelHelmet = (o, K) => o.steel.push(K.ball(0.21, 0, 1.88, 0, 1, 0.55, 1), K.cyl(0.27, 0.27, 0.02, 0, 1.86, 0, 0, 0, 0, 10));
  const prone = (o, K, x = 0, z = 0, cape = false) => { // tireur couché (hauteur ≤ 0,5)
    o.dark.push(K.box(0.62, 0.2, 0.36, x - 1.05, 0.12, z));
    o[cape ? "hide" : "camp"].push(K.box(0.92, 0.26, 0.52, x - 0.3, 0.17, z));
    o.skin.push(K.box(0.26, 0.24, 0.24, x + 0.28, 0.3, z));
    o.camp.push(K.box(0.5, 0.12, 0.14, x + 0.25, 0.12, z + 0.22), K.box(0.5, 0.12, 0.14, x + 0.25, 0.12, z - 0.22));
  };
  const gun = (o, K, len, x, y, z, a = 0, r = 0.03) => o.wsteel.push(K.cyl(r, r, len, x + Math.cos(a) * len / 2, y + Math.sin(a) * len / 2, z, 0, 0, -PI / 2 + a, 5));

  return {
    family: "infanterie",
    types: {
      "inf.stone": {
        label: ["guerrier", "guerriers"], ids: ["1/maceman", "1/warrior", "1/slinger:fronde"],
        glyph: "M4 12 L9 3 M8 2 a1.6 1.6 0 1 0 3 2",
        model(o, K, v) {
          body(o, K, { torso: "skin", raise: true, legs: "skin" });
          o.hide.push(K.box(0.4, 0.3, 0.58, 0, 0.66, 0)); // pagne
          o.camp.push(K.box(0.24, 0.1, 0.22, -0.02, 1.95, 0.36)); // brassard
          o.hide.push(K.ball(0.22, -0.04, 1.9, 0, 1.1, 0.8, 1.15)); // cheveux en boule
          if (v === "fronde") {
            o.hide.push(K.arc(0.32, 0.03, 0.05, 2.55, 0.36, PI / 2, 0, 0), K.ball(0.16, -0.1, 0.9, -0.36, 1, 1.2, 0.8));
            o.grey.push(K.ball(0.07, 0.05, 2.9, 0.36));
          } else {
            // massue noueuse levée (1/warrior n'a pas de clé de variante dans le contrat : même modèle)
            o.wwood.push(K.cyl(0.09, 0.035, 0.9, 0.05, 2.45, 0.36, 0, 0, 0.25, 6));
            o.wwood.push(K.ball(0.12, 0.17, 2.85, 0.36));
          }
        },
      },
      "inf.sword": {
        label: ["épéiste", "épéistes"], ids: ["2/e/swordman", "2/e/legioneer:scutum", "2/e/axeman:hache"],
        glyph: "M7 1.5 V10 M5 9 H9 M7 10 V12.5",
        model(o, K, v) {
          body(o, K);
          o.steel.push(K.ball(0.19, 0, 1.9, 0, 1, 0.7, 1), K.box(0.42, 0.24, 0.05, -0.02, 2.1, 0)); // casque à crête
          if (v === "hache") { o.wwood.push(K.cyl(0.035, 0.035, 1.1, 0.3, 1.45, 0.36, 0, 0, -0.35, 5)); o.wsteel.push(K.box(0.08, 0.32, 0.26, 0.52, 1.95, 0.36, 0, 0, -0.35)); return; }
          if (v === "scutum") { o.camp.push(K.box(0.08, 1.0, 0.65, 0.3, 1.05, -0.42)); o.steel.push(K.box(0.06, 0.12, 0.3, 0.12, 1.75, 0.15)); }
          else roundShield(o, K, 0.4, 0.26, 1.15, -0.42);
          o.wsteel.push(K.box(0.6, 0.06, 0.04, 0.55, 1.0, 0.36));
        },
      },
      "inf.spear": {
        label: ["lancier", "lanciers"], ids: ["2/a/lance_knight", "2/e/lance_knight", "2/a/lance_knight_heavy:lourd", "2/e/lance_knight_heavy:lourd", "3/aw/azap:azap"],
        glyph: "M7 1.5 V12.5 M5.5 3.5 L7 1.5 L8.5 3.5 M4 8 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0",
        model(o, K, v) {
          body(o, K);
          if (v === "lourd") o.steel.push(K.box(0.38, 0.6, 0.58, 0, 1.25, 0));
          o.wwood.push(K.cyl(0.035, 0.035, 2.9, 0.28, 1.55, 0.36, 0, 0, -0.14, 5));
          o.wsteel.push(K.cone(0.07, 0.3, 0.48, 3.08, 0.36, 0, 0, -0.14));
          roundShield(o, K, v === "lourd" ? 0.46 : 0.36, 0.26, 1.18, -0.4);
          if (v === "azap") o.bone.push(K.cyl(0.13, 0.17, 0.32, -0.02, 2.0, 0, 0, 0, 0.15, 8));
          else o.steel.push(K.cone(0.18, 0.3, 0, 2.02, 0));
        },
      },
      "inf.ashigaru": {
        label: ["ashigaru", "ashigarus"], ids: ["3/ae/asigaru-yari", "3/ae/asigaru"],
        glyph: "M2 9 L12 5 M7 1.5 V5 M5 1.5 H9 V4 H5",
        model(o, K) {
          body(o, K);
          jingasa(o, K);
          o.wood.push(K.cyl(0.02, 0.02, 1.1, -0.28, 2.0, 0, 0, 0, 0, 4));
          o.camp.push(K.box(0.03, 0.6, 0.35, -0.3, 2.3, 0)); // sashimono
          const a = PI / 2 - 0.2; // yari 4,2 m tenu bas
          o.wwood.push(K.cyl(0.03, 0.03, 4.2, 0.15 + Math.sin(a) * 1.5, 1.05 + Math.cos(a) * 1.5, 0.36, 0, 0, -a, 5));
          o.wsteel.push(K.cone(0.05, 0.3, 0.15 + Math.sin(a) * 3.7, 1.05 + Math.cos(a) * 3.7, 0.36, 0, 0, -a));
        },
      },
      "inf.samurai": {
        label: ["samouraï", "samouraïs"], ids: ["3/ae/samurai"],
        glyph: "M3 12 L11 2 M4 4 L7 7 M10 4 L7 7",
        model(o, K) {
          body(o, K, { raise: true });
          o.camp.push(K.box(0.18, 0.04, 0.3, -0.02, 1.98, 0.48), K.box(0.3, 0.06, 0.25, 0, 1.52, -0.42)); // sode
          o.camp.push(K.box(0.3, 0.25, 0.08, 0, 1.52, 0.42));
          o.dark.push(K.ball(0.2, 0, 1.92, 0, 1.05, 0.65, 1.05), K.cyl(0.3, 0.3, 0.04, 0, 1.84, 0, 0.15, 0, 0, 10)); // kabuto
          o.wsteel.push(K.box(0.04, 0.42, 0.04, 0.16, 2.2, 0.12, 0.5, 0, -0.35), K.box(0.04, 0.42, 0.04, 0.16, 2.2, -0.12, -0.5, 0, -0.35)); // cornes en V
          o.wsteel.push(K.box(0.05, 1.05, 0.05, 0.25, 2.65, 0.3, 0.2, 0, -0.45)); // katana levé à deux mains
          o.camp.push(K.box(0.18, 0.6, 0.16, 0.02, 1.86, 0.12, 0.4));
        },
      },
      "inf.pike": {
        label: ["piquier", "piquiers"], ids: ["3/ee/pikeman", "3/ew/pikeman"],
        glyph: "M3 12 L11 2 M9 2 L11 2 L11 4",
        model(o, K) { K.legacy("pikeman")(o); },
      },
      "inf.halberd": {
        label: ["hallebardier", "hallebardiers"], ids: ["3/ee/halberdier", "3/ew/halberdier"],
        glyph: "M6 1.5 V12.5 M6 3 H10 V6.5 H6",
        model(o, K) {
          body(o, K);
          o.steel.push(K.box(0.4, 0.62, 0.6, 0.02, 1.25, 0)); // cuirasse
          o.dark.push(K.cyl(0.27, 0.27, 0.03, 0, 1.9, 0, 0, 0, 0, 10), K.cyl(0.14, 0.16, 0.22, 0, 2.0, 0, 0, 0, 0, 8));
          o.wwood.push(K.cyl(0.035, 0.035, 2.6, 0.22, 1.3, 0.36, 0, 0, 0, 5));
          o.wsteel.push(K.box(0.34, 0.26, 0.04, 0.38, 2.36, 0.36), K.box(0.14, 0.1, 0.04, 0.04, 2.36, 0.36), K.cone(0.05, 0.3, 0.22, 2.75, 0.36));
        },
      },
      "inf.shock": {
        label: ["fantassin de choc", "fantassins de choc"], ids: ["3/ew/landsknecht", "3/ee/landsknecht", "3/ew/morgenstern:masse", "3/ee/pernatch:masse", "3/ee/militiaman:masse"],
        glyph: "M2 11 L12 3 M4 7 L7 10",
        model(o, K, v) {
          body(o, K, { puff: true });
          if (v === "masse") {
            o.steel.push(K.cyl(0.2, 0.24, 0.14, 0, 1.93, 0, 0, 0, 0, 8), K.box(0.6, 0.04, 0.3, 0, 1.88, 0));
            o.wwood.push(K.cyl(0.03, 0.03, 0.9, 0.3, 1.6, 0.4, 0, 0, -0.5, 5));
            o.wsteel.push(K.ball(0.14, 0.52, 2.0, 0.4), K.cone(0.04, 0.12, 0.52, 2.17, 0.4));
          } else {
            o.camp.push(K.cyl(0.26, 0.26, 0.08, 0.03, 1.9, 0, 0, 0, 0.2, 10)); // béret
            o.bone.push(K.box(0.5, 0.05, 0.1, -0.18, 2.05, 0.12, 0, 0, 0.5)); // plume
            o.wsteel.push(K.box(0.07, 1.7, 0.05, -0.2, 2.15, 0.3, 0, 0, 0.9), K.box(0.06, 0.05, 0.36, 0.17, 1.85, 0.3)); // épée à deux mains à l'épaule
          }
        },
      },
      "inf.janissary": {
        label: ["janissaire", "janissaires"], ids: ["3/aw/janissary"],
        glyph: "M5 2 L9 2 L8 7 L6 7 Z M7 7 V12.5",
        model(o, K) {
          body(o, K);
          o.bone.push(K.cyl(0.13, 0.16, 0.55, -0.02, 2.12, 0, 0, 0, 0.12, 8), K.box(0.4, 0.55, 0.06, -0.26, 1.95, 0, 0, 0, -0.25)); // börk + pan
          o.wsteel.push(K.arc(0.32, 0.025, 0.25, 0.95, 0.36, 0, 0, 0.4, 0.6)); // yatagan
          o.wwood.push(K.cyl(0.03, 0.03, 1.55, -0.2, 1.3, 0, 0.75, 0, 0, 5)); // mousquet dans le dos
        },
      },
      "inf.archer": {
        label: ["archer", "archers"], ids: ["2/a/archer_light", "2/e/archer", "2/a/archer_heavy:lourd", "3/ae/bowman:yumi"],
        glyph: "M5 2 Q12 7 5 12 M5 2 V12",
        model(o, K, v) {
          body(o, K);
          if (v === "yumi") { o.wwood.push(K.arc(1.0, 0.045, 0.05, 1.55, 0.34, 0, 0, -PI / 2, 0.42)); jingasa(o, K); }
          else o.wwood.push(K.arc(0.6, 0.05, 0.05, 1.3, 0.34, 0, 0, -PI / 2, 0.6));
          o.wood.push(K.box(0.14, 0.6, 0.14, -0.24, 1.3, 0.12, 0.3, 0, 0));
          if (v === "lourd") o.steel.push(K.box(0.38, 0.6, 0.58, 0, 1.25, 0), K.cone(0.18, 0.32, 0, 2.03, 0));
          else if (v !== "yumi") o.hide.push(K.ball(0.18, 0, 1.88, 0, 1, 0.6, 1));
        },
      },
      "inf.longbow": {
        label: ["archer long", "archers longs"], ids: ["3/ew/longbow"],
        glyph: "M4 1 Q13 7 4 13 M4 1 V13",
        model(o, K) {
          K.legacy("longbow")(o);
          o.dark.push(K.cyl(0.3, 0.3, 0.03, 0, 1.97, 0, 0, 0, 0.12, 10));
          o.wood.push(K.cyl(0.03, 0.05, 0.9, 0.75, 0.35, 0.25, 0, 0, -0.7, 4), K.cyl(0.03, 0.05, 0.9, 0.75, 0.35, -0.25, 0, 0, -0.7, 4)); // pieux
        },
      },
      "inf.crossbow": {
        label: ["arbalétrier", "arbalétriers"], ids: ["3/ee/crossbow", "3/ae/chokonu:repetition"],
        glyph: "M2 7 H12 M7 2 V12",
        model(o, K, v) {
          K.legacy("crossbow")(o);
          o.camp.push(K.box(0.08, 0.9, 0.6, -0.3, 1.25, 0, 0, 0, 0.15)); // pavois dans le dos
          if (v === "repetition") { o.wood.push(K.box(0.3, 0.1, 0.1, 0.55, 1.45, 0.12)); o.dark.push(K.cyl(0.32, 0.32, 0.03, 0, 1.97, 0, 0, 0, 0, 10)); }
        },
      },
      "inf.musket": {
        label: ["mousquetaire", "mousquetaires"], ids: ["3/ew/musketeer", "3/ae/arquebusier:asie", "3/ee/strelets:strelets", "3/aw/sarbaz:turban", "3/aw/basibozuk:turban"],
        glyph: "M2 9 L12 5 M4 13 L5 7",
        model(o, K, v) {
          body(o, K, { long: v === "strelets" });
          o.wsteel.push(K.cyl(0.035, 0.035, 1.5, 0.78, 1.52, 0.22, 0, 0, -PI / 2 + 0.08, 5));
          o.wwood.push(K.box(0.42, 0.11, 0.08, 0.06, 1.47, 0.22));
          o.wood.push(K.cyl(0.025, 0.025, 1.2, 1.05, 0.65, 0.22, 0, 0, -0.12, 4), K.box(0.04, 0.14, 0.14, 1.12, 1.27, 0.22)); // fourquine
          if (v === "asie") jingasa(o, K);
          else if (v === "turban") o.bone.push(K.ball(0.2, 0, 1.94, 0, 1, 0.65, 1));
          else if (v === "strelets") { o.camp.push(K.cyl(0.15, 0.17, 0.25, 0, 1.98, 0, 0, 0, 0, 8)); o.wwood.push(K.cyl(0.03, 0.03, 1.5, -0.25, 1.4, 0, 0, 0, 0.3, 5)); o.wsteel.push(K.box(0.05, 0.4, 0.2, -0.05, 2.05, 0, 0, 0, 0.3)); }
          else brimHat(o, K, 0.31);
        },
      },
      "inf.grenadier": {
        label: ["grenadier", "grenadiers"], ids: ["3/ee/grenadier", "3/ew/grenadier"],
        glyph: "M7 4 a3 3 0 1 0 0.1 0 M7 4 L9 1",
        model(o, K) {
          K.legacy("grenadier")(o);
          o.camp.push(K.box(0.06, 0.5, 0.26, 0.1, 2.2, 0)); // mitre haute
          o.dark.push(K.box(0.22, 0.2, 0.12, -0.2, 0.95, -0.3)); // giberne
        },
      },
      "inf.melee5": {
        label: ["fantassin", "fantassins"], ids: ["4/chn/soldier", "4/chn/militia:milice", "4/ind/skywalker:sikh"],
        glyph: "M2 10 L12 4 M10 3 L12 4 L11 6",
        model(o, K, v) {
          body(o, K, { raise: v === "sikh" });
          if (v === "sikh") {
            o.bone.push(K.cyl(0.17, 0.2, 0.42, 0, 2.06, 0, 0, 0, 0, 8));
            o.wsteel.push(K.arc(0.45, 0.025, -0.02, 2.55, 0.36, PI / 2, 0, 0.6, 0.5));
            o.dark.push(K.cyl(0.24, 0.24, 0.05, 0.22, 1.2, -0.42, PI / 2, 0, 0, 10));
            return;
          }
          if (v === "milice") { o.bone.push(K.cone(0.38, 0.22, 0, 1.98, 0)); o.wsteel.push(K.arc(0.4, 0.025, 0.5, 1.2, 0.36, PI / 2, 0, -0.9, 0.5)); return; }
          o.dark.push(K.cyl(0.17, 0.17, 0.12, 0, 1.92, 0, 0, 0, 0, 8), K.box(0.16, 0.03, 0.26, 0.18, 1.88, 0)); // casquette
          gun(o, K, 1.3, 0.0, 1.25, 0, 0.5); // fusil croisé devant
          o.wsteel.push(K.box(0.35, 0.03, 0.03, 1.25, 1.88, 0, 0, 0, 0.5));
        },
      },
      "inf.rifle": {
        label: ["fusilier", "fusiliers"], ids: ["5/soldier", "5/plu/soldier", "4/ps/immortal:age5", "4/it/stormtrooper:arditi"],
        glyph: "M1 7 H13 M3 7 V10",
        model(o, K, v) {
          body(o, K, { armF: -1.25 });
          o.dark.push(K.box(0.36, 0.5, 0.06, 0.02, 1.2, 0.28, 0.55), K.box(0.36, 0.5, 0.06, 0.02, 1.2, -0.28, -0.55)); // cartouchières en X
          gun(o, K, 1.25, 0.05, 1.5, 0.12); // fusil épaulé horizontal
          o.wwood.push(K.box(0.3, 0.1, 0.07, 0.15, 1.46, 0.12));
          if (v === "age5") o.dark.push(K.cyl(0.15, 0.15, 0.18, 0, 1.95, 0, 0, 0, 0, 8));
          else if (v === "arditi") { o.dark.push(K.cyl(0.12, 0.15, 0.2, 0, 1.96, 0, 0, 0, 0, 8)); o.wsteel.push(K.box(0.04, 0.3, 0.04, 0.05, 0.8, 0.3)); }
          else steelHelmet(o, K);
        },
      },
      "inf.sniper": {
        label: ["tireur d'élite", "tireurs d'élite"], ids: ["5/ranger", "5/tutu/ranger"],
        glyph: "M1 9 H13 M7 7 H10",
        fall: { flag: 3.6 },
        model(o, K) {
          prone(o, K, 0, 0, false);
          o.hide.push(K.box(1.4, 0.06, 0.8, -0.35, 0.33, 0)); // cape de camouflage
          gun(o, K, 1.5, 0.15, 0.28, 0.12);
          o.dark.push(K.cyl(0.04, 0.04, 0.25, 0.55, 0.36, 0.12, 0, 0, PI / 2, 6)); // lunette
        },
      },
      "inf.smg": {
        label: ["tireur au PM", "tireurs au PM"], ids: ["5/submachine", "5/plu/partyman:partisan"],
        glyph: "M2 7 H10 M6 7 a2 2 0 1 0 0.1 0",
        model(o, K, v) {
          body(o, K, { lean: 0.25, k: v === "partisan" ? 1.15 : 1, armF: -0.9 });
          gun(o, K, 0.6, 0.3, 1.4, 0, 0, 0.04);
          o.dark.push(K.cyl(0.09, 0.09, 0.08, 0.6, 1.3, 0, PI / 2, 0, 0, 8)); // tambour
          if (v === "partisan") o.hide.push(K.box(0.36, 0.22, 0.4, 0.12, 1.96, 0), K.box(0.06, 0.26, 0.42, 0.12, 1.78, 0, 0, 0, 0));
          else { o.steel.push(K.ball(0.21, 0.12, 1.88, 0, 1, 0.55, 1)); }
        },
      },
      "inf.mg": {
        label: ["mitrailleur", "mitrailleurs"], ids: ["5/machinegunner", "5/gb/machinegunner:leger"],
        glyph: "M2 8 H12 M5 8 L3 12 M5 8 L7 12",
        fall: { flag: 3.8 },
        model(o, K, v) {
          if (v === "leger") {
            prone(o, K, -0.3, 0);
            gun(o, K, 1.1, 0.2, 0.32, 0.12, 0, 0.04);
            o.dark.push(K.box(0.04, 0.32, 0.04, 1.1, 0.16, 0.2, 0.3), K.box(0.04, 0.32, 0.04, 1.1, 0.16, 0.04, -0.3), K.box(0.14, 0.05, 0.22, 0.45, 0.44, 0.12, 0, 0, 0.3));
            return;
          }
          prone(o, K, -0.4, 0.35);
          o.dark.push(K.cyl(0.08, 0.08, 1.1, 0.75, 0.55, 0.35, 0, 0, PI / 2, 8)); // manchon
          for (const [rx, rz] of [[0.5, 0], [-0.5, 0]]) o.dark.push(K.box(0.04, 0.6, 0.04, 0.55, 0.27, 0.35 + rz * 0.6, rx, 0, 0));
          o.dark.push(K.box(0.6, 0.04, 0.04, 0.3, 0.27, 0.35, 0, 0, 0.5));
          o.steel.push(K.box(0.04, 0.45, 0.5, 1.0, 0.65, 0.35));
          // 2e servant agenouillé + caisse
          o.dark.push(K.box(0.5, 0.25, 0.4, -0.2, 0.15, -0.55));
          o.camp.push(K.box(0.34, 0.7, 0.5, -0.25, 0.65, -0.55));
          o.skin.push(K.box(0.26, 0.28, 0.26, -0.25, 1.14, -0.55));
          o.steel.push(K.ball(0.2, -0.25, 1.28, -0.55, 1, 0.55, 1));
          o.wood.push(K.box(0.4, 0.25, 0.3, 0.25, 0.13, -0.6));
        },
      },
      "inf.antitank": {
        label: ["antichar", "antichars"], ids: ["5/atr", "5/faustpatrone:faust"],
        glyph: "M1 8 H13 M11 6 V10",
        model(o, K, v) {
          if (v === "faust") {
            body(o, K, { armF: -1.3 });
            steelHelmet(o, K);
            o.dark.push(K.cyl(0.05, 0.05, 1.0, 0.15, 1.72, 0.3, 0, 0, PI / 2, 6), K.cone(0.1, 0.3, 0.8, 1.72, 0.3, 0, 0, -PI / 2));
            return;
          }
          prone(o, K, -0.4, 0);
          o.dark.push(K.cyl(0.04, 0.04, 1.8, 0.65, 0.3, 0.12, 0, 0, PI / 2, 6), K.cyl(0.07, 0.07, 0.18, 1.55, 0.3, 0.12, 0, 0, PI / 2, 6));
          o.dark.push(K.box(0.04, 0.32, 0.04, 1.2, 0.15, 0.25, 0.4), K.box(0.04, 0.32, 0.04, 1.2, 0.15, 0.0, -0.4));
          o.steel.push(K.ball(0.18, -0.1, 0.42, 0, 1, 0.55, 1));
        },
      },
      "inf.flame": {
        label: ["lance-flammes", "lance-flammes"], ids: ["4/de/godofhellfire", "4/de/firewatch_heavy:armure"],
        glyph: "M2 10 H7 M7 10 Q10 6 13 9 Q10 12 7 10",
        model(o, K, v) {
          body(o, K, { k: v === "armure" ? 1.2 : 1 });
          o.dark.push(K.cyl(0.13, 0.13, 0.6, -0.32, 1.2, 0.15, 0, 0, 0, 8), K.cyl(0.13, 0.13, 0.6, -0.32, 1.2, -0.15, 0, 0, 0, 8)); // réservoirs
          o.wsteel.push(K.cyl(0.03, 0.04, 0.9, 0.55, 0.95, 0.3, 0, 0, -PI / 2 + 0.25, 5)); // lance basse
          o.dark.push(K.ball(0.16, 0.12, 1.7, 0, 1, 1, 1), K.cyl(0.06, 0.06, 0.12, 0.28, 1.62, 0, 0, 0, PI / 2, 6)); // masque + filtre
          if (v === "armure") o.steel.push(K.box(0.45, 0.7, 0.7, 0.04, 1.2, 0), K.cyl(0.22, 0.25, 0.25, 0, 1.92, 0, 0, 0, 0, 8));
        },
      },
      "inf.handram": {
        label: ["bélier à main", "béliers à main"], ids: ["2/a/handram"],
        glyph: "M1 7 H12 M12 5 V9",
        model(o, K) {
          for (const [x, z] of [[0.35, 0.35], [0.35, -0.35], [-0.35, 0.35], [-0.35, -0.35]]) {
            o.dark.push(K.box(0.22, 0.62, 0.3, x, 0.31, z));
            o.camp.push(K.box(0.26, 0.8, 0.36, x, 1.02, z));
            o.skin.push(K.box(0.22, 0.24, 0.22, x, 1.55, z));
          }
          o.wood.push(K.cyl(0.18, 0.18, 3.2, 0.6, 1.3, 0, 0, 0, PI / 2, 8)); // tronc
          o.dark.push(K.cyl(0.22, 0.2, 0.3, 2.3, 1.3, 0, 0, 0, PI / 2, 8)); // tête
        },
      },
    },
  };
})());
