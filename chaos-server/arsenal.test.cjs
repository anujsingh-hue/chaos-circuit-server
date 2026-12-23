"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { createSimulation, K } = require("./engine.cjs"),
  a = require("./arsenal.cjs"),
  h = require("./handling.cjs");
function sim(options = {}) {
  return createSimulation(
    {
      map: "factory",
      objective: "dm",
      mode: "duo",
      weaponRules: "all",
      special: 1,
      classes: 1,
      arsenal: 1,
      abilities: true,
      maxHealth: 100,
      duration: 120,
      difficulty: "normal",
      ...options,
    },
    [],
  );
}
test("all 52 casual configurations place reachable separated supplies at ground elevation away from starts, structures, steam and ramps", () => {
  let configurations = 0,
    spots = 0;
  for (const map of ["factory", "ice", "neon", "desert"])
    for (const mode of Object.keys(K))
      for (const objective of mode === "ffa" ? ["dm"] : ["dm", "ctf", "dom"]) {
        const t = sim({ map, mode, objective });
        configurations++;
        for (let pass = 0; pass < 4; pass++) {
          const counts = [0, 0, 0, 0];
          for (const box of t.crates) {
            assert.equal(box.kind, "Mystery");
            assert.equal(box.t, 0);
            counts[box.sector]++;
            assert.equal(box.y, t.groundAt(box.x, box.z));
            assert.ok(
              !t.blocked(box.x, box.z, 1.92) &&
                t.pools[box.sector].some((p) => p.code === box.code),
            );
            for (const c of t.cars) assert.ok(t.dist(c, box) >= 9);
            for (const b of t.crates)
              if (b !== box) assert.ok(t.dist(box, b) >= 8);
            for (const v of t.vents) assert.ok(t.dist(v, box) >= 5);
            for (const b of [...t.ramps, ...t.bridges]) {
              const q = t.bridgeLocal(b, box.x, box.z);
              assert.ok(
                Math.abs(q.u) >= b.w / 2 + 2 ||
                  Math.abs(q.v) >= (b.l ?? b.flat + b.run) + 2,
              );
            }
            spots++;
          }
          assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);
          const before = t.crates.map((x) => x.code);
          for (const b of t.crates) b.t = 0.01;
          a.step(t, 1 / 60);
          assert.ok(t.crates.every((b, i) => b.code !== before[i]));
        }
      }
  assert.equal(configurations, 52);
  console.log("Validated supply positions", spots);
});
test("competitive, legacy, basic and no-trap policies", () => {
  for (const policy of [
    { competitive: true, weaponRules: "basic" },
    { arsenal: 0 },
    { weaponRules: "basic" },
  ]) {
    const t = sim(policy);
    assert.equal(t.mystery, false);
    assert.ok(!t.crates.some((b) => b.kind === "Mystery"));
  }
  const t = sim({ weaponRules: "noTraps" });
  assert.ok(t.mystery);
  for (let i = 0; i < 10000; i++)
    assert.ok(![4, 5, 6].includes(a.reward(t, t.cars[0], i / 10000)));
});
test("stratified random samples reproduce exact weights, no duplicate Orbit or useless repair", () => {
  const t = sim(),
    c = t.cars[0];
  Object.assign(c, { hp: 20, shield: 0, defAmmo: 0 });
  const n = Array(9).fill(0);
  for (let i = 0; i < 100000; i++) n[a.reward(t, c, (i + 0.5) / 100000)]++;
  assert.deepEqual(
    n,
    [8000, 14000, 17000, 13000, 9000, 8000, 7000, 13000, 11000],
  );
  c.hp = t.maxHealth;
  c.orbitReady = true;
  for (let i = 0; i < 10000; i++)
    assert.ok(![0, 7].includes(a.reward(t, c, i / 10000)));
});
test("two drivers at one crate grant one reward and one roll, no double claim or auto fire", () => {
  let draws = 0;
  const t = sim({
      lootRandom: () => {
        draws++;
        return 0;
      },
    }),
    [c, d] = t.cars,
    b = t.crates[0];
  for (const v of [c, d])
    Object.assign(v, { x: b.x, z: b.z, y: b.y, shield: 0 });
  c.y += 3;
  assert.ok(!a.collect(t, c, b));
  c.y = b.y;
  c.orbitFire = true;
  assert.ok(a.collect(t, c, b));
  assert.ok(!a.collect(t, d, b));
  assert.ok(!a.collect(t, c, b));
  assert.equal(draws, 1);
  assert.equal(c.loot, 16);
  assert.ok(!d.loot);
  a.input(t, c, { f: true });
  assert.ok(c.orbitReady && !c.orbit);
  a.input(t, c, { f: false });
  a.input(t, c, { f: true });
  assert.equal(c.orbit, 6);
  assert.ok(!a.activate(t, c));
  for (let i = 0; i < 359; i++) a.step(t, 1 / 60);
  assert.ok(c.orbit > 0);
  a.step(t, 1 / 60);
  assert.equal(c.orbit, 0);
});
function setup() {
  const t = sim(),
    [c, d, ally, e] = t.cars;
  for (const [i, v] of t.cars.entries())
    Object.assign(v, {
      x: [0, 0, 0, 3][i],
      y: 0,
      z: [0, 3, -3, 0][i],
      style: 0,
      shield: 0,
      vx: 0,
      vz: 0,
    });
  c.orbitReady = true;
  t.rayWall = (x, z, u, v, y, d) => d;
  return { t, c, d, e, ally };
}
test("orthogonal blade hits, per-target cooldown, friendly fire, elevation, cover, shielding and knockback", () => {
  const { t, c, d, e, ally } = setup();
  assert.ok(a.activate(t, c));
  a.step(t, 1 / 60);
  assert.equal(d.hp, 57);
  assert.equal(e.hp, 57);
  assert.ok(d.vz > 0 && e.vx > 0);
  assert.equal(ally.hp, 100);
  t.elapsed = 0.749;
  a.step(t, 1 / 60);
  assert.equal(d.hp, 57);
  t.elapsed = 0.75;
  a.step(t, 1 / 60);
  assert.equal(d.hp, 14);
  for (const cause of ["wall", "elevation", "shield", "between", "range"]) {
    const { t, c, d } = setup();
    a.activate(t, c);
    if (cause === "wall") t.rayWall = () => 1;
    if (cause === "shield") d.shield = 1;
    if (cause === "elevation") d.y = 3;
    if (cause === "between") d.x = d.z = 2.1;
    if (cause === "range") d.z = 5;
    a.step(t, 1 / 60);
    assert.equal(d.hp, 100, cause);
  }
});
test("Orbit uses ram and armour modifiers, breaks cloak, obeys EMP and records kills without shot credit", () => {
  const { t, c, d, e } = setup();
  c.style = 2;
  c.specialTime = 3;
  c.emp = 1;
  assert.ok(!a.activate(t, c));
  c.emp = 0;
  assert.ok(a.activate(t, c));
  assert.equal(c.specialTime, 0);
  assert.ok(!h.canUse(t, c));
  c.style = 3;
  c.specialTime = 2;
  d.style = 1;
  d.specialTime = 2;
  e.hp = 5;
  a.step(t, 1 / 60);
  assert.equal(d.hp, 73);
  assert.ok(e.dead > 0);
  assert.equal(c.k, 1);
  assert.equal(c.shotsHit, 0);
  c.emp = 1;
  a.step(t, 1 / 60);
  assert.equal(c.orbit, 0);
  c.emp = 0;
  c.orbitReady = true;
  a.activate(t, c);
  t.damage(c, 999, d);
  assert.ok(!c.orbit && !c.orbitReady);
  t.resetCar(c);
  assert.ok(!c.orbit && !c.orbitReady && c.shield > 0);
});
test("independent snapshots restore missing pickups and blade states, repeated receipts notify only once", () => {
  const t = sim(),
    g = sim(),
    c = t.cars[0],
    b = t.crates[1];
  g.me = g.cars[0];
  let calls = 0;
  g.notify = () => calls++;
  c.orbitReady = true;
  b.t = 1;
  const p = { ...a.snapshot(t), prediction: { loot: 16 } };
  a.receive(g, p);
  a.receive(g, p);
  assert.equal(calls, 1);
  assert.ok(g.me.orbitReady && g.crates[1].t > 0);
  a.activate(t, c);
  b.t = 0.001;
  a.step(t, 1 / 60);
  a.receive(g, a.snapshot(t));
  assert.ok(g.me.orbit > 5.9);
  for (const [i, v] of g.crates.entries())
    assert.deepEqual(
      [v.x, v.y, v.z, v.t],
      [t.crates[i].x, t.crates[i].y, t.crates[i].z, 0],
    );
});
test("layout stays intact through sparse states and refreshes after mutation and keyframes", () => {
  const t = sim(),
    g = sim();
  const first = a.snapshot(t, 1);
  a.receive(g, first);
  const b = g.crates[0],
    code = b.code;
  const next = a.snapshot(t, 2);
  assert.equal(next.crates.length, 0);
  a.receive(g, next);
  assert.equal(b.t, 0);
  assert.equal(b.code, code);
  const c = t.cars[0];
  Object.assign(c, { x: b.x, y: b.y, z: b.z, shield: 0 });
  assert.ok(a.collect(t, c, t.crates[0]));
  const dirty = a.snapshot(t, 3);
  assert.equal(dirty.crates[0], 0);
  a.receive(g, dirty);
  assert.ok(b.t > 0);
  assert.equal(a.snapshot(t, 4).crates.length, 0);
  assert.equal(a.snapshot(t, 20).crates[0], 0);
});
test("bot collects unknown supply, commits to a pass and activates within reach", () => {
  const t = sim({ mode: "duel", difficulty: "hard", lootRandom: () => 0 }),
    [c, d] = t.cars;
  const p = t.pools
    .flat()
    .find(
      (v) =>
        v.z + 20 < t.LIMIT &&
        ![0, 1, 2, 3, 4, 5, 6, 7, 8, 9].some((j) =>
          t.blocked(v.x, v.z + j, 2.2),
        ),
    );
  assert.ok(p);
  for (const b of t.crates) b.t = 1;
  Object.assign(t.crates[0], p, { t: 0 });
  Object.assign(c, { x: p.x, y: p.y, z: p.z - 1, a: 0, shield: 0, style: 1 });
  Object.assign(d, { x: p.x, y: p.y, z: p.z + 20, a: 0, shield: 0 });
  t.bot(c, 1 / 60);
  c.brain.next = 0;
  t.bot(c, 1 / 60);
  assert.equal(c.brain.state, "collect");
  assert.ok(a.collect(t, c, t.crates[0]));
  d.z = p.z + 3;
  d.y = p.y;
  t.elapsed = 0.1;
  c.brain.next = 0;
  t.bot(c, 1 / 60);
  assert.equal(c.brain.state, "pass");
  t.elapsed = 0.55;
  c.brain.next = 0;
  t.bot(c, 1 / 60);
  assert.equal(c.orbit, 6);
});

function atBox(roll = 0.3) {
  const t = sim({
    lootRandom: () => {
      t.rolls++;
      return roll;
    },
  });
  t.rolls = 0;
  t.supplyDirty = false;
  const [c, d] = t.cars,
    b = t.crates[0];
  for (const car of [c, d])
    Object.assign(car, { x: b.x, z: b.z, y: b.y, shield: 0 });
  return { t, c, d, b };
}
test("unfinished rewards leave crate, inventory, movement, receipt and random stream untouched", () => {
  for (const equipment of [
    ...["Rapid", "Rocket", "Scatter"].flatMap((weapon) =>
      [1, 2, require("./combat.cjs").weapons[weapon].ammo].map((ammo) => ({
        weapon,
        ammo,
      })),
    ),
    ...["Mine", "EMP", "Oil"].flatMap((defense) =>
      [1, 2].map((defAmmo) => ({ defense, defAmmo })),
    ),
    { shield: 0.001 },
    { shield: 5 },
    { orbit: 0.001 },
    { orbitReady: true },
    { dead: 1 },
  ]) {
    const { t, c, d, b } = atBox();
    Object.assign(c, equipment, { speed: 9, vx: 4, vz: 5 });
    const before = { ...b },
      prior = { ...c };
    for (let i = 0; i < 4; i++) assert.equal(a.collect(t, c, b), false);
    assert.deepEqual(c, prior);
    assert.deepEqual(b, before);
    assert.equal(t.rolls, 0);
    assert.equal(t.supplyDirty, false);
    assert.ok(a.collect(t, d, b));
    assert.equal(d.weapon, "Rapid");
    assert.equal(d.ammo, 24);
    assert.equal(t.rolls, 1);
    assert.ok(b.t >= 3 && b.t <= 6);
  }
});
test("the final special round opens the slot, including with a vehicle ability active", () => {
  for (const weapon of ["Rapid", "Scatter", "Rocket"]) {
    const { t, c, b } = atBox(0);
    Object.assign(c, { ammo: 2, weapon, cd: 0, specialTime: 2, style: 0 });
    t.fire(c);
    assert.equal(c.ammo, 1);
    assert.equal(a.collect(t, c, b), false);
    c.cd = 0;
    t.fire(c);
    assert.equal(c.weapon, "Blaster");
    assert.equal(c.ammo, Infinity);
    assert.ok(a.collect(t, c, b));
    assert.ok(c.orbitReady);
    assert.equal(c.specialTime, 2);
  }
});
test("defensive charges survive blocked placement and EMP; last successful use frees slot", () => {
  for (const defense of ["Mine", "Oil", "EMP"]) {
    const { t, c, b } = atBox(0.99);
    Object.assign(c, { defense, defAmmo: 2, emp: 1 });
    assert.equal(t.deployTrap(c), false);
    assert.ok(!a.eligible(c));
    c.emp = 0;
    t.blocked = () => true;
    assert.ok(!t.deployTrap(c));
    assert.equal(c.defAmmo, 2);
    c.a = c.z > 0 ? 0 : Math.PI;
    t.blocked = () => false;
    assert.ok(t.deployTrap(c));
    assert.equal(c.defAmmo, 1);
    assert.ok(!a.collect(t, c, b));
    c.trapCD = 0;
    assert.ok(t.deployTrap(c));
    assert.ok(a.collect(t, c, b));
    assert.equal(c.shield, 5);
    assert.ok(!a.eligible(c));
    c.shield = 0;
    assert.ok(a.eligible(c));
  }
});
test("queued Orbit survives EMP; active Orbit blocks until interruption or expiry", () => {
  for (const emp of [true, false]) {
    const { t, c, b } = atBox();
    c.orbitReady = true;
    c.emp = 1;
    assert.ok(!a.activate(t, c));
    assert.ok(!a.collect(t, c, b));
    c.emp = 0;
    assert.ok(a.activate(t, c));
    assert.ok(!a.collect(t, c, b));
    c.emp = emp ? 1 : 0;
    if (!emp) for (let j = 0; j < 359; j++) a.step(t, 1 / 60);
    assert.ok(!a.eligible(c));
    a.step(t, 1 / 60);
    assert.ok(a.collect(t, c, b));
    assert.equal(t.rolls, 1);
  }
});
test("instant repair is single-use and does not occupy the slot", () => {
  const { t, c, b } = atBox(0.82);
  c.hp = 42;
  assert.ok(a.collect(t, c, b));
  assert.equal(c.hp, 77);
  assert.ok(a.eligible(c));
  assert.ok(!a.collect(t, c, b));
  const next = t.crates[1];
  Object.assign(c, { x: next.x, y: next.y, z: next.z });
  assert.ok(a.collect(t, c, next));
  assert.equal(c.hp, 100);
  assert.equal(t.rolls, 2);
});
test("mystery life reset, protection and rematch have a clean loadout; legacy starter is preserved", () => {
  const { t, c, b, d } = atBox();
  assert.equal(c.defAmmo, 0);
  assert.ok(a.collect(t, c, b));
  const receipt = c.loot;
  t.damage(c, 999, d);
  assert.ok(c.dead > 0);
  assert.equal(c.weapon, "Blaster");
  assert.ok(!a.eligible(c));
  assert.equal(c.lootAt, -Infinity);
  t.resetCar(c);
  assert.equal(c.defAmmo, 0);
  assert.ok(c.shield > 0 && !a.eligible(c));
  c.shield = 0;
  assert.ok(a.eligible(c));
  const other = t.crates[1];
  Object.assign(c, { x: other.x, y: other.y, z: other.z });
  assert.ok(a.collect(t, c, other));
  assert.ok(c.loot > receipt);
  const rematch = sim();
  assert.ok(
    rematch.cars.every(
      (v) => v.defAmmo === 0 && !v.loot && v.weapon === "Blaster",
    ),
  );
  const legacy = sim({ arsenal: 0 });
  assert.equal(legacy.cars[0].defAmmo, 1);
  legacy.resetCar(legacy.cars[0]);
  assert.equal(legacy.cars[0].defAmmo, 1);
});
test("idle relocation defers while approached or crowded and resynchronizes the same sector", () => {
  const { t, c, d, b } = atBox();
  const g = sim(),
    code = b.code;
  a.receive(g, a.snapshot(t, 1));
  assert.ok(b.moveAt >= 35 && b.moveAt <= 38);
  t.elapsed = b.moveAt;
  Object.assign(c, { weapon: "Rapid", ammo: 1 });
  a.step(t, 1 / 60);
  assert.equal(b.code, code);
  assert.equal(b.t, 0);
  assert.equal(t.rolls, 0);
  for (const car of t.cars) car.dead = 2;
  const pool = t.pools[b.sector];
  t.pools[b.sector] = [];
  t.elapsed += 2;
  a.step(t, 1 / 60);
  assert.equal(b.code, code);
  assert.equal(b.t, 0);
  t.pools[b.sector] = pool;
  t.elapsed += 2;
  a.step(t, 1 / 60);
  assert.notEqual(b.code, code);
  assert.ok(pool.some((p) => p.code === b.code));
  a.receive(g, a.snapshot(t, 2));
  assert.equal(g.crates[0].code, b.code);
  assert.equal(b.t, 0);
  assert.equal(b.y, t.groundAt(b.x, b.z));
});
test("respawn varies between three and six seconds and never rerolls a blocked claim", () => {
  const { t, c, b } = atBox(0.3);
  const delays = new Set();
  for (const v of t.cars) v.dead = 2;
  for (let i = 0; i < 80; i++) {
    Object.assign(c, {
      x: b.x,
      z: b.z,
      y: b.y,
      weapon: "Blaster",
      ammo: Infinity,
      dead: 0,
    });
    const was = b.code;
    assert.ok(a.collect(t, c, b));
    assert.ok(b.t >= 3 && b.t < 6);
    delays.add(b.t);
    a.step(t, b.t - 0.01);
    assert.ok(b.t > 0);
    assert.equal(b.code, was);
    a.step(t, 0.01);
    assert.equal(b.t, 0);
    assert.notEqual(b.code, was);
  }
  assert.ok(delays.size > 1);
  assert.equal(t.rolls, 80);
});
test("bot drops its supply detour when armed and can resume it after the last round", () => {
  const { t, c, b } = atBox();
  for (const other of t.cars) if (other !== c) other.dead = 5;
  for (const box of t.crates) if (box !== b) box.t = 2;
  t.bot(c, 1 / 60);
  assert.equal(c.brain.state, "collect");
  Object.assign(c, { weapon: "Rapid", ammo: 1 });
  t.bot(c, 1 / 60);
  assert.notEqual(c.brain.state, "collect");
  c.cd = 0;
  t.fire(c);
  c.brain.next = 0;
  t.bot(c, 1 / 60);
  assert.equal(c.brain.state, "collect");
});


test("paused or zero-time updates cannot consume input, change physics or advance time", () => {
  const t = sim();
  const car = t.cars[0];
  car.energy = 100;
  car.pendingAbility = "dash";
  const before = [t.elapsed, t.time, car.x, car.z, car.energy];
  for (const dt of [0, -1, NaN, Infinity]) t.update(dt);
  t.paused = true;
  t.update(1 / 60);
  assert.deepEqual([t.elapsed, t.time, car.x, car.z, car.energy], before);
  assert.equal(car.pendingAbility, "dash");
  t.paused = false;
  t.update(1 / 60);
  assert.ok(t.elapsed > before[0]);
});

test("disposing simulations is idempotent and isolates later matches", () => {
  const a = sim(), b = sim();
  a.dispose();
  a.dispose();
  a.update(1 / 60);
  a.broadcastState(1);
  assert.equal(a.active, false);
  assert.equal(a.cars.length, 0);
  assert.equal(a.peers.size, 0);
  assert.equal(a.remoteInputs.size, 0);
  assert.equal(b.cars.length, 4);
  b.update(1 / 60);
  assert.ok(b.elapsed > 0);
});

test("dead drivers do not retain queued fire or trap taps across respawn", () => {
  const t = sim(), c = t.cars[0];
  t.remoteInputs.set(0, {t:0,s:0,b:false,f:false,d:false,trap:false,
    tapFire:true,tapTrap:true,at:t.clock(),seq:1});
  c.dead = 0.01;
  t.update(1 / 60);
  assert.equal(c.dead, 0);
  assert.equal(t.remoteInputs.get(0).tapFire, false);
  assert.equal(t.remoteInputs.get(0).tapTrap, false);
});
