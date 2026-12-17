/* compose/fx/_core.js — primitives d'effet (diorama-v4, §3.4).
   Fragment de script évalué dans SCENE (navigateur) et dans Node (vm, sans
   THREE : seule la liste des primitives sert à la validation).
   DÉTERMINISTE (hrand, aucun Math.random) et SCRUBBABLE : emit() ne fait
   qu'enregistrer des événements datés pendant la construction du plan ;
   render(t) est une fonction pure de t qui pousse des points dans le nuage
   fx v3 (un seul draw call). flash/boom/crater/shake réutilisent les
   tableaux v3 (flashes, booms, quakes) via flush(). */
const FXCORE = (() => {
  const P1 = {}, events = [], logs = [], pend = { boom: [], shake: [] };
  let seq = 0;
  const C = {};
  const col = (tok, def) => {
    const k = tok || def;
    return C[k] || (C[k] = new THREE.Color(DIO.TOKENS[k] || DIO.TOKENS[def]));
  };
  const H = (e, k) => hrand(e.seed, k);
  /* Repère local : fwd = direction source → point (horizontale), side = ⟂. */
  const frame = (e) => {
    if (e.fw) return e;
    let dx = e.at.x - e.from.x, dz = e.at.z - e.from.z;
    const l = Math.hypot(dx, dz) || 1;
    e.fw = [dx / l, dz / l]; e.sd = [-dz / l, dx / l]; e.dist = Math.hypot(e.at.x - e.from.x, e.at.y - e.from.y, e.at.z - e.from.z);
    return e;
  };
  /* ── Primitives P1 : (e, s) → points ; s = âge en secondes ── */
  P1.dust = { life: (a) => a.life || 1.2, draw(e, s) {
    const a = e.a, n = a.n || 8, size = a.size || 0.4, rise = a.rise ?? 0.8, life = a.life || 1.2, q = s / life, c = col(a.color, "stone");
    for (let k = 0; k < n; k++) {
      let x = e.at.x, z = e.at.z;
      const ang = H(e, k) * Math.PI * 2, r = (0.15 + q * 1.1) * (0.4 + size) * (0.4 + H(e, k + 50));
      if (a.shape === "ring") { x += Math.cos(ang) * (0.3 + q * 2.4); z += Math.sin(ang) * (0.3 + q * 2.4); }
      else if (a.shape === "trail") { const b = H(e, k + 90) * 3; x -= e.fw[0] * b; z -= e.fw[1] * b; x += Math.cos(ang) * r * 0.5; z += Math.sin(ang) * r * 0.5; }
      else { x += Math.cos(ang) * r; z += Math.sin(ang) * r; }
      const y = 0.1 + rise * (0.4 + 0.6 * H(e, k + 20)) * Math.sin(Math.min(1, q * 1.6) * Math.PI * 0.5) * (1 - 0.45 * q);
      fx(x, y, z, c, 0.62 * (1 - q), size * (0.6 + q * 1.4));
    }
  } };
  P1.sparks = { life: () => 0.32, draw(e, s) {
    const a = e.a, n = a.n || 8, sp = a.speed || 3, dir = a.dir || "fan", c = col(a.color, "spark"), q = s / 0.32;
    for (let k = 0; k < n; k++) {
      let vx, vy, vz;
      if (dir === "fwd") { const f = sp * (0.7 + 0.6 * H(e, k)), l = (H(e, k + 7) - 0.5) * (a.lat ?? 0.4) * 2; vx = e.fw[0] * f + e.sd[0] * l; vz = e.fw[1] * f + e.sd[1] * l; vy = 0.6 * H(e, k + 3); }
      else if (dir === "down") { const ang = H(e, k) * 6.283; vx = Math.cos(ang) * 1.2; vz = Math.sin(ang) * 1.2; vy = -2 - H(e, k + 3); }
      else { const ang = H(e, k) * 6.283; vx = Math.cos(ang) * sp; vz = Math.sin(ang) * sp; vy = (a.up ?? 1.2) * (0.5 + H(e, k + 3)); }
      let y = e.at.y + vy * s - 4.9 * s * s;
      if (y < 0.05) y = 0.05 + Math.abs(y - 0.05) * 0.3; // rebond au sol
      fx(e.at.x + vx * s, y, e.at.z + vz * s, c, 1 - q * 0.8, 0.13);
    }
  } };
  P1.splinters = { life: () => 1.0, draw(e, s) {
    const a = e.a, n = a.n || 8, sp = a.speed || 3, c = col(a.color, "wood");
    const back = a.back ? -1 : 0;
    for (let k = 0; k < n; k++) {
      const ang = H(e, k) * 6.283, f = sp * (0.4 + 0.6 * H(e, k + 5));
      const vx = Math.cos(ang) * f + back * e.fw[0] * sp, vz = Math.sin(ang) * f + back * e.fw[1] * sp, vy = (a.rise ?? 1) * 4 * (0.5 + H(e, k + 9));
      const y = Math.max(0.06, e.at.y + vy * s - 4.9 * s * s);
      fx(e.at.x + vx * Math.min(s, 0.8), y, e.at.z + vz * Math.min(s, 0.8), c, 0.95 * (1 - s), 0.14);
    }
  } };
  P1.smoke = { life: (a) => a.life || 2, draw(e, s) {
    const a = e.a, n = a.n || 4, size = a.size || 0.8, life = a.life || 2, q = s / life, d = a.drift || [0, 0.3, 0.3], c = col(a.color, "ink");
    const o = a.at === "from" ? e.from : e.at;
    for (let k = 0; k < n; k++) {
      const j = (H(e, k) - 0.5) * size * 1.2, jz = (H(e, k + 11) - 0.5) * size * 1.2;
      fx(o.x + j + d[0] * s + e.fw[0] * k * (a.line || 0), o.y + 0.2 + d[1] * s + H(e, k + 3) * 0.3, o.z + jz + d[2] * s + e.fw[1] * k * (a.line || 0) + e.sd[1] * 0, c, 0.5 * (1 - q), size * (0.7 + q * 1.6));
    }
  } };
  P1.ring = { life: (a) => a.life || 0.6, draw(e, s) {
    const a = e.a, life = a.life || 0.6, q = s / life, R = (a.r || 3) * (a.wall ? Math.min(q, 0.35) / 0.35 * 0.5 : q), c = col(a.color, "stone");
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * 6.283;
      if (a.wall && Math.cos(ang) * e.fw[0] + Math.sin(ang) * e.fw[1] > 0.2) continue; // s'arrête sur le front
      fx(e.at.x + Math.cos(ang) * R, 0.15, e.at.z + Math.sin(ang) * R, c, 0.7 * (1 - q), 0.35);
    }
  } };
  P1.slash = { life: (a) => a.life || 0.15, draw(e, s) {
    const a = e.a, life = a.life || 0.15, q = s / life, R = (a.d || 1.2) / 2, c = col(a.color, "bone");
    const cx = e.at.x - e.fw[0] * 0.3, cz = e.at.z - e.fw[1] * 0.3, cy = 1.3, sweep = Math.min(1, q * 1.6);
    for (let k = 0; k <= 16; k++) {
      const u = k / 16; if (u > sweep) break;
      const ang = Math.PI * u;
      let x, y, z;
      if (a.axis === "v") { x = cx + e.fw[0] * Math.sin(ang) * R; z = cz + e.fw[1] * Math.sin(ang) * R; y = cy + Math.cos(ang) * R; }
      else { x = cx + e.fw[0] * Math.sin(ang) * R + e.sd[0] * Math.cos(ang) * R; z = cz + e.fw[1] * Math.sin(ang) * R + e.sd[1] * Math.cos(ang) * R; y = cy; }
      fx(x, y, z, c, 0.95 * (1 - q * 0.7), 0.16 + 0.08 * (1 - u));
    }
  } };
  P1.fire = { life: (a) => a.life || 1.2, draw(e, s) {
    const a = e.a, n = a.n || 8, size = a.size || 0.5, life = a.life || 1.2, q = s / life;
    for (let k = 0; k < n; k++) {
      const ph = (s * 1.8 + H(e, k)) % 1;
      fx(e.at.x + (H(e, k + 4) - 0.5) * size * 2, 0.1 + ph * size * 2.2, e.at.z + (H(e, k + 8) - 0.5) * size * 2, col(ph < 0.4 ? "fire" : "fire2"), 0.9 * (1 - ph) * (1 - q * 0.6), size * (1 - ph * 0.5));
    }
  } };
  P1.stream = { life: (a) => a.life || 0.9, draw(e, s) {
    const a = e.a, n = a.n || 20, life = a.life || 0.9, k0 = (a.k || [0.15, 0.7])[0], k1 = (a.k || [0.15, 0.7])[1];
    const L = Math.min(a.len || 8, e.dist || 8), fade = s > life - 0.15 ? (life - s) / 0.15 : 1;
    for (let k = 0; k < n; k++) {
      const u = (s * 2.2 + k / n) % 1, d = u * L, sw = (H(e, k) - 0.5) * u * 0.9;
      fx(e.from.x + e.fw[0] * d + e.sd[0] * sw, e.from.y + (e.at.y - e.from.y) * (d / (e.dist || 1)) + Math.sin(u * Math.PI) * 0.35, e.from.z + e.fw[1] * d + e.sd[1] * sw,
        col(u < 0.35 ? "fire" : "fire2"), 0.95 * fade, k0 + (k1 - k0) * u);
    }
  } };
  /* P2 implémentée simplement (nuage bas) ; recoil / lunge : animations (anim()). */
  P1.gas = { p2: true, life: (a) => a.life || 6, draw(e, s) {
    const a = e.a, n = a.n || 12, life = a.life || 6, q = s / life, r0 = a.r0 || 0.6, r1 = a.r1 || 2.2, c = col(a.color, "bone");
    for (let k = 0; k < n; k++) {
      const ang = H(e, k) * 6.283, r = (0.3 + q * 2.5) * (0.5 + H(e, k + 3));
      fx(e.at.x + Math.cos(ang) * r, 0.3 + H(e, k + 6) * 0.9, e.at.z + Math.sin(ang) * r + (a.drift || 2) * q, c, 0.35 * (1 - q), r0 + (r1 - r0) * q);
    }
  } };
  const IMMEDIATE = { flash: 1, boom: 1, crater: 1, shake: 1 };
  /* P2 (vague B) : recoil / lunge = ANIMATIONS du corps des soldats de la
     formation source (aucun point émis). Enregistrées datées pendant le plan,
     lues par anim(key, t) : fonction pure de t (scrub exact). La géométrie
     d'un type est fusionnée par slot : on anime le SOLDAT entier (translation
     le long du front + tangage), jamais une pièce isolée. */
  const NOOP = { recoil: 1, lunge: 1 };
  const anims = new Map(); // formation key → [{p, t0, t1, a}] triés par t0
  let animSorted = true, animMs = 0;
  const kick = (u) => (u < 0.15 ? u / 0.15 : Math.pow(1 - (u - 0.15) / 0.85, 2));
  const AN = { dx: 0, pitch: 0, lunge: 0, ranks: 0 };
  /* Engins roulants / montés : poussière et fumée d'échappement PENDANT LA
     MARCHE (vague B, liste « après » n° 3). Points du nuage fx, f(t). */
  const rollers = [];
  let rollN = 0;
  const P3 = (v) => ({ x: v.x, y: v.y, z: v.z });
  const RP = { x: 0, y: 0, z: 0 };
  /* Traînée de marche : chaque point a une phase ph = frac(t·rate + h(i,k)) ;
     il naît à l'arrière de l'engin et s'éloigne/monte/pâlit avec ph. */
  function drawRoll(r, t) {
    const { src } = r, N = Math.min(src.n, 24), fw = src.face;
    for (const it of r.list) {
      const n = it.n || 3, len = it.len || 2.5, rate = it.rate || 1.4, size = it.size || 0.4, c = col(it.color, it.p === "smoke" ? "ink" : "stone");
      const back = it.back ?? 0.9, y0 = it.y ?? 0.15, rise = it.rise ?? (it.p === "smoke" ? 1.2 : 0.5), a0 = it.alpha ?? (it.p === "smoke" ? 0.42 : 0.5);
      for (let i = 0; i < N; i++) {
        if (!src.pos(i, t, RP)) continue;
        for (let k = 0; k < n; k++) {
          const h = hrand(r.seed + i * 31, k), ph = (t * rate + h) % 1;
          const lat = (hrand(r.seed + i * 31, k + 40) - 0.5) * (it.wide || 0.8);
          fx(RP.x - fw * (back + ph * len), y0 + ph * rise, RP.z + lat * (1 + ph), c, a0 * (1 - ph), size * (0.6 + ph * 1.2));
          rollN++;
        }
      }
    }
  }
  const api = {
    has: (p) => !!(P1[p] || IMMEDIATE[p]),
    /* Enregistre une primitive datée. at = point d'effet, from = source. */
    emit(p, args, t0, at, from, type, form) {
      const a = args || {};
      if (type) api.log(type, "prim", t0, p);
      if (NOOP[p]) {
        if (form && form.key) {
          const ms = Math.max(60, a.ms || 200);
          (anims.get(form.key) || anims.set(form.key, []).get(form.key)).push({ p, t0, t1: t0 + ms / 1000, a });
          animSorted = false; animMs = Math.max(animMs, ms / 1000);
        }
        return;
      }
      if (p === "flash") { flashes.push({ t0, at: at.clone ? at.clone() : at, scale: a.scale || 1 }); return; }
      if (p === "boom" || p === "crater") { pend.boom.push({ t: t0, at: { x: at.x, y: 0.05, z: at.z }, boom: p === "boom" ? a.scale || 0.5 : 0, crater: p === "crater" ? a.r || 0.5 : a.crater || 0 }); return; }
      if (p === "shake") {
        const v = a.v || [a.amp || 1, a.ms || 150];
        /* hz : piétinement rythmé (éléphant) = n pulsations régulières sur la durée. */
        const n = a.hz ? Math.max(1, Math.min(6, Math.round((v[1] / 1000) * a.hz))) : 1;
        for (let k = 0; k < n; k++) pend.shake.push({ t: t0 + k / (a.hz || 1), amp: v[0] * (1 - 0.18 * k), ms: n > 1 ? Math.min(v[1], 1000 / a.hz) : v[1] });
        return;
      }
      const P = P1[p];
      if (!P) return;
      const e = frame({ p, a, t0, at: P3(at), from: P3(from || at), seed: 7001 + seq++ });
      e.t1 = t0 + P.life(a) + 0.05;
      events.push(e);
    },
    /* Liste de primitives (impact[] / melee[] / muzzle) ; mul = ×n (acte choc). */
    play(list, t0, at, from, type, mul = 1, form = null) {
      for (const it of list || []) {
        const a = mul !== 1 && it.n ? { ...it, n: Math.round(it.n * mul) } : it;
        const dt = it.dt || 0;
        api.emit(it.p, a, t0 + dt, it.at === "from" ? from : at, from, type, form);
      }
    },
    hasAnim: (key) => anims.has(key),
    /* Animation P2 de la formation `key` à l'instant t (f(t) seulement).
       dx = translation le long du front (+ = vers l'ennemi), pitch = tangage
       (rad, + = nez levé), lunge/ranks = pas en avant des `ranks` premiers rangs. */
    anim(key, t) {
      AN.dx = 0; AN.pitch = 0; AN.lunge = 0; AN.ranks = 0;
      const L = anims.get(key);
      if (!L) return AN;
      if (!animSorted) { for (const l of anims.values()) l.sort((x, y) => x.t0 - y.t0); animSorted = true; }
      let lo = 0, hi = L.length; // dernier t0 ≤ t
      while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].t0 <= t) lo = m + 1; else hi = m; }
      for (let i = lo - 1; i >= 0 && t - L[i].t0 <= animMs; i--) {
        const e = L[i];
        if (t > e.t1) continue;
        const u = (t - e.t0) / (e.t1 - e.t0), a = e.a, d = a.d || 0;
        if (e.p === "lunge") { const v = d * Math.sin(Math.PI * u); if (Math.abs(v) > Math.abs(AN.lunge)) { AN.lunge = v; AN.ranks = a.ranks || 1; } continue; }
        /* tirs rapprochés d'un même round : on garde l'amplitude la plus forte (jamais de cumul). */
        let dx = 0, pt = 0;
        if (a.target === "arm") pt = -0.06 * d * Math.sin(Math.PI * u) * (1 - 0.4 * u); // l'engin cabre vers l'avant au lâcher du bras
        else if (a.target === "barrel" && a.mode === "swing") dx = -d * Math.sin(2 * Math.PI * u) * (1 - 0.5 * u); // balancier : recul puis coup
        else if (a.target === "barrel") { dx = -Math.abs(d) * 0.5 * kick(u); pt = 0.06 * kick(u); } // recul de pièce, bouche qui se relève
        else dx = d * kick(u); // body : tout l'engin recule (d < 0)
        if (Math.abs(dx) > Math.abs(AN.dx)) AN.dx = dx;
        if (Math.abs(pt) > Math.abs(AN.pitch)) AN.pitch = pt;
      }
      return AN;
    },
    /* src = { n, face, walking(), pos(i, t, out) → vrai si le soldat i est debout et visible } */
    roller(list, src) { if (list && list.length) rollers.push({ list, src, seed: 9001 + rollers.length * 97 }); },
    log(type, key, t0, p) { logs.push({ type, key, t0, p }); },
    /* Après la construction des booms/quakes v3 : y verse boom/crater/shake. */
    flush(booms, quakes) {
      let i = 900000;
      for (const b of pend.boom) booms.push({ t: b.t, at: new THREE.Vector3(b.at.x, 0.05, b.at.z), boom: b.boom, crater: b.crater, i: i++ });
      for (const q of pend.shake) quakes.push({ t: q.t, amp: q.amp, ms: q.ms });
      pend.boom.length = 0; pend.shake.length = 0;
    },
    render(t) {
      for (const e of events) {
        if (t < e.t0 || t > e.t1) continue;
        P1[e.p].draw(e, t - e.t0);
      }
      rollN = 0;
      for (const r of rollers) if (r.src.walking()) drawRoll(r, t);
    },
    rollers: () => rollers.length,
    rollPts: () => rollN,
    animTimes: (key) => (anims.get(key) || []).map((e) => [e.p, e.t0, e.t1]).sort((x, y) => x[1] - y[1]),
    /* Compteurs par type à l'instant t (scrubbable : f(t) seulement). */
    fxLog(t) {
      const out = {};
      for (const l of logs) {
        if (l.t0 > t) continue;
        const o = out[l.type] || (out[l.type] = { launch: 0, impact: 0, muzzle: 0, melee: 0, extra: 0, prims: {} });
        if (l.key === "prim") o.prims[l.p] = (o.prims[l.p] || 0) + 1; else o[l.key]++;
      }
      return out;
    },
    count: () => events.length,
    first(type) { let m = Infinity; for (const l of logs) if (l.type === type && l.key !== "prim" && l.t0 < m) m = l.t0; return m === Infinity ? null : m; },
  };
  return api;
})();
