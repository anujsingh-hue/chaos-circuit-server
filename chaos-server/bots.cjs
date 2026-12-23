"use strict";
const arsenal = require("./arsenal.cjs");
const handling = require("./handling.cjs");
const { weapons } = require("./combat.cjs");
module.exports = function installBots(t) {
  let o = 45,
    n = new Uint8Array(o * o),
    h = new Int16Array(o * o),
    p = new Int16Array(o * o),
    edges = new Int16Array(o*o*8),
    degree = new Uint8Array(o*o),
    c = (m) => (m % o) * 2 - t.LIMIT,
    i = (m) => Math.floor(m / o) * 2 - t.LIMIT,
    r = (m, w) =>
      t.clamp(Math.round((m + t.LIMIT) / 2), 0, o - 1) +
      o * t.clamp(Math.round((w + t.LIMIT) / 2), 0, o - 1);
  function a() {
    o !== t.LIMIT + 1 &&
      ((o = t.LIMIT + 1),
      (n = new Uint8Array(o * o)),
      (h = new Int16Array(o * o)),
      (p = new Int16Array(o * o)),
      (f = [1, -1, o, -o, o + 1, o - 1, -o + 1, -o - 1]));
    for (let m = 0; m < n.length; m++) {
      let w = c(m),
        g = i(m),
        x = !t.blocked(w, g, 1.92);
      if (x)
        for (let d of t.ramps) {
          let C = t.bridgeLocal(d, w, g);
          if (Math.abs(C.u) < d.w / 2 + 1.6 && Math.abs(C.v) < d.l + 1.7) {
            x = !1;
            break;
          }
        }
      if (x)
        for (let d of t.bridges) {
          let C = t.bridgeLocal(d, w, g);
          if (
            Math.abs(C.u) < d.w / 2 + 1.45 &&
            Math.abs(C.v) > d.flat - 2.5 &&
            Math.abs(C.v) < d.flat + d.run + 1.2
          ) {
            x = !1;
            break;
          }
        }
      n[m] = Number(x);
    }
    // The navigation grid is static for this match. Precompute legal edges in
    // original BFS order, including the same diagonal corner constraints.
    edges = new Int16Array(n.length*8);
    degree = new Uint8Array(n.length);
    for(let v=0;v<n.length;v++) {
      const k=v%o;
      for(let M=0;M<8;M++) {
        const T=v+f[M], dx=(T%o)-k;
        if(!n[T] || Math.abs(dx)>1 || (M>3 && (!n[v+dx] || !n[T-dx]))) continue;
        edges[v*8+degree[v]++]=T;
      }
    }
    arsenal.start(t, n);
  }
  function l(m, w) {
    let g = r(m, w);
    if (n[g]) return g;
    // Visit rings around the requested cell. Stop only after the nearest
    // possible unvisited cell is strictly farther than the best open one.
    const row = Math.floor(g / o),
      col = g % o;
    let best = Infinity;
    for (let radius = 1; radius < o; radius++) {
      for (
        let z = Math.max(0, row - radius);
        z <= Math.min(o - 1, row + radius);
        z++
      ) {
        const edge = Math.abs(z - row) === radius;
        const first = edge ? Math.max(0, col - radius) : col - radius;
        for (
          let x = first;
          x <= Math.min(o - 1, col + radius);
          x += edge ? 1 : 2 * radius
        ) {
          if (x < 0) continue;
          const index = z * o + x;
          if (!n[index]) continue;
          const d = (m - c(index)) ** 2 + (w - i(index)) ** 2;
          if (d < best || (d === best && index < g)) {
            g = index;
            best = d;
          }
        }
      }
      if (best < (2 * radius + 1) ** 2) break;
    }
    return g;
  }
  function e(m, w) {
    let g = c(w) - c(m),
      x = i(w) - i(m),
      d = Math.ceil(Math.max(Math.abs(g), Math.abs(x)));
    for (let C = 1; C < d; C++)
      if (!n[r(c(m) + (g * C) / d, i(m) + (x * C) / d)]) return !1;
    return !0;
  }
  let f = [1, -1, o, -o, o + 1, o - 1, -o + 1, -o - 1];
  function u(m, w) {
    let g = l(m.x, m.z),
      x = l(w.x, w.z);
    if (g === x || e(g, x)) return null;
    (h.fill(-1), (h[x] = x), (p[0] = x));
    let d = 1;
    for (let z = 0; z < d && h[g] < 0; z++) {
      const v=p[z],base=v*8,end=base+degree[v];
      for(let M=base;M<end;M++) {
        const T=edges[M];
        if(h[T]<0) {h[T]=v;p[d++]=T;}
      }
    }
    if (h[g] < 0) return null;
    let C = h[g];
    for (let z = 0; z < 6 && C !== x && e(g, h[C]); z++) C = h[C];
    return { x: c(C), z: i(C) };
  }
  function y(m, w, g) {
    return m.bridge >= 0 || m.rampId >= 0 || m.airborne
      ? ((m.think = 0), w)
      : ((m.think -= g),
        (m.think <= 0 || (m.way && t.dist(m, m.way) < 2)) &&
          ((m.way = u(m, w)),
          (m.think =
            (t.difficulty === "hard"
              ? 0.24
              : t.difficulty === "easy"
                ? 0.48
                : 0.33) +
            m.i * 0.006)),
        m.way || w);
  }
  const skills = {
    easy: {
      interval: 0.26,
      reaction: 0.32,
      error: 0.115,
      lead: 0.48,
      look: 2.6,
      chance: 0.25,
    },
    normal: {
      interval: 0.165,
      reaction: 0.17,
      error: 0.062,
      lead: 0.8,
      look: 3.6,
      chance: 0.55,
    },
    hard: {
      interval: 0.115,
      reaction: 0.1,
      error: 0.035,
      lead: 0.95,
      look: 4.6,
      chance: 0.9,
    },
  };
  const skill = () => skills[t.difficulty] || skills.normal;
  function visible(c, d, dist) {
    if (d.dead > 0 || handling.hidden(t, c, d)) return false;
    return (
      dist < 0.1 ||
      t.rayWall(
        c.x,
        c.z,
        (d.x - c.x) / dist,
        (d.z - c.z) / dist,
        c.y + 0.78,
        dist,
      ) >=
        dist - 0.1
    );
  }
  function point(c, angle, d) {
    const limit = t.LIMIT - 2;
    return {
      x: t.clamp(c.x + Math.sin(angle) * d, -limit, limit),
      z: t.clamp(c.z + Math.cos(angle) * d, -limit, limit),
    };
  }
  function free(c, angle, d) {
    const x = c.x + Math.sin(angle) * d,
      z = c.z + Math.cos(angle) * d;
    return (
      Math.max(Math.abs(x), Math.abs(z)) < t.LIMIT - 0.4 &&
      !t.vehicleBarrier(c, x, z)
    );
  }
  function exit(c, s, turn) {
    // Pick a reachable tangent rather than reversing straight back into the pursuer.
    const threat =
      s.target && visible(c, s.target, t.dist(c, s.target)) ? s.target : null;
    let best = -Infinity,
      angle = c.a;
    for (let i = 0; i < 9; i++) {
      const a = c.a + turn * (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.69;
      let score = -0.15 * i;
      for (let d = 2; d <= 14; d += 2) {
        if (!free(c, a, d)) break;
        score += 2;
      }
      if (threat) score += 0.36 * t.dist(point(c, a, 12), s.target);
      if (score > best) {
        best = score;
        angle = a;
      }
    }
    return point(c, angle, 14);
  }
  function set(c, s, state, goal, time) {
    if (s.state !== state) {
      s.state = state;
      s.since = t.elapsed;
      c.way = null;
      c.think = 0;
    }
    s.goal = goal;
    s.until = t.elapsed + time;
  }
  function choose(c, s, skill) {
    let best = null,
      score = Infinity,
      assist = false;
    const prev = s.target;
    let ally = null;
    for (const d of t.cars)
      if (
        c !== d &&
        d.dead <= 0 &&
        !t.enemy(c, d) &&
        d.hp < t.maxHealth * 0.42 &&
        t.dist(c, d) < 28 &&
        (!ally || d.hp < ally.hp)
      )
        ally = d;
    const commitments = new Map();
    for (const a of t.cars) {
      if (a !== c && a.team === c.team && a.dead <= 0 && a.brain?.target) {
        const target = a.brain.target;
        commitments.set(target, (commitments.get(target) || 0) + 1);
      }
    }
    for (const d of t.cars) {
      if (!t.enemy(c, d) || d.dead > 0 || handling.hidden(t, c, d)) continue;
      const dist = t.dist(c, d);
      if (dist > 52 || !visible(c, d, dist)) continue;
      if (prev === d && s.lock > t.elapsed) {
        best = d;
        assist = !!(ally && t.dist(ally, d) < 14);
        break;
      }
      const danger = ally && t.dist(ally, d) < 14;
      let cost =
        dist +
        (d.shield > 0 ? 14 : 0) -
        (prev === d ? 5 : 0) -
        (1 - d.hp / t.maxHealth) * 6 -
        (danger ? 5 : 0);
      if (t.objective === "ctf" && t.flags[c.team].carrier === d.i) cost -= 22;
      cost += 4 * (commitments.get(d) || 0);
      if (cost < score) {
        score = cost;
        best = d;
        assist = !!danger;
      }
    }
    if (prev !== best) {
      s.lock = t.elapsed + 0.82;
      s.ready = t.elapsed + skill.reaction;
      s.target = best;
      c.think = 0;
    }
    s.assist = assist;
    if (best) {
      const d = t.dist(c, best),
        lead = Math.min(0.65, d / weapons[c.weapon].speed) * skill.lead;
      s.last = { x: best.x, z: best.z };
      s.seen = t.elapsed;
      s.aim = { x: best.x + best.vx * lead, z: best.z + best.vz * lead };
      s.error = ((t.random || Math.random)() * 2 - 1) * skill.error;
    }
  }
  function objective(c, s) {
    const index = c.i >> 1;
    if (t.objective === "dom") {
      let best = null,
        score = Infinity;
      for (let j = 0; j < t.zones.length; j++) {
        const z = t.zones[j],
          guard = index % t.zones.length === j;
        let cost =
          t.dist(c, z) +
          (z.owner === c.team ? (guard ? 14 : 39) : 0) -
          (guard ? 13 : 0) -
          (z.contested ? 9 : 0);
        for (const a of t.cars)
          if (a !== c && a.team === c.team && !a.dead && a.brain?.goal === z)
            cost += 11;
        if (cost < score) {
          score = cost;
          best = z;
        }
      }
      return best;
    }
    if (t.objective !== "ctf") return null;
    const home = t.flags[c.team],
      away = t.flags[1 - c.team];
    if (away.carrier === c.i) return { x: home.bx, z: home.bz };
    const defend = t.cars.length >= 4 && index % 3 === 1;
    if (
      home.drop > 0 ||
      (home.carrier >= 0 && (defend || t.dist(c, home) < 24))
    )
      return home;
    if (away.carrier >= 0 && !defend) return t.cars[away.carrier];
    if (defend && home.carrier < 0 && (!s.target || t.dist(c, s.target) > 17))
      return { x: home.bx * 0.83, z: home.bz * 0.78 };
    return away;
  }
  function plan(c, s) {
    const canCollect = !t.mystery || arsenal.eligible(c);
    const enemy = s.target,
      d = enemy ? t.dist(c, enemy) : Infinity;
    if (
      s.until > t.elapsed &&
      (["escape", "flank", "retreat", "recover"].includes(s.state) ||
        (s.state === "collect" && canCollect && s.goal.t <= 0 && d > 6))
    )
      return;
    if (
      enemy &&
      (c.orbitReady || c.orbit > 0) &&
      !(t.objective === "ctf" && t.flags[1 - c.team].carrier === c.i) &&
      d < 14 &&
      s.escapeCD <= t.elapsed &&
      enemy.shield < 0.4 &&
      visible(c, enemy, d)
    ) {
      const facing =
        Math.cos(c.a) * (enemy.z - c.z) + Math.sin(c.a) * (enemy.x - c.x);
      if (d < 5 && facing < 0.5) {
        set(c, s, "escape", exit(c, s, s.side), 0.85);
        s.escapeCD = t.elapsed + 1.6;
        return;
      }
      if (s.state !== "pass" || s.until <= t.elapsed) {
        const line = Math.atan2(enemy.x - c.x, enemy.z - c.z);
        set(
          c,
          s,
          "pass",
          {
            x: enemy.x + Math.sin(line) * 7 + Math.cos(line) * 2.6 * s.side,
            z: enemy.z + Math.cos(line) * 7 - Math.sin(line) * 2.6 * s.side,
          },
          0.6,
        );
      }
      return;
    }
    const goal = objective(c, s);
    if (goal) {
      // Only detour for supply on the route, never while carrying or contesting.
      if (
        t.mystery &&
        d > 10 &&
        canCollect &&
        !goal.contested &&
        (t.objective !== "ctf" ||
          (t.flags[1 - c.team].carrier !== c.i &&
            t.flags[c.team].carrier < 0)) &&
        (c.weapon === "Blaster" || c.hp < t.maxHealth * 0.6)
      ) {
        const straight = t.dist(c, goal);
        let detour = 2.5,
          nearby = null;
        for (const b of t.crates) {
          if (
            b.t > 0 ||
            Math.abs(c.y - b.y) > 1.1 ||
            Math.abs(b.x - c.x) > 10 ||
            Math.abs(b.z - c.z) > 10
          )
            continue;
          const extra = t.dist(c, b) + t.dist(b, goal) - straight;
          if (extra < detour) {
            detour = extra;
            nearby = b;
          }
        }
        if (nearby) {
          set(c, s, "collect", nearby, 0.55);
          return;
        }
      }
      const guard =
        t.objective === "dom"
          ? goal.owner === c.team
          : goal === t.flags[c.team] || goal.z === t.flags[c.team].bz * 0.78;
      set(c, s, guard ? "defend" : "objective", goal, 0.48);
      return;
    }
    let item = null,
      cost = Infinity;
    if (canCollect && (d > 9 || c.hp < t.maxHealth * 0.38))
      for (const f of t.crates) {
        if (f.t > 0 || Math.abs(c.y - f.y) > 1.2) continue;
        if (t.mystery) {
          const score =
            t.dist(c, f) -
            (c.weapon === "Blaster" ? 4 : 0) -
            (c.hp < t.maxHealth * 0.55 ? 3 : 0);
          if (score < cost && score < 10) {
            item = f;
            cost = score;
          }
          continue;
        }
        const heal =
          (f.kind === "Repair" && c.hp < t.maxHealth * 0.74) ||
          (f.kind === "Shield" && !c.shield);
        if (!heal && !(weapons[f.kind] && c.weapon === "Blaster")) continue;
        let score = t.dist(c, f) - (heal ? 7 : 0);
        if (score < cost && score < 12) {
          item = f;
          cost = score;
        }
      }
    if (item) {
      set(c, s, "collect", item, 0.74);
      return;
    }
    if (enemy) {
      if (
        c.hp < t.maxHealth * 0.26 &&
        d < 10 &&
        t.elapsed > s.escapeCD &&
        c.style !== 3
      ) {
        set(c, s, "retreat", exit(c, s, s.side), 1);
        s.escapeCD = t.elapsed + 4;
        return;
      }
      if (c.style === 2 && d > 14 && t.elapsed > s.flankCD) {
        const flank = point(
          c,
          Math.atan2(enemy.x - c.x, enemy.z - c.z) + s.side * 0.78,
          12,
        );
        set(c, s, "flank", flank, 0.75);
        s.flankCD = t.elapsed + 5;
        return;
      }
      const range = weapons[c.weapon].range;
      if (
        c.style === 0 &&
        d < 6 &&
        c.speed > 8 &&
        t.elapsed > s.escapeCD &&
        Math.cos(c.a) * (enemy.z - c.z) + Math.sin(c.a) * (enemy.x - c.x) < 1
      ) {
        set(c, s, "escape", exit(c, s, s.side), 0.87);
        s.escapeCD = t.elapsed + 2.4;
        return;
      }
      const state = s.assist
        ? "assist"
        : d < range + (s.state === "attack" ? 5 : 1)
          ? "attack"
          : "pursue";
      set(c, s, state, s.aim, 0.35);
      return;
    }
    if (t.elapsed - s.seen < 1.75) {
      set(c, s, "search", s.last, 0.3);
      return;
    }
    if (s.state !== "search" || t.elapsed >= s.until || t.dist(c, s.goal) < 3) {
      const spots = t.course.zones;
      const pos = spots[(c.i + s.patrol++) % spots.length];
      set(c, s, "search", { x: pos[0], z: pos[1] }, 4.5);
    }
  }
  function special(c, s, d, k, blocked) {
    if (
      !s.target ||
      !handling.canUse(t, c) ||
      c.shield > 0 ||
      blocked ||
      (t.random || Math.random)() > skill().chance
    )
      return;
    const a = s.target;
    if (a.shield > 0 || Math.abs(c.y - a.y) > 1.1) return;
    const facing =
      Math.cos(a.a) * (c.z - a.z) + Math.sin(a.a) * (c.x - a.x) > 0.74 * d;
    const ram =
      Math.abs(k) < 0.28 &&
      c.speed > 6 &&
      d > 2 &&
      d < 13 &&
      (c.vx - a.vx) * (a.x - c.x) + (c.vz - a.vz) * (a.z - c.z) > 9 * d;
    if (
      (c.style === 0 &&
        c.speed > 6 &&
        ((d > 18 && Math.abs(k) < 0.4) ||
          s.state === "escape" ||
          s.state === "retreat")) ||
      (c.style === 1 &&
        d < 19 &&
        (facing || d < 8 || c.hp < t.maxHealth * 0.42)) ||
      (c.style === 2 &&
        (s.state === "flank" ||
          s.state === "retreat" ||
          (facing && d > 8 && d < 20))) ||
      (c.style === 3 && ram)
    )
      handling.activate(t, c);
  }
  function monitor(c, s) {
    const now = t.elapsed;
    s.turn += t.angle(c.a - s.angle);
    s.angle = c.a;
    if (
      s.damage !== c.damageDone ||
      now - s.start > 4.4 ||
      t.dist(c, s.origin) > 15
    ) {
      s.damage = c.damageDone;
      s.start = now;
      s.turn = 0;
      s.origin.x = c.x;
      s.origin.z = c.z;
    }
    if (
      Math.abs(s.turn) > 3.95 &&
      now - s.start > 1.05 &&
      now >= s.escapeCD &&
      !c.airborne
    ) {
      s.side = s.turn > 0 ? -1 : 1;
      set(c, s, "escape", exit(c, s, s.side), 1.08);
      s.escapeCD = now + 2.35;
      s.turn = 0;
      s.start = now;
    }
  }
  function b(c, dt) {
    const now = t.elapsed,
      sk = skill();
    const s = (c.brain ??= {
      state: "search",
      goal: { x: 0, z: 0 },
      until: 0,
      seen: -Infinity,
      side: c.i % 4 < 2 ? 1 : -1,
      next: now + ((c.i * 7) % 12) * 0.012,
      angle: c.a,
      start: now,
      turn: 0,
      origin: { x: c.x, z: c.z },
      escapeCD: 0,
      flankCD: 0,
      patrol: 0,
      stuck: 0,
    });
    if (s.target && (s.target.dead > 0 || handling.hidden(t, c, s.target))) {
      s.target = null;
      s.next = now;
    }
    // Drop an invalid detour immediately without re-running target selection.
    if (
      t.mystery &&
      s.state === "collect" &&
      !arsenal.eligible(c) &&
      now < s.next
    )
      plan(c, s);
    const think = now >= s.next;
    if (think && s.state !== "recover") {
      s.next = now + sk.interval + c.i * 0.001;
      choose(c, s, sk);
      plan(c, s);
    }
    monitor(c, s);
    if (s.state === "recover") {
      if (now < s.until) {
        t.drive(c, -0.93, -s.side, false, dt);
        return;
      }
      set(c, s, "escape", exit(c, s, s.side), 0.85);
      s.escapeCD = now + 2.2;
    }
    const enemy = s.target,
      d = enemy ? t.dist(c, enemy) : Infinity;
    const goal = s.goal,
      way = y(c, goal, dt);
    let k = t.angle(Math.atan2(way.x - c.x, way.z - c.z) - c.a);
    const aim = enemy
      ? t.angle(Math.atan2(s.aim.x - c.x, s.aim.z - c.z) - c.a + s.error)
      : Math.PI;
    const holding =
      (s.state === "defend" || s.state === "objective") &&
      t.dist(c, goal) < (t.objective === "dom" ? 3.4 : 1.7) &&
      c.y - t.groundAt(c.x, c.z) < 1.2;
    if (holding && enemy) k = aim;
    if (think) {
      const probe = Math.min(sk.look + Math.max(c.speed - 10, 0) * 0.18, 6);
      s.blocked = !free(c, c.a, 2) || !free(c, c.a, probe);
      if (s.blocked) {
        const left = free(c, c.a - 0.85, probe),
          right = free(c, c.a + 0.85, probe);
        s.side = left !== right ? (right ? 1 : -1) : Math.sign(k) || s.side;
      }
      s.yield = 0;
      // Prefer the dry shoulder on approach. Do not swerve off elevated routes.
      if (
        !s.blocked &&
        !holding &&
        c.bridge < 0 &&
        c.rampId < 0 &&
        !c.airborne
      ) {
        const at = (s.probe ??= {});
        at.x = c.x + Math.sin(c.a) * probe;
        at.z = c.z + Math.cos(c.a) * probe;
        at.y = c.y;
        const steam = t.vents.length && t.onSteam(at);
        s.ice = t.icePatches.length && t.onIce(at);
        if (steam && free(c, c.a + s.side * 0.75, probe))
          s.yield = s.side * 1.3;
      } else s.ice = false;
      for (const a of t.cars) {
        if (
          a === c ||
          a.dead > 0 ||
          a === enemy ||
          handling.hidden(t, c, a) ||
          Math.abs(c.y - a.y) > 1.1
        )
          continue;
        const x = a.x - c.x,
          z = a.z - c.z;
        if (x * x + z * z < 19 && x * Math.sin(c.a) + z * Math.cos(c.a) > 1.7) {
          s.yield = x * Math.cos(c.a) - z * Math.sin(c.a) > 0 ? -1 : 1;
          break;
        }
      }
      special(c, s, d, aim, s.blocked);
    }
    // Throttle against a wall or repeated forward/reverse oscillation can
    // keep wheel speed high while the chassis makes no progress.
    if (!s.check) s.check = { x: c.x, z: c.z, at: now };
    if (holding || c.airborne) {
      s.check.x = c.x;
      s.check.z = c.z;
      s.check.at = now;
    }
    if (now - s.check.at > 0.7) {
      if (
        t.dist(c, s.check) < 1.65 &&
        s.state !== "escape" &&
        s.state !== "recover"
      )
        s.stuck = 1;
      s.check.x = c.x;
      s.check.z = c.z;
      s.check.at = now;
    }
    s.stuck =
      s.stuck >= 1
        ? 1
        : !holding && !c.airborne && Math.hypot(c.vx, c.vz) < 1.55
          ? s.stuck + dt
          : 0;
    if (s.stuck > 0.29) {
      s.stuck = 0;
      s.check = null;
      if (now - (s.recovery || -10) < 3.4) s.side *= -1;
      s.recovery = now;
      s.blocked = false;
      s.turn = 0;
      s.next = now + 0.81;
      set(c, s, "recover", s.goal, 0.78);
      t.drive(c, -0.9, -s.side, false, dt);
      return;
    }
    if (s.blocked && !free(c, c.a, 1.65) && !holding && c.speed < 4) {
      s.stuck += dt * 2.5;
    }
    if (s.blocked && Math.abs(k) < 1.3) k = s.side * 1.25;
    else if (s.yield) k += s.yield * 0.48;
    const bend = Math.abs(k),
      duel = s.state === "attack" || s.state === "assist";
    let throttle = holding
      ? 0
      : s.blocked
        ? 0.32
        : bend > 1.45
          ? 0.35
          : bend > 0.7
            ? 0.55
            : 0.94;
    if (
      !s.blocked &&
      duel &&
      c.style !== 3 &&
      bend < 0.68 &&
      d < weapons[c.weapon].range
    ) {
      if (d < 6.2 && c.style !== 0) s.brake = now + 0.68;
      throttle =
        now < s.brake
          ? -0.57
          : c.style === 0
            ? 0.85
            : c.style === 1
              ? 0.24
              : 0.4;
    }
    const boost =
      !holding &&
      !s.blocked &&
      bend < 0.23 &&
      !s.ice &&
      way === goal &&
      t.dist(c, goal) > 22 &&
      t.difficulty !== "easy";
    t.drive(
      c,
      throttle,
      t.clamp(k * 2.45, -1, 1),
      boost,
      dt,
      !holding &&
        !s.ice &&
        bend > 1.24 &&
        c.speed > 4 &&
        t.difficulty !== "easy",
    );
    if (!enemy || now < s.ready || d > 34 || c.emp > 0 || c.dead > 0) return;
    if (c.orbitReady) {
      if (
        d < 5.6 &&
        enemy.shield <= 0 &&
        Math.abs(c.y - enemy.y) < 1.1 &&
        visible(c, enemy, d) &&
        !s.blocked
      )
        arsenal.activate(t, c);
      return;
    }
    if (
      c.defAmmo > 0 &&
      d < 8 &&
      Math.abs(aim) > 2.45 &&
      (t.random || Math.random)() < dt * 1.4
    )
      t.deployTrap(c);
    if (
      c.cd > 0 ||
      enemy.shield > 0 ||
      (c.style === 2 && c.specialTime > 1 && d > 7) ||
      Math.abs(enemy.y - c.y) > 1.2
    )
      return;
    if (
      Math.abs(aim) >
      Math.min(
        0.27,
        (c.weapon === "Scatter" ? 2.65 : 1.2) / Math.max(d, 1) + 0.024,
      )
    )
      return;
    const dx = Math.sin(c.a),
      dz = Math.cos(c.a);
    if (
      t.rayWall(c.x, c.z, dx, dz, c.y + 0.78, d) < d - 0.15 ||
      !visible(c, enemy, d)
    )
      return;
    for (const a of t.cars)
      if (
        a !== c &&
        a.dead <= 0 &&
        a.team === c.team &&
        Math.abs(a.y - c.y) < 1.2 &&
        t.rayEnemy(c.x, c.z, dx, dz, a) < d
      )
        return;
    t.fire(c);
  }
  Object.assign(t, {
    objectiveGoal: objective,
    makeGrid: a,
    nearestNode: l,
    sight: e,
    routePoint: u,
    steerGoal: y,
    bot: b,
  });
};
