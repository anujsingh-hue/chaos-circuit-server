"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { WebSocket } = require("ws");
const { createSimulation, K } = require("./engine.cjs");
test("existing arena, match-mode and objective combinations produce finite authoritative snapshots", () => {
  let checked = 0;
  for (const map of ["neon", "desert", "ice", "factory"])
    for (const mode of Object.keys(K))
      for (const objective of mode === "ffa" ? ["dm"] : ["dm", "ctf", "dom"]) {
        const snapshots = [];
        const sim = createSimulation(
          {
            map,
            mode,
            objective,
            duration: 180,
            maxHealth: 100,
            weaponRules: "all",
            difficulty: "normal",
            competitive: false,
            abilities: true,
          },
          [
            {
              id: "driver",
              slot: 0,
              name: "Driver",
              style: 2,
              conn: { send: (x) => snapshots.push(x) },
            },
          ],
        );
        const c = sim.cars[0],
          x = c.x,
          z = c.z;
        for (let i = 1; i <= 120; i++) {
          sim.remoteInputs.set(0, {
            t: 1,
            s: 0.1,
            b: i > 60,
            f: true,
            d: false,
            trap: i === 1,
            at: performance.now(),
            seq: i,
          });
          sim.update(1 / 60);
          sim.broadcastState(1 / 60);
        }
        assert.ok(
          sim.cars.every(
            (v) =>
              Number.isFinite(v.x) &&
              Number.isFinite(v.y) &&
              Number.isFinite(v.z),
          ),
          map + " " + mode + " " + objective,
        );
        assert.ok(
          snapshots.some(
            (v) =>
              v.type === "state" &&
              v.prediction.ack > 0 &&
              v.abilityState.length === sim.cars.length,
          ),
        );
        assert.ok(Math.hypot(c.x - x, c.z - z) > 0.1);
        checked++;
      }
  assert.equal(checked, 52);
});
test("ability charge, duration, per-driver isolation and rejection across four maps", () => {
  for (const map of ["neon", "desert", "ice", "factory"]) {
    const sim = createSimulation(
      {
        map,
        mode: "duel",
        objective: "dm",
        duration: 180,
        maxHealth: 100,
        weaponRules: "all",
        difficulty: "normal",
        competitive: false,
        abilities: true,
      },
      [0, 1].map((slot) => ({
        id: String(slot),
        slot,
        name: "Driver" + slot,
        style: 0,
        conn: { send() {} },
      })),
    );
    const [a, b] = sim.cars;
    a.shield = b.shield = 0;
    a.pendingAbility = "dash";
    sim.update(1 / 60);
    assert.equal(a.dash, 0);
    assert.equal(a.energy, 0);
    sim.damage(b, 50, a);
    assert.ok(Math.abs(a.energy - 19) < 0.001);
    assert.equal(b.energy, 0);
    a.energy = 100;
    a.pendingAbility = "dash";
    sim.update(1 / 60);
    assert.equal(a.energy, 70);
    assert.ok(a.dash > 0);
    assert.equal(b.dash, 0);
    a.pendingAbility = "dash";
    sim.update(1 / 60);
    assert.equal(a.energy, 70);
    a.pendingAbility = "pulse";
    sim.update(1 / 60);
    assert.equal(a.energy, 25);
    assert.ok(a.pulse > 0);
    b.energy = 100;
    b.emp = 1;
    b.pendingAbility = "clock";
    sim.update(1 / 60);
    assert.equal(b.clock, 0);
    assert.equal(b.energy, 100);
    b.emp = 0;
    b.pendingAbility = "clock";
    sim.update(1 / 60);
    assert.equal(b.energy, 0);
    assert.equal(b.clock, 5);
    b.dead = 2;
    b.pendingAbility = "dash";
    sim.update(1 / 60);
    assert.equal(b.clock, 0);
    assert.equal(b.dash, 0);
  }
});
test(
  "two real WebSocket clients play on the server; owner departure and authenticated reconnection preserve matches",
  { timeout: 30000 },
  async () => {
    process.env.PORT = "0";
    const { server, shutdown, rooms } = require("./server.cjs");
    if (!server.listening) await once(server, "listening");
    const url = "ws://127.0.0.1:" + server.address().port + "/ws";
    function connect() {
      const ws = new WebSocket(url);
      const pending = [];
      let wake;
      ws.on("message", (d, binary) => {
        if (binary) {
          const end = 4 + d.readUInt32LE(0);
          pending.push({
            ...JSON.parse(require("node:zlib").inflateSync(d.subarray(4, end))),
            ...JSON.parse(d.subarray(end)),
            binary,
          });
        } else pending.push(JSON.parse(d.toString()));
        wake?.();
      });
      const wait = async (predicate) => {
        const end = Date.now() + 5000;
        while (Date.now() < end) {
          const i = pending.findIndex(predicate);
          if (i >= 0) return pending.splice(i, 1)[0];
          await new Promise((resolve) => {
            const t = setTimeout(resolve, 50);
            wake = () => {
              clearTimeout(t);
              resolve();
            };
          });
          wake = null;
        }
        throw Error(
          "Expected message missing: " + pending.map((m) => m.type).join(","),
        );
      };
      return { ws, wait, send: (m) => ws.send(JSON.stringify(m)) };
    }
    let a, b;
    try {
      a = connect();
      b = connect();
      await Promise.all([
        a.wait((m) => m.type === "connected"),
        b.wait((m) => m.type === "connected"),
      ]);
      a.send({
        type: "create",
        name: "Owner",
        classes: 1,
        config: { mode: "duel", map: "factory", objective: "dm" },
      });
      const welcome = await a.wait((m) => m.type === "welcome");
      assert.equal(welcome.admin, true);
      b.send({ type: "join", room: welcome.room, name: "Guest" });
      await b.wait((m) => m.type === "welcome");
      b.send({ type: "ready", ready: true });
      await a.wait(
        (m) =>
          m.type === "roster" &&
          m.list.length === 2 &&
          m.list.every((p) => p.ready),
      );
      a.send({ type: "start" });
      const [sa, sb] = await Promise.all([
        a.wait((m) => m.type === "start"),
        b.wait((m) => m.type === "start"),
      ]);
      assert.notEqual(sa.slot, sb.slot);
      assert.equal(sa.special, 0);
      assert.equal(sa.arsenal, 0);
      assert.equal(sa.classes, 0);
      assert.equal(sb.classes, 0);
      a.send({ type: "input", seq: 1, t: 1, s: 0, f: true });
      b.send({ type: "input", seq: 1, t: 1, s: 0 });
      const [pa, pb] = await Promise.all([
        a.wait((m) => m.type === "state" && m.prediction.ack === 1),
        b.wait((m) => m.type === "state" && m.prediction.ack === 1),
      ]);
      assert.equal(pa.cars.length, 2);
      assert.equal(pb.cars.length, 2);
      a.ws.close();
      await once(a.ws, "close");
      await b.wait((m) => m.type === "roster" && m.admin === true);
      b.send({ type: "input", seq: 2, t: 1, s: 0.5 });
      const after = await b.wait(
        (m) => m.type === "state" && m.prediction.ack === 2,
      );
      assert.ok(after.stateSeq > pb.stateSeq);
      assert.equal(rooms.get(welcome.room).phase, "playing");
      b.send({ type: "input", seq: 1, t: -1, s: 0 });
      const later = await b.wait(
        (m) => m.type === "state" && m.stateSeq > after.stateSeq,
      );
      assert.equal(later.prediction.ack, 2);
      // Simulate ~180 ms of overdue simulation without blocking the test runner.
      const room = rooms.get(welcome.room);
      const prevTime = room.sim.elapsed;
      room.last -= 180;
      const resumed = await b.wait(
        (m) => m.type === "state" && m.elapsed > prevTime,
      );
      assert.ok(
        resumed.elapsed - prevTime >= 0.16,
        "skip stale intermediate frames",
      );
      assert.equal(resumed.prediction.ack, 2);
      assert.ok(resumed.serverGap >= 179, "publish the full scheduler gap");
      assert.ok(room.debt < 1 / 60);
      assert.equal(room.phase, "playing");

      // A new opted-in client resumes within grace, without restarting the game.
      const x = connect(),
        y = connect();
      await Promise.all([
        x.wait((m) => m.type === "connected"),
        y.wait((m) => m.type === "connected"),
      ]);
      x.send({
        type: "create",
        name: "Reconnect owner",
        arsenal: 1,
        special: 1,
        binary: 1,
        resume: 1,
        wire: 3,
        classes: 1,
        abilities: 1,
        config: { mode: "squad", map: "neon" },
      });
      const wx = await x.wait((m) => m.type === "welcome");
      assert.equal(typeof wx.resumeToken, "string");
      y.send({
        type: "join",
        room: wx.room,
        name: "Reconnect guest",
        arsenal: 1,
        special: 1,
        resume: 1,
        wire: 3,
        classes: 1,
        abilities: 1,
      });
      await y.wait((m) => m.type === "welcome");
      y.send({ type: "ready", ready: true });
      await x.wait(
        (m) =>
          m.type === "roster" &&
          m.list.length === 2 &&
          m.list.every((p) => p.ready),
      );
      x.send({ type: "start" });
      const sx = await x.wait((m) => m.type === "start");
      await y.wait((m) => m.type === "start");
      assert.equal(sx.abilities, true);
      assert.equal(sx.classes, 1);
      assert.equal(sx.special, 1);
      const sim = rooms.get(wx.room).sim,
        car = sim.cars[sx.slot];
      assert.equal(sx.arsenal, 1);
      car.shield = 0;
      sim.lootRandom = () => 0;
      const supply = sim.crates[0];
      Object.assign(supply, { x: car.x, z: car.z, y: car.y });
      // Both transports must see the crate while the owner has one shot.
      car.weapon = "Rapid";
      car.ammo = 1;
      sim.supplyDirty = true;
      const blocked = await x.wait(
        (m) =>
          m.type === "state" &&
          m.crates?.[0] === supply.code &&
          m.cars[sx.slot].includes("Rapid"),
      );
      const peerBlocked = await y.wait(
        (m) => m.type === "state" && m.stateSeq === blocked.stateSeq,
      );
      assert.equal(blocked.prediction.loot, undefined);
      assert.deepEqual(blocked.crates, peerBlocked.crates);
      assert.deepEqual(blocked.cars, peerBlocked.cars);
      assert.equal(car.ammo, 1);
      assert.equal(supply.t, 0);
      car.cd = 0;
      sim.fire(car);
      assert.equal(car.weapon, "Blaster");
      const loot = await x.wait(
        (m) => m.type === "state" && m.prediction?.loot === 16,
      );
      const observer = await y.wait(
        (m) => m.type === "state" && m.stateSeq === loot.stateSeq,
      );
      assert.equal(loot.crates[0], 0);
      assert.deepEqual(observer.crates, loot.crates);
      assert.deepEqual(observer.orbit, loot.orbit);
      assert.ok(loot.orbit.includes(sx.slot));
      assert.notEqual(observer.prediction.loot, 16);
      car.energy = 100;
      x.send({
        type: "ability",
        seq: 1,
        action: "dash",
        energy: 9999,
        slot: 1 - sx.slot,
      });
      const ability = await y.wait(
        (m) => m.type === "state" && m.abilityState?.[sx.slot]?.[4] === 1,
      );
      assert.equal(ability.abilityState[sx.slot][0], 70);
      assert.equal(ability.abilityState[1 - sx.slot][4], 0);
      x.send({ type: "ability", seq: 1, action: "pulse" });
      x.send({ type: "input", seq: 1, t: 1, s: 0.2 });
      const px = await x.wait(
        (m) => m.type === "state" && m.prediction.ack === 1,
      );
      const py = await y.wait(
        (m) => m.type === "state" && m.stateSeq === px.stateSeq,
      );
      assert.equal(px.binary, true);
      assert.equal(py.binary, undefined);
      assert.equal(py.prediction.ack, 0);
      assert.deepEqual(py.cars, px.cars);
      x.ws.close();
      await once(x.ws, "close");
      await y.wait(
        (m) =>
          m.type === "roster" &&
          m.list.some((p) => p.id === wx.id && p.connected === false),
      );
      assert.equal(rooms.get(wx.room).owner, wx.id);
      const z = connect();
      await z.wait((m) => m.type === "connected");
      z.send({ type: "resume", room: wx.room, id: wx.id, token: "wrong" });
      await z.wait((m) => m.type === "reject");
      z.send({
        type: "resume",
        room: wx.room,
        id: wx.id,
        token: wx.resumeToken,
      });
      const rz = await z.wait((m) => m.type === "resumed");
      assert.equal(rz.id, wx.id);
      assert.equal(rz.slot, sx.slot);
      assert.equal(rz.lastInput, 1);
      assert.equal(rz.lastAbilitySeq, 1);
      assert.equal(rz.config.abilities, true);
      assert.equal(rz.config.classes, 1);
      assert.equal(rz.config.special, 1);
      assert.equal(rz.config.arsenal, 1);
      assert.equal(rz.phase, "playing");
      const layout = await z.wait(
        (m) => m.type === "state" && m.crates.length > 0,
      );
      assert.equal(layout.crates.length, sim.crates.length);
      assert.ok(layout.orbit.includes(sx.slot));
      z.send({ type: "input", seq: 2, t: 1, s: -0.3 });
      const pz = await z.wait(
        (m) => m.type === "state" && m.prediction.ack === 2,
      );
      assert.ok(pz.stateSeq > px.stateSeq);
      assert.equal(pz.compact, 3);
      assert.equal(typeof pz.streak, "number");
      car.dash = 0;
      car.emp = 0;
      z.send({
        type: "ability",
        seq: 2,
        action: "special",
        slot: 1 - sx.slot,
        style: 3,
        cooldown: 0,
      });
      const special = await z.wait(
        (m) => m.type === "state" && m.specialState?.[sx.slot]?.[0] > 0,
      );
      assert.ok(special.specialState[sx.slot][0] <= 3000);
      assert.equal(special.specialState[1 - sx.slot], null);
      z.send({ type: "ability", seq: 3, action: "special", duration: 99999 });
      z.send({ type: "ability", seq: 4, action: "pulse", energy: 100 });
      const followup = await z.wait(
        (m) => m.type === "state" && m.stateSeq > special.stateSeq + 1,
      );
      assert.ok(
        followup.specialState[sx.slot][0] < special.specialState[sx.slot][0],
      );
      assert.equal(followup.abilityState[sx.slot][2], 0);
      z.send({
        type: "input",
        seq: 3,
        t: 0,
        s: 0,
        f: true,
        damage: 999,
        duration: 999,
      });
      const orbit = await z.wait(
        (m) =>
          m.type === "state" &&
          m.orbit?.some((x) => (x & 15) === sx.slot && x > 15),
      );
      const peerOrbit = await y.wait(
        (m) => m.type === "state" && m.stateSeq === orbit.stateSeq,
      );
      assert.deepEqual(peerOrbit.orbit, orbit.orbit);
      assert.ok(car.orbit > 0 && car.orbit <= 6);
      // Finish with an active reward and use the ordinary rematch messages.
      sim.active = false;
      await z.wait((m) => m.type === "state" && m.ended);
      y.send({ type: "rematch" });
      await z.wait((m) => m.type === "roster" && m.list.every((v) => v.ready));
      z.send({ type: "start" });
      const again = await z.wait((m) => m.type === "start");
      assert.equal(again.arsenal, 1);
      const newSim = rooms.get(wx.room).sim;
      assert.notEqual(newSim, sim);
      assert.ok(
        newSim.cars.every(
          (c) =>
            c.weapon === "Blaster" &&
            c.defAmmo === 0 &&
            !c.orbitReady &&
            !c.orbit &&
            !c.loot,
        ),
      );
      const fresh = await z.wait(
        (m) =>
          m.type === "state" &&
          m.crates?.length &&
          m.crates.every(Boolean) &&
          !m.ended,
      );
      assert.ok(!fresh.orbit && !fresh.prediction.loot);
      z.send({ type: "leave" });
      y.send({ type: "leave" });
      z.ws.close();
      y.ws.close();
    } finally {
      a?.ws.terminate();
      b?.ws.terminate();
      shutdown();
    }
  },
);

test("negotiated classes affect drivers and bots equally, with neutral legacy and competitive fallback", () => {
  const h = require("./handling.cjs");
  function race(style, classes, competitive = false) {
    const sim = createSimulation(
      {
        mode: "duo",
        map: "neon",
        objective: "dm",
        duration: 180,
        competitive,
        classes,
        maxHealth: 100,
        difficulty: "normal",
        weaponRules: "all",
      },
      [{ id: "p", name: "p", slot: 0, style, conn: { send() {} } }],
    );
    const car = sim.cars[0];
    car.a = 0;
    car.vx = car.vz = 0;
    sim.drive(car, 1, 0, false, 1 / 60, false);
    assert.equal(
      h.profile(sim, sim.cars[1]).speed,
      classes && !competitive ? 0.88 : 1,
    );
    return car.vz;
  }
  assert.ok(race(0, 1) > race(1, 1));
  assert.equal(race(0, 0), race(1, 0));
  assert.equal(race(0, 1, true), race(1, 1, true));
  const t = { classVersion: 1, authoritative: true },
    a = { style: 0 },
    b = { style: 1 };
  assert.ok(h.damage(t, a, b, 20, true) > h.damage(t, b, a, 20, true));
  assert.equal(h.impact(t, a, b) + h.impact(t, b, a), 2);
});

const rules = require("./handling.cjs");
function trial(style, competitive = false) {
  const sim = createSimulation(
    {
      map: "factory",
      mode: "duel",
      duration: 180,
      maxHealth: 100,
      objective: "dm",
      competitive,
      abilities: true,
      classes: 1,
      special: 1,
      difficulty: "normal",
      weaponRules: "all",
    },
    [style, 0].map((style, slot) => ({
      style,
      slot,
      name: "D" + slot,
      id: "" + slot,
      conn: { send() {} },
    })),
  );
  const [a, b] = sim.cars;
  a.shield = b.shield = 0;
  return { sim, a, b };
}
for (const [style, duration, cooldown] of [
  [0, 3, 15],
  [1, 4, 22],
  [2, 4, 20],
  [3, 4, 18],
]) {
  test(
    rules.profiles[style].name +
      " server timing, shared prediction, rejection and reset",
    () => {
      const { sim, a, b } = trial(style);
      a.energy = 100;
      a.pendingAbility = "special";
      sim.update(1 / 60);
      assert.equal(a.specialTime, duration);
      assert.equal(a.specialCD, cooldown);
      assert.equal(a.abilitySerial, 1);
      assert.equal(
        rules.profile(sim, a),
        rules.profile(
          { cloud: true, classVersion: 1, specialVersion: 1, overdrive: true },
          a,
        ),
      );
      if (style === 0) {
        assert.equal(rules.profile(sim, a).speed, 1.12 * 1.25);
        assert.equal(rules.profile(sim, a).accel, 1.15 * 1.35);
      }
      if (style === 1) assert.equal(rules.damage(sim, a, b, 112, false), 50);
      if (style === 2) {
        assert.ok(rules.hidden(sim, b, a));
        sim.damage(a, 4, b);
        assert.ok(!rules.hidden(sim, b, a));
        for (let i = 0; i < 40; i++) sim.update(1 / 60);
        assert.ok(rules.hidden(sim, b, a));
        a.cd = 0;
        sim.fire(a);
        assert.equal(a.specialTime, 0);
        a.specialTime = duration;
      }
      if (style === 3) {
        assert.equal(rules.damage(sim, b, a, 9.2, false, true), 15);
        assert.equal(rules.damage(sim, a, b, 20.8, false, true), 13);
      }
      for (const action of ["special", "pulse", "clock", "dash"]) {
        a.pendingAbility = action;
        sim.update(1 / 60);
        assert.equal(a.abilitySerial, 1);
      }
      a.emp = 1;
      sim.update(1 / 60);
      assert.equal(a.specialTime, 0);
      assert.ok(a.specialCD > 0);
      a.emp = 0;
      sim.damage(a, 900, b);
      assert.ok(a.dead > 0);
      a.pendingAbility = "special";
      for (let i = 0; i < 136; i++) sim.update(1 / 60);
      assert.ok(a.dead <= 0);
      assert.ok(a.specialCD > 0);
      assert.equal(a.specialTime, 0);
      const fresh = trial(style);
      assert.ok(rules.canUse(fresh.sim, fresh.a));
      const comp = trial(style, true);
      assert.equal(rules.canUse(comp.sim, comp.a), false);
      const offline = { role: "offline", overdrive: true };
      const car = { style };
      rules.step(offline, car, 1 / 60, "special");
      for (let i = 0; i < duration * 60; i++)
        rules.step(offline, car, 1 / 60, "");
      assert.equal(car.specialTime, 0);
      for (let i = duration * 60; i < cooldown * 60; i++)
        rules.step(offline, car, 1 / 60, "");
      assert.equal(car.specialCD, 0);
      assert.ok(rules.canUse(offline, car));
      for (const k of ["dash", "pulse", "clock", "emp", "dead"])
        assert.equal(rules.canUse(offline, { style, [k]: 1 }), false);
    },
  );
}
test("ram requires closing velocity, one strike per contact window, no team damage", () => {
  const { a, b, sim } = trial(3);
  a.vx = 0;
  a.vz = 14;
  b.vx = b.vz = 0;
  rules.collide(sim, a, b, 1, 0);
  assert.equal(b.hp, 100);
  rules.collide(sim, a, b, 0, -1);
  assert.ok(b.hp < 100);
  const first = b.hp;
  rules.collide(sim, a, b, 0, -1);
  assert.equal(b.hp, first);
  sim.elapsed += 1;
  b.team = a.team;
  rules.collide(sim, a, b, 0, -1);
  assert.equal(b.hp, first);
});
test("bots have the same readiness constraints as humans", () => {
  const { sim, a } = trial(1);
  sim.bot(a, 1 / 60);
  rules.activate(sim, a);
  assert.ok(a.specialTime > 0);
  rules.interrupt(a);
  rules.activate(sim, a);
  assert.equal(a.specialTime, 0);
});
test("snapshot reports the actual age of the last applied input", () => {
  const { sim } = trial(0),
    v = [];
  sim.peers.get("0").conn.send = (m) => v.push(m);
  const input = { seq: 1, t: 1, s: 0, at: performance.now() };
  sim.remoteInputs.set(0, input);
  for (let i = 0; i < 3; i++) sim.update(1 / 60);
  sim.broadcastState(0.05);
  assert.equal(v.at(-1).prediction.held, 2);
  input.seq = 4;
  sim.update(1 / 60);
  sim.broadcastState(0.05);
  assert.equal(v.at(-1).prediction.held, 0);
});

function fixture() {
  const { sim, a, b } = trial(1);
  sim.obstacles = [];
  sim.ramps = [];
  sim.bridges = [];
  sim.crates = [];
  sim.boostPads = [];
  sim.makeGrid();
  Object.assign(a, { x: 0, z: 0, y: 0, a: 0, cd: 0, vx: 0, vz: 4, speed: 4 });
  Object.assign(b, { x: 0, z: 12, y: 0, a: Math.PI, vx: 0, vz: 0 });
  return { sim, a, b };
}
test("unproductive pursuit commits to a tangent, while effective circling is allowed", () => {
  for (const scoring of [false, true]) {
    const { sim, a } = fixture();
    sim.drive = () => {};
    sim.fire = () => {};
    for (let i = 0; i < 85; i++) {
      sim.elapsed = i / 60;
      a.a = i * 0.055;
      a.x = 3 * Math.cos(a.a);
      a.z = 3 * Math.sin(a.a);
      if (scoring && i % 15 === 0) a.damageDone++;
      sim.bot(a, 1 / 60);
    }
    assert.equal(a.brain.state === "escape", !scoring);
    if (!scoring) {
      const goal = a.brain.goal;
      assert.ok(a.brain.escapeCD > sim.elapsed + 1);
      sim.elapsed += 0.2;
      sim.bot(a, 1 / 60);
      assert.equal(a.brain.goal, goal);
    }
  }
});
test("blocked kart reverses then commits to a new approach", () => {
  const { sim, a } = fixture();
  sim.obstacles = [[0, 2.5, 8, 1, 4]];
  sim.makeGrid();
  a.vz = 0;
  let reverse = 0;
  sim.drive = (c, throttle) => {
    if (throttle < 0) reverse++;
  };
  for (let i = 0; i < 72; i++) {
    sim.elapsed = i / 60;
    sim.bot(a, 1 / 60);
  }
  assert.ok(reverse > 10);
  assert.equal(a.brain.state, "escape");
});
test("line of sight, cloak and teammate screening prevent inappropriate fire", () => {
  const { sim, a, b } = fixture();
  sim.drive = () => {};
  sim.obstacles = [[0, 5, 4, 1, 5]];
  sim.bot(a, 1 / 60);
  assert.equal(a.brain.target, null);
  sim.obstacles = [];
  b.style = 2;
  b.specialTime = 1;
  sim.elapsed = 0.3;
  sim.bot(a, 1 / 60);
  assert.equal(a.brain.target, null);
  b.revealTime = 0.5;
  sim.elapsed = 0.6;
  sim.bot(a, 1 / 60);
  assert.equal(a.brain.target, b);
  const ally = { ...a, i: 2, z: 6, brain: null };
  sim.cars.push(ally);
  a.z = 2;
  sim.elapsed = 0.96;
  sim.bot(a, 1 / 60);
  assert.equal(a.shotsFired, 0);
  ally.x = 11;
  sim.elapsed = 1.2;
  sim.bot(a, 1 / 60);
  assert.equal(a.shotsFired, 1);
});
test("target lock resists distractions and expires on concealment", () => {
  const { sim, a, b } = fixture();
  sim.drive = () => {};
  sim.bot(a, 1 / 60);
  assert.equal(a.brain.target, b);
  const second = { ...b, i: 3, z: 4 };
  sim.cars.push(second);
  sim.elapsed = 0.25;
  sim.bot(a, 1 / 60);
  assert.equal(a.brain.target, b);
  b.style = 2;
  b.specialTime = 2;
  sim.bot(a, 1 / 60);
  assert.equal(a.brain.target, second);
});
test("cover inside the muzzle segment stops shots, spent pickups fall back immediately", () => {
  const { sim, a, b } = fixture();
  Object.assign(a, { weapon: "Rocket", ammo: 1 });
  sim.obstacles = [[0, 1.54, 5, 0.12, 4]];
  sim.fire(a);
  assert.equal(a.weapon, "Blaster");
  assert.equal(a.ammo, Infinity);
  assert.equal(a.cd, 0.85);
  sim.update(1 / 60);
  assert.equal(sim.shots.length, 0);
  assert.equal(b.hp, 100);
});
test("healthy drivers leave repair for others and camped team spawns choose a safe start", () => {
  const { sim, a, b } = fixture(),
    combat = require("./combat.cjs");
  assert.equal(combat.useful(sim, a, { kind: "Repair" }), false);
  a.hp = 48;
  assert.ok(combat.useful(sim, a, { kind: "Repair" }));
  sim.cars.push({ ...a, i: 2, x: 30 });
  b.z = 0;
  assert.deepEqual(
    combat.spawn(sim, a, (i) => [i * 10, 0]),
    [20, 0],
  );
});
test("four gameplay weapons share damage, cooldown and ammo rules", () => {
  for (const [name, v, damage, delay, count] of [
    ["Blaster", 48, 20, 0.27, 1],
    ["Rocket", 29, 60, 0.85, 1],
    ["Rapid", 56, 11, 0.115, 1],
    ["Scatter", 48, 13, 0.65, 5],
  ]) {
    const { sim, a } = fixture();
    a.weapon = name;
    a.ammo = 3;
    sim.fire(a);
    sim.fire(a);
    assert.equal(sim.shots.length, count);
    assert.equal(a.ammo, 2);
    assert.equal(a.cd, delay);
    assert.equal(sim.shots[0].damage, damage);
    assert.equal(sim.shots[0].v, v);
  }
});

test("R4 only slows a client with sustained stale echo and recovers after progress", () => {
  const flow = require("./flow.cjs"),
    p = { resumeEnabled: true },
    healthy = { resumeEnabled: true };
  for (const q of [p, healthy]) flow.reset(q);
  for (let i = 1; i < 16; i++) {
    for (const q of [p, healthy]) {
      q.lastWorld = i + 5;
      q.lastStateAt = i * 50 - 50;
    }
    flow.feedback(healthy, i, i * 50);
    flow.feedback(p, 1, i * 50);
    assert.ok(!flow.skip(healthy, 0, i * 50));
  }
  assert.ok(flow.skip(p, 0, 750));
  assert.ok(!flow.skip(p, 0, 800));
  flow.feedback(p, 999, 800);
  assert.equal(p.echo, 1);
  flow.feedback(p, 20, 850);
  p.lastStateAt = 1000;
  assert.ok(!flow.skip(p, 0, 1050));
  flow.reset(p);
  assert.equal(p.slowUntil, 0);
  assert.equal(p.echo, 0);
});
test("R4 limits queued bytes by payload size, with legacy and draining paths", () => {
  const flow = require("./flow.cjs"),
    p = { worldBytes: 1500, lastStateAt: 500, resumeEnabled: true };
  assert.ok(!flow.skip(p, 0, 550));
  assert.ok(flow.skip(p, 1600, 550));
  assert.ok(!flow.skip(p, 0, 600));
  assert.ok(flow.skip(p, 4500, 700));
  assert.ok(!flow.skip({ ...p, resumeEnabled: false }, 1600, 550));
});
