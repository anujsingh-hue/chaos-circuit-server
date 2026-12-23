"use strict";
const handling = require("./handling.cjs");
const combat = require("./combat.cjs");
const names = [
  "Razor Orbit",
  "Rocket",
  "Rapid",
  "Scatter",
  "Mine",
  "EMP",
  "Oil",
  "Repair",
  "Shield",
];
const weights = [8, 14, 17, 13, 9, 8, 7, 13, 11];
const icons = ["✦", "➤", "»", "⋮", "◆", "ϟ", "◒", "+", "⬡"];
function enabled(t) {
  return (
    !t.matchCompetitive &&
    !t.competitive &&
    ["all", "noTraps"].includes(t.weaponRules) &&
    (t.role === "offline" || t.arsenalVersion === 1)
  );
}
function near(x, z, o, r) {
  return (x - o.x) ** 2 + (z - o.z) ** 2 < r * r;
}
// Flood the existing navigation grid once. Only spawn-connected ground cells
// with clearance on all sides enter the four rotation pools.
function candidates(t, grid) {
  const n = t.LIMIT + 1,
    seen = new Uint8Array(grid.length),
    queue = new Uint16Array(grid.length);
  let read = 0,
    write = 0;
  function visit(k) {
    if (grid[k] && !seen[k]) {
      seen[k] = 1;
      queue[write++] = k;
    }
  }
  for (const car of t.cars) {
    const x = Math.round((car.x + t.LIMIT) / 2),
      z = Math.round((car.z + t.LIMIT) / 2);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        if (x + i >= 0 && x + i < n) visit((z + j) * n + x + i);
  }
  const pools = [[], [], [], []];
  while (read < write) {
    const k = queue[read++],
      col = k % n,
      row = (k / n) | 0;
    if (col) visit(k - 1);
    if (col < n - 1) visit(k + 1);
    visit(k - n);
    visit(k + n);
    const x = 2 * col - t.LIMIT,
      z = 2 * row - t.LIMIT;
    if (
      Math.max(Math.abs(x), Math.abs(z)) > t.LIMIT - 4 ||
      !grid[k - 1] ||
      !grid[k + 1] ||
      !grid[k + n] ||
      !grid[k - n]
    )
      continue;
    if (
      t.cars.some((c) => near(x, z, c, 9)) ||
      t.vents.some((v) => near(x, z, v, 5)) ||
      t.boostPads.some((p) => near(x, z, p, 4))
    )
      continue;
    if (
      t.bridges.some((b) => {
        const q = t.bridgeLocal(b, x, z);
        return (
          Math.abs(q.u) < b.w / 2 + 2 && Math.abs(q.v) < b.flat + b.run + 2
        );
      })
    )
      continue;
    if (
      t.ramps.some((b) => {
        const q = t.bridgeLocal(b, x, z);
        return Math.abs(q.u) < b.w / 2 + 2 && Math.abs(q.v) < b.l + 2;
      })
    )
      continue;
    if (
      t.objective === "dom" &&
      t.course.zones.some(([u, v]) => (u - x) ** 2 + (v - z) ** 2 < 25)
    )
      continue;
    if (
      t.objective === "ctf" &&
      t.course.flags.some(([u, v]) => (u - x) ** 2 + (v - z) ** 2 < 64)
    )
      continue;
    const y = t.groundAt(x, z);
    if (
      !Number.isFinite(y) ||
      Math.max(
        Math.abs(t.groundAt(x + 2, z) - y),
        Math.abs(t.groundAt(x - 2, z) - y),
        Math.abs(t.groundAt(x, z + 2) - y),
        Math.abs(t.groundAt(x, z - 2) - y),
      ) > 0.8
    )
      continue;
    pools[(x < 0 ? 1 : 0) + (z < 0 ? 2 : 0)].push({ x, z, y, code: k + 1 });
  }
  return pools;
}
function place(t, box, moving = false) {
  const pool = t.pools[box.sector],
    start = Math.floor((t.random || Math.random)() * pool.length);
  for (let j = 0; j < pool.length; j++) {
    const p = pool[(start + j) % pool.length];
    if (box.code && near(p.x, p.z, box, 6)) continue;
    let clear = true;
    for (const other of t.crates)
      if (other !== box && other.t <= 0 && near(p.x, p.z, other, 8)) {
        clear = false;
        break;
      }
    if (!clear) continue;
    for (const car of t.cars)
      if (car.dead <= 0 && near(p.x, p.z, car, 5)) {
        clear = false;
        break;
      }
    if (!clear) continue;
    box.x = p.x;
    box.z = p.z;
    box.y = p.y;
    box.code = p.code;
    t.supplyDirty = true;
    box.t = 0;
    // Stagger rotations so a whole sector never needs to refresh at once.
    box.moveAt = t.elapsed + 35 + (t.random || Math.random)() * 3;
    return true;
  }
  // Never force an invalid spawn when players occupy the available cells.
  if (!moving) box.t = 0.5;
  return false;
}
function start(t, grid) {
  t.mystery = enabled(t);
  t.pools = null;
  t.lastLoot = 0;
  if (!t.mystery) return;
  const offset = Math.floor((t.random || Math.random)() * 4);
  for (let j = 0; j < t.crates.length; j++) {
    const b = t.crates[j];
    b.kind = "Mystery";
    b.t = 1;
    b.sector = (j + offset) % 4;
    b.code = 0;
  }
  if (t.role === "guest") return;
  t.pools = candidates(t, grid);
  for (const b of t.crates) place(t, b);
}
// Roll only after claiming a crate. Keep Orbit at exactly 8% for eligible
// drivers. Redistribute unavailable equipment among useful alternatives.
function reward(t, c, u) {
  if (!c.orbitReady && !(c.orbit > 0)) {
    if (u < 0.08) return 0;
    u = (u - 0.08) / 0.92;
  }
  let total = 0,
    mask = 0;
  for (let i = 1; i < names.length; i++) {
    if (i >= 4 && i <= 6 && t.weaponRules !== "all") continue;
    if (!combat.useful(t, c, { kind: names[i] })) continue;
    total += weights[i];
    mask |= 1 << i;
  }
  let pick = u * total;
  for (let i = 1; i < names.length; i++)
    if ((mask >> i) & 1) {
      pick -= weights[i];
      if (pick < 0) return i;
    }
  return c.weapon === "Rapid" ? 1 : 2;
}
function announce(t, id) {
  if (!names[id]) return;
  t.notify(
    icons[id] +
      " " +
      names[id].toUpperCase() +
      (id === 0 ? " · PRESS FIRE" : " ACQUIRED"),
  );
  t.tone(780, 0.16);
}
// Existing equipment is the inventory. No client-supplied flag or second timer.
// Spawn protection also uses shield. Vehicle abilities use separate fields.
function eligible(c) {
  return !(
    c.dead > 0 ||
    c.shield > 0 ||
    c.defAmmo > 0 ||
    c.orbitReady ||
    c.orbit > 0 ||
    (c.weapon !== "Blaster" && c.ammo > 0)
  );
}
function collect(t, c, b) {
  if (
    !t.mystery ||
    t.role === "guest" ||
    b.t > 0 ||
    !eligible(c) ||
    c.airborne ||
    !combat.sweptNear(c,b.x,b.z,2.3,b.y,1.2)
  )
    return false;
  b.t = 3 + (t.random || Math.random)() * 3;
  t.supplyDirty = true;
  c.lootAt = t.elapsed;
  const id = reward(t, c, t.lootRandom ? t.lootRandom() : (t.random || Math.random)()),
    name = names[id];
  if (!id) c.orbitReady = true;
  else if (id <= 3) {
    c.weapon = name;
    c.ammo = combat.weapons[name].ammo;
  } else if (id <= 6) {
    c.defense = name;
    c.defAmmo = 2;
  } else if (id === 7) c.hp = Math.min(t.maxHealth, c.hp + 35);
  else c.shield = 5;
  c.loot = (Math.floor((c.loot || 0) / 16) + 1) * 16 + id;
  if (c === t.me) announce(t, id);
  return true;
}
function reset(c, mystery) {
  if (mystery) {
    c.weapon = "Blaster";
    c.ammo = Infinity;
    c.defAmmo = 0;
    // Preserve the monotonically increasing receipt number across lives.
    c.lootAt = -Infinity;
  }
  c.orbitReady = false;
  c.orbit = 0;
  c.orbitFire = false;
  c.orbitHits = null;
}
function activate(t, c) {
  if (!t.mystery || !c.orbitReady || c.orbit > 0 || c.dead > 0 || c.emp > 0)
    return false;
  handling.attack(c);
  c.orbitReady = false;
  c.orbit = 6;
  c.cd = Math.max(c.cd, 0.2);
  c.orbitHits = new Float64Array(t.cars.length);
  if (c === t.me) {
    t.notify("✦ RAZOR ORBIT ACTIVE");
    t.tone(420, 0.18);
  }
  return true;
}
function input(t, c, f) {
  const fire = f.f || f.tapFire;
  if (c.orbitReady) {
    if (fire && !c.orbitFire) activate(t, c);
  } else if (fire) t.fire(c, f.assist === true);
  c.orbitFire = !!f.f;
}
const radius = 2.95,
  spin = Math.PI * 2 * 1.25;
function bladeAngle(left) {
  return (6 - left) * spin;
}
function spinStep(t, c, dt, nearbyCars) {
  if (!c.orbit) return;
  if (c.dead > 0 || c.emp > 0) {
    c.orbit = 0;
    c.orbitHits = null;
    return;
  }
  handling.attack(c);
  const angle = bladeAngle(c.orbit);
  const portion = Math.min(c.orbit, dt);
  const cx0=c.prevX??c.x, cz0=c.prevZ??c.z, cy0=c.prevY??c.y;
  const cdx=c.x-cx0,cdz=c.z-cz0,cdy=c.y-cy0;
  const movement=Math.hypot(cdx,cdz);
  for (const target of t.cars) {
    if (!t.enemy(c,target) || target.dead > 0 || target.shield > 0 ||
        t.elapsed + 1e-8 < c.orbitHits[target.i]) continue;
    const tx0=target.prevX??target.x,tz0=target.prevZ??target.z,ty0=target.prevY??target.y;
    const tdx=target.x-tx0,tdz=target.z-tz0,tdy=target.y-ty0;
    const span=movement+Math.hypot(tdx,tdz);
    if(Math.abs(target.x-c.x)>4.45+span||Math.abs(target.z-c.z)>4.45+span)continue;
    const steps = Math.min(128, Math.max(1, Math.ceil((span+radius*spin*portion)/.2)));
    for (let j=0;j<=steps;j++) {
      const u=j/steps, f=dt>0?u*portion/dt:0;
      const cx=cx0+cdx*f,cz=cz0+cdz*f,cy=cy0+cdy*f;
      const x=tx0+tdx*f-cx,z=tz0+tdz*f-cz;
      const d2=x*x+z*z;
      if(d2>4.45**2 || Math.abs(cy-(ty0+tdy*f))>1.15) continue;
      const a=angle+spin*portion*u, si=Math.sin(a), co=Math.cos(a);
      const dot=Math.max(Math.abs(x*si+z*co),Math.abs(x*co-z*si));
      if(d2+radius*radius-2*radius*dot>1.5**2) continue;
      const d=Math.sqrt(d2);
      if(d>1e-8 && t.rayWall(cx,cz,x/d,z/d,cy+.78,d)<d-.01) continue;
      c.orbitHits[target.i]=t.elapsed+.75;
      t.damage(target,40,c,false,true);
      if(target.dead<=0 && d>1e-8) {
        const k=4.5*handling.impact(t,c,target)/d;
        target.vx+=x*k;target.vz+=z*k;
        combat.syncSpeed(target);
      }
      break;
    }
  }
  c.orbit = handling.decay(c.orbit, dt);
  if (!c.orbit) c.orbitHits = null;
}
function step(t, dt, nearbyCars) {
  for (const c of t.cars) if (c.orbit) spinStep(t, c, dt, nearbyCars);
  for (const b of t.crates) {
    if (b.t > 0) {
      if ((b.t -= dt) <= 1e-8) place(t, b);
    } else if (t.elapsed >= b.moveAt) {
      // Leave an approached crate live, including while a blocked driver
      // crosses it. An unsuccessful move never starts a respawn.
      b.moveAt = t.elapsed + 2;
      let approached = false;
      for (const car of t.cars) {
        if (
          car.dead <= 0 &&
          (near(b.x, b.z, car, 9) ||
            (car.brain?.state === "collect" && car.brain.goal === b))
        ) {
          approached = true;
          break;
        }
      }
      if (!approached) place(t, b, true);
    }
  }
}
// Direct transport gets complete positions. Ordered WebSockets refresh on change,
// resume, skipped layout, and every second. Empty means keep the previous table.
// Zero in a full table means absent. Orbit is self-contained on every state.
// Blade poses are derived locally from the remaining milliseconds.
function snapshot(t, seq = 0) {
  const full = !t.authoritative || t.supplyDirty || seq % 20 === 0 || !t.active;
  const crates = full ? t.crates.map((b) => (b.t > 0 ? 0 : b.code)) : [];
  t.supplyDirty = false;
  let orbit;
  for (const c of t.cars)
    if (c.orbitReady || c.orbit > 0)
      (orbit ??= []).push(
        ((c.orbitReady ? 0 : Math.max(1, Math.round(c.orbit * 1000))) << 4) |
          c.i,
      );
  return { crates, orbit };
}
function receive(t, p) {
  const n = t.LIMIT + 1;
  if (p.crates.length === t.crates.length)
    for (let i = 0; i < t.crates.length; i++) {
      const b = t.crates[i],
        code = p.crates[i];
      if (!Number.isInteger(code) || code <= 0 || code > n * n) {
        b.t = 1;
        continue;
      }
      if (code !== b.code) {
        b.code = code;
        b.x = ((code - 1) % n) * 2 - t.LIMIT;
        b.z = Math.floor((code - 1) / n) * 2 - t.LIMIT;
        b.y = t.groundAt(b.x, b.z);
      }
      b.t = 0;
    }
  const wasReady = t.me?.orbitReady;
  for (const c of t.cars) {
    c.orbitReady = false;
    c.orbit = 0;
  }
  if (Array.isArray(p.orbit))
    for (const v of p.orbit) {
      const c = t.cars[v & 15];
      if (!c || !Number.isInteger(v) || v < 0 || v > 96015) continue;
      c.orbit = (v >> 4) / 1000;
      c.orbitReady = !c.orbit;
    }
  if (wasReady && t.me.orbit > 0 && !t.spectating) {
    t.notify("✦ RAZOR ORBIT ACTIVE");
    t.tone(420, 0.18);
  }
  const receipt = p.prediction?.loot;
  if (!t.spectating && Number.isSafeInteger(receipt) && receipt > t.lastLoot) {
    t.lastLoot = receipt;
    announce(t, receipt % 16);
  }
}
module.exports = {
  start,
  eligible,
  collect,
  step,
  activate,
  input,
  reset,
  reward,
  bladeAngle,
  radius,
  receive,
  snapshot,
  enabled,
};

