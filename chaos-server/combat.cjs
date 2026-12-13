"use strict";
const weapons = {
  Blaster: {
    speed: 48,
    damage: 20,
    life: 1.25,
    delay: 0.27,
    ammo: Infinity,
    range: 16,
  },
  Rapid: {
    speed: 56,
    damage: 11,
    life: 1.25,
    delay: 0.115,
    ammo: 24,
    range: 17,
  },
  Scatter: {
    speed: 48,
    damage: 13,
    life: 1.25,
    delay: 0.65,
    ammo: 5,
    range: 6,
  },
  Rocket: { speed: 29, damage: 60, life: 2.7, delay: 0.85, ammo: 4, range: 12 },
};
// Keep normal spawns unless camped. Only consider valid team starts.
// A hidden opponent must not influence a respawn choice.
const handling = require("./handling.cjs");
function spawn(t, c, position) {
  const initial = position(c.i, c.team);
  function clearance(p) {
    let min = 18;
    for (const enemy of t.cars) {
      if (enemy === c || enemy.dead > 0 || handling.hidden(t, c, enemy))
        continue;
      const dist = Math.hypot(enemy.x - p[0], enemy.z - p[1]);
      if (dist < 3) return 0;
      if (t.enemy(c, enemy)) min = Math.min(min, dist);
    }
    return min;
  }
  let best = initial,
    score = clearance(initial);
  if (score < 12)
    for (const peer of t.cars) {
      if (peer === c || (t.mode !== "ffa" && peer.team !== c.team)) continue;
      const p = position(peer.i, c.team),
        d = clearance(p);
      if (d > score + 1) {
        score = d;
        best = p;
      }
    }
  return best;
}
function useful(t, c, f) {
  if (f.kind === "Repair") return c.hp < t.maxHealth;
  if (f.kind === "Shield") return c.shield < 4.95;
  if (weapons[f.kind])
    return c.weapon !== f.kind || c.ammo < weapons[f.kind].ammo;
  return c.defense !== f.kind || c.defAmmo < 2;
}
module.exports = { weapons, spawn, useful };
function rays(t) {
  function o(c, i, r, a, l, e) {
    let f = e;
    for (let u of t.obstacles) {
      if (l >= u[4] + 0.1) continue;
      f = box(
        c - u[0],
        i - u[1],
        r,
        a,
        -u[2] * 0.5 - 0.15,
        u[2] * 0.5 + 0.15,
        -u[3] * 0.5 - 0.15,
        u[3] * 0.5 + 0.15,
        f,
      );
    }
    for (let u of t.ramps) {
      let y = t.bridgeLocal(u, c, i),
        b = r * Math.cos(u.a) - a * Math.sin(u.a),
        m = r * Math.sin(u.a) + a * Math.cos(u.a),
        w = -u.l + 2 * u.l * t.clamp((l - 0.06) / u.h, 0, 1);
      if (l > u.h + 0.06) continue;
      f = box(y.u, y.v, b, m, -u.w * 0.5, u.w * 0.5, w, u.l, f);
    }
    if (Math.abs(r) > 1e-8)
      f = Math.min(f, ((r > 0 ? t.LIMIT + 2 : -t.LIMIT - 2) - c) / r);
    if (Math.abs(a) > 1e-8)
      f = Math.min(f, ((a > 0 ? t.LIMIT + 2 : -t.LIMIT - 2) - i) / a);
    return f;
  }
  function n(c, i, r, a, l) {
    let e = l.x - c,
      f = l.z - i,
      u = e * r + f * a,
      y = e * e + f * f - u * u;
    if (y > 1.4 * 1.4 || u < -1.4) return 1 / 0;
    let b = Math.sqrt(Math.max(0, 1.4 * 1.4 - y));
    return u + b < 0 ? 1 / 0 : Math.max(0, u - b);
  }

  t.rayWall = o;
  t.rayEnemy = n;
}
// Slab intersection in local coordinates. No per-ray axis arrays.
function box(x, z, dx, dz, x0, x1, z0, z1, limit) {
  let lo = 0,
    hi = limit;
  if (Math.abs(dx) < 1e-8) {
    if (x < x0 || x > x1) return limit;
  } else {
    const a = (x0 - x) / dx,
      b = (x1 - x) / dx;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
    if (lo > hi) return limit;
  }
  if (Math.abs(dz) < 1e-8) {
    if (z < z0 || z > z1) return limit;
  } else {
    const a = (z0 - z) / dz,
      b = (z1 - z) / dz;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  }
  return lo <= hi ? lo : limit;
}
module.exports.rays = rays;
