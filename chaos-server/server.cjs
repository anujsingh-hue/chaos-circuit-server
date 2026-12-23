"use strict";
const flow = require("./flow.cjs");
const security = require("./security.cjs");
const {createEconomy,rewardFor} = require("./economy.cjs");
// Do not activate persistent economy until the database migration has been verified.
const economy = process.env.CC_SECURE_ECONOMY_ENABLED === "1" ? createEconomy() : createEconomy({url:"",key:""});
const accounts = new Map();
const http = require("node:http");
const { randomBytes, randomUUID, randomInt } = require("node:crypto");
const { WebSocketServer, WebSocket } = require("ws");
const { createSimulation, K } = require("./engine.cjs");
const STEP = 1 / 60,
  MAX_ROOMS = 4,
  MAX_CONNECTIONS = 64;
const rooms = new Map(),
  RESUME_GRACE = 15000,
  alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const pick = (v, a, d) => (a.includes(v) ? v : d);
const clamp = (x, a, b) =>
  Number.isFinite(x) ? Math.max(a, Math.min(b, x)) : 0;
const nickname = security.name;
const pref = (x) => pick(x, ["blue", "red", "auto"], "auto");
function config(x = {}) {
  if (!x || typeof x !== "object") x = {};
  const competitive = x.competitive === true,
    mode = pick(x.mode, Object.keys(K), "duo");
  return {
    mode,
    map: pick(x.map, ["neon", "desert", "ice", "factory"], "neon"),
    duration: competitive
      ? 180
      : pick(x.duration, [120, 180, 300], 180),
    objective:
      mode === "ffa" ? "dm" : pick(x.objective, ["dm", "ctf", "dom"], "dm"),
    maxHealth: competitive
      ? 100
      : pick(x.maxHealth, [60, 100, 150], 100),
    weaponRules: competitive
      ? "basic"
      : pick(x.weaponRules, ["all", "noTraps", "basic"], "all"),
    difficulty: pick(x.difficulty, ["easy", "normal", "hard"], "normal"),
    competitive,
    humanOnly: competitive || x.humanOnly === true,
  };
}
function code() {
  let s;
  do {
    s = Array.from(randomBytes(6), (n) => alphabet[n % 32]).join("");
  } while (rooms.has(s));
  return s;
}
const fields = {
  cars: "i team name x z a y pitch bank airborne travel loadPitch roll rampId bridge style speed spin steer boosting handbrake hp k d damageDone shotsFired shotsHit assists captures holdTime dead shield nitro weapon ammo color hitSeq damageSeq attackX attackZ defense defAmmo trapCD oil emp",
  shots: "x z y a kind",
  traps: "x z y kind arm life",
  fx: "x z y vx vz vy life color",
  flags: "team bx bz x z carrier drop",
  zones: "x z owner progress claim contested",
  feed: "text t",
  floaters: "x z y n t",
};
for (const k in fields) fields[k] = fields[k].split(" ");
const layout = Object.entries(fields);
function pack(m) {
  const out = { ...m, compact: 3 };
  for (const [key, keys] of layout) {
    if (!Array.isArray(m[key])) continue;
    const items = m[key],
      rows = [];
    const rounded = key !== "cars" && key !== "shots";
    for (let j = 0; j < items.length; j++) {
      const entry = items[j],
        row = [];
      for (let k = 0; k < keys.length; k++) {
        const field = keys[k],
          value = entry[field];
        row.push(
          (rounded || field === "holdTime") && typeof value === "number"
            ? Math.round(value * 1000) / 1000
            : (value ?? null),
        );
      }
      rows.push(row);
    }
    out[key] = rows;
  }
  return out;
}
// Engine creates one fresh cars array for each broadcast, shared across recipients.
// Cache only common fields. Never share acknowledgements, streaks or medal data.
const packedFrames = new WeakMap();
const { deflateSync } = require("node:zlib");
const handling = require("./handling.cjs");
// R1 frame = uint32 LE compressed length, one shared zlib JSON block, personal JSON.
// Older clients and controls always use JSON text. No cross-frame dictionary.
function compactState(payload, binary, room, streak) {
  const { prediction, medals, human } = payload;
  let frame = packedFrames.get(payload.cars);
  if (!frame) {
    const common = pack(payload);
    common.serverHz = room?.hz ?? 60;
    common.serverGap = room?.gap ?? 0;
    delete common.prediction;
    delete common.medals;
    delete common.streak;
    delete common.human;
    frame = { json: JSON.stringify(common) };
    packedFrames.set(payload.cars, frame);
  }
  const tail = JSON.stringify({ prediction, medals, streak, human });
  if (binary && frame.json.length >= 1024) {
    if (!frame.block) {
      const compressed = deflateSync(frame.json, { level: 1 });
      frame.block = Buffer.allocUnsafe(4 + compressed.length);
      frame.block.writeUInt32LE(compressed.length);
      compressed.copy(frame.block, 4);
    }
    const data = Buffer.allocUnsafe(
      frame.block.length + Buffer.byteLength(tail),
    );
    frame.block.copy(data);
    data.write(tail, frame.block.length);
    return data;
  }
  return tail === "{}"
    ? frame.json
    : frame.json.slice(0, -1) + "," + tail.slice(1);
}
// Runtime counters cover the service, not any particular driver.
const { readFile } = require("node:fs");
let prevCPU = process.cpuUsage(),
  quotaBase = null,
  cgroupAvailable = true;
function sampleQuota(done) {
  if (!cgroupAvailable) return done(null);
  readFile("/sys/fs/cgroup/cpu.stat", "utf8", (err, raw) => {
    if (err) {
      cgroupAvailable = false;
      return done(null);
    }
    const periods = /^nr_throttled (\d+)/m.exec(raw),
      duration = /^throttled_usec (\d+)/m.exec(raw);
    if (periods && duration)
      return done({ count: +periods[1], us: +duration[1] });
    cgroupAvailable = false;
    done(null);
  });
}

const metrics = {
  steps: 0,
  snapshots: 0,
  bytes: 0,
  drops: 0,
  paced: 0,
  maxQueue: 0,
  maxDelay: 0,
  simMax: 0,
  sendMax: 0,
  late: 0,
  maxBatch: 0,
  discarded: 0,
  frames: 0,
  roomSeconds: 0,
  stamp: performance.now(),
  hz: 60,
};
function report() {
  const now = performance.now(),
    secs = (now - metrics.stamp) / 1000,
    active = [...rooms.values()].filter((r) => r.phase === "playing");
  const cpu = process.cpuUsage(),
    used = cpu.user + cpu.system - prevCPU.user - prevCPU.system;
  prevCPU = cpu;
  if (metrics.frames || active.length) {
    const reportData = {
      activeRooms: active.length,
      physicsSteps: metrics.steps,
      averageRoomTickHz: Math.round(
        metrics.steps / Math.max(0.001, metrics.roomSeconds),
      ),
      schedulerMaxGapMs: Math.round(metrics.maxDelay),

      cpuCores: +(used / (secs * 1e6)).toFixed(4),
      tickMaxMs: +metrics.simMax.toFixed(2),
      snapshotMaxMs: +metrics.sendMax.toFixed(2),
      gapsOver35: metrics.late,
      stepsPerTurnMax: metrics.maxBatch,
      discardedMs: Math.round(metrics.discarded * 1000),
      snapshots: metrics.snapshots,
      outKiB: Math.round(metrics.bytes / 1024),
      bufferDrops: metrics.drops,
      pacedSkips: metrics.paced,
      queuePeakBytes: metrics.maxQueue,
      periodSec: Math.round(secs),
    };
    // Keep cgroup deltas aligned with the same reporting window as the gaps.
    sampleQuota((current) => {
      if (current && quotaBase) {
        reportData.throttleEvents = current.count - quotaBase.count;
        reportData.throttleMs = Math.round((current.us - quotaBase.us) / 1000);
      }
      quotaBase = current;
      console.log("NET5 " + JSON.stringify(reportData));
    });
  }
  Object.assign(metrics, {
    steps: 0,
    snapshots: 0,
    bytes: 0,
    drops: 0,
    paced: 0,
    maxQueue: 0,
    maxDelay: 0,
    simMax: 0,
    sendMax: 0,
    late: 0,
    maxBatch: 0,
    discarded: 0,
    frames: 0,
    roomSeconds: 0,
    stamp: now,
  });
}
function send(p, m) {
  const ws = p.ws;
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  if (m.type === "state" && !m.ended) {
    const now = performance.now();
    if (ws.bufferedAmount > 262144) {
      ws.close(1013, "Slow connection");
      return false;
    }
    const queued = ws.bufferedAmount;
    metrics.maxQueue = Math.max(metrics.maxQueue, queued);
    if (flow.skip(p, queued, now)) {
      if (m.crates?.length && p.room?.arsenal) p.room.sim.supplyDirty = true;
      p.dropped++;
      if (queued) metrics.drops++;
      else metrics.paced++;
      return false;
    }
  }
  if (ws.bufferedAmount > 262144) {
    ws.close(1013, "Slow connection");
    return false;
  }
  try {
    let data;
    if (m.type === "state") {
      const r = p.room;
      const streak =
        p.resumeEnabled && !p.spectator && r?.sim
          ? (r.sim.cars[p.slot]?.streak ?? 0)
          : undefined;
      data =
        p.wire === 3
          ? compactState(m, p.binary && !m.ended, r, streak)
          : JSON.stringify({
              ...m,
              serverHz: r?.hz ?? 60,
              serverGap: r?.gap ?? 0,
              streak,
            });
    } else data = JSON.stringify(m);
    ws.send(data);
    if (m.type === "state") {
      p.lastStateAt = performance.now();
      metrics.snapshots++;
      const bytes = Buffer.byteLength(data);
      p.worldBytes = p.worldBytes ? (p.worldBytes * 7 + bytes) / 8 : bytes;
      p.lastWorld = m.stateSeq;
      metrics.bytes += bytes;
    }
    return true;
  } catch {
    return false;
  }
}
function broadcast(r, m) {
  for (const p of r.players.values()) send(p, m);
}
function reject(p, reason) {
  send(p, { type: "reject", reason });
}
function roster(r) {
  const list = [...r.players.values()]
    .sort((a, b) => Number(b.id === r.owner) - Number(a.id === r.owner))
    .map((p) => ({
      id: p.id,
      name: p.name,
      style: p.style,
      pref: p.spectator ? "spectator" : p.pref,
      ready: p.id === r.owner || p.ready,
      host: p.id === r.owner,
      connected: !!p.ws && p.ws.readyState === WebSocket.OPEN,
    }));
  for (const p of r.players.values())
    send(p, {
      type: "roster",
      list,
      config: r.config,
      owner: r.owner,
      admin: p.id === r.owner,
      room: r.code,
    });
}
function disposeRoomSimulation(r) {
  r.sim?.dispose();
  r.sim = null;
}
function neutralize(p) {
  const sim = p.room?.sim;
  if (!sim || p.spectator || p.slot < 0) return;
  const car = sim.cars[p.slot];
  if (!car) return;
  car.pendingAbility = "";
  sim.remoteInputs.set(p.slot, {
    t: 0, s: 0, b: false, f: false, d: false, trap: false,
    assist: false, tapFire: false, tapTrap: false,
    at: performance.now(), seq: p.lastInput || 0,
  });
}
function remove(p) {
  clearTimeout(p.detachTimer);
  p.detachTimer = null;
  const r = p.room;
  if (!r) return;
  neutralize(p);
  p.room = null;
  if(p.account && accounts.get(p.account)===p) accounts.delete(p.account);
  p.account=null; p.wallet=null; p.profileToken=null;
  r.players.delete(p.id);
  if (r.sim) {
    r.sim.peers.delete(p.id);
    if (!p.spectator) {
      r.sim.remoteInputs.delete(p.slot);
      r.sim.humanMatch = false;
    }
  }
  if (!r.players.size) {
    disposeRoomSimulation(r);
    rooms.delete(r.code);
    return;
  }
  if (r.owner === p.id) {
    const next = [...r.players.values()].find((v) => !v.spectator);
    if (next) {
      r.owner = next.id;
      next.ready = true;
    } else {
      broadcast(r, { type: "closed", reason: "No drivers remaining" });
      for (const v of r.players.values()) {
        clearTimeout(v.detachTimer);
        v.detachTimer = null;
        v.room = null;
        if(v.account && accounts.get(v.account)===v) accounts.delete(v.account);
      }
      disposeRoomSimulation(r);
      rooms.delete(r.code);
      return;
    }
  }
  roster(r);
}
async function enter(p, m, create) {
  if (p.entering) return;
  if (p.room) return reject(p, "Leave your current room first");
  p.entering = true; p.cancelEntry = false;
  try {
    if (economy.enabled && m.security === 1 && (create || m.spectator !== true)) {
      const identity = await economy.open(m.profileToken);
      if (p.cancelEntry || !p.ws || p.ws.readyState !== WebSocket.OPEN) return;
      if (accounts.has(identity.account) && accounts.get(identity.account) !== p) return reject(p, "Profile already connected");
      p.account = identity.account; p.wallet = identity.profile; p.profileToken = identity.token;
    }
    return enterRoom(p,m,create);
  } catch { reject(p,"Secure profile unavailable; retry later"); }
  finally { p.entering = false; if(!p.room) {p.account=null;p.wallet=null;p.profileToken=null;} }
}
function enterRoom(p, m, create) {
  if (p.room) return reject(p, "Leave your current room first");
  let r;
  if (create) {
    if (rooms.size >= MAX_ROOMS) return reject(p, "Server at room capacity");
    r = {
      code: code(),
      owner: p.id,
      players: new Map(),
      config: config(m.config),
      sim: null,
      phase: "lobby",
      debt: 0,
      last: performance.now(),
    };
    rooms.set(r.code, r);
    p.spectator = false;
  } else {
    const c = security.roomCode(m.room);
    if (!/^[A-Z2-9]{6}$/.test(c) || !(r = rooms.get(c)))
      return reject(p, "Room not found");
    if (r.phase !== "lobby") return reject(p, "Match already started");
    p.spectator = m.spectator === true;
    if (
      [...r.players.values()].filter((v) => v.spectator === p.spectator)
        .length >= (p.spectator ? 4 : 12)
    )
      return reject(p, "Room full");
  }
  p.secure = m.security === 1;
  p.binary = m.binary === 1;
  p.arsenal = m.arsenal === 1;
  p.special = m.special === 1;
  p.classSupport = m.classes === 1;
  p.wire = m.wire === 3 ? 3 : 0;
  p.resumeEnabled = m.resume === 1;
  p.abilities = m.abilities === 1;
  p.token = p.resumeEnabled ? randomUUID() : null;
  p.name = nickname(m.name);
  p.pref = pref(m.pref);
  p.style = p.wallet ? p.wallet.selected : economy.enabled ? 0 : security.style(m.style);
  p.ready = create;
  p.slot = -1;
  p.room = r;
  r.players.set(p.id, p);
  if (p.account) accounts.set(p.account,p);
  send(p, {
    type: "welcome",
    economy: !!p.wallet,
    ...(p.wallet ? {profile:p.wallet,profileToken:p.profileToken} : {}),
    id: p.id,
    room: r.code,
    ...(p.resumeEnabled
      ? { resumeToken: p.token, resumeGrace: RESUME_GRACE }
      : {}),
    admin: p.id === r.owner,
    slot: -1,
    spectator: p.spectator,
    config: r.config,
  });
  roster(r);
}
function updateRules(r, raw) {
  const next = config(raw);
  if (Object.keys(next).every((k) => r.config[k] === next[k])) return false;
  r.config = next;
  for (const v of r.players.values()) v.ready = v.id === r.owner;
  roster(r);
  return true;
}
function start(p, r) {
  if (r.owner !== p.id || r.phase === "playing") return;
  const drivers = [...r.players.values()].filter((v) => !v.spectator),
    n = K[r.config.mode][0];
  if (drivers.length < 2) return reject(p, "Invite at least one friend");
  if (drivers.some(v=>v.purchasing)) return reject(p,"Wait for vehicle purchase");
  if (drivers.some((v) => !v.ws || v.ws.readyState !== WebSocket.OPEN))
    return reject(p, "Waiting for disconnected drivers to return");
  if (drivers.length > n) return reject(p, "Select a larger mode");
  if (r.config.humanOnly && drivers.length !== n)
    return reject(p, "This match requires " + n + " human drivers");
  if (drivers.some((v) => v.id !== r.owner && !v.ready))
    return reject(p, "Waiting for drivers to ready up");
  const slots = Array.from({ length: n }, (_, i) => i);
  drivers.sort(
    (a, b) =>
      Number(a.pref === "auto") - Number(b.pref === "auto") ||
      Number(b.id === r.owner) - Number(a.id === r.owner),
  );
  for (const v of drivers) {
    let i =
      r.config.mode === "ffa" || v.pref === "auto"
        ? -1
        : slots.findIndex((s) => s % 2 === (v.pref === "red" ? 1 : 0));
    if (i < 0) i = 0;
    v.slot = slots.splice(i, 1)[0];
    flow.reset(v);
    v.lastInput = 0;
    v.lastAbilitySeq = 0;
    v.lastAbilityAt = undefined;
  }
  const members = [...r.players.values()].map((v) => ({
    id: v.id,
    slot: v.slot,
    name: v.name,
    style: v.style,
    spectator: v.spectator,
    conn: { send: (m) => send(v, m) },
  }));
  try {
    r.classes =
      !r.config.competitive && drivers.every((v) => v.classSupport) ? 1 : 0;
    r.abilities = drivers.every((v) => v.abilities) && !r.config.competitive;
    r.special =
      r.classes && r.abilities && drivers.every((v) => v.special) ? 1 : 0;
    // Never switch a running match on reconnect. Older peers retain named pickups.
    r.arsenal =
      !r.config.competitive &&
      r.config.weaponRules !== "basic" &&
      [...r.players.values()].every((v) => v.arsenal)
        ? 1
        : 0;
    disposeRoomSimulation(r);
    r.sim = createSimulation(
      {
        ...r.config,
        classes: r.classes,
        special: r.special,
        arsenal: r.arsenal,
        abilities: r.abilities,
        lootRandom: () => randomInt(1000000) / 1000000,
      },
      members,
    );
    r.matchId = randomUUID();
    r.rewarded = false;
    r.phase = "playing";
    r.debt = 0;
    r.last = performance.now();
    r.snapDebt = 0;
    r.snapshotAt = r.last;
    if (!loop) {
      if (!metrics.frames)
        sampleQuota((value) => {
          quotaBase = value;
        });
      schedule(r.last + STEP * 1000);
    }
    r.hz = 60;
    r.gap = 0;
    r.tickCount = 0;
    r.tickStamp = r.last;
    for (const v of r.players.values())
      send(v, {
        type: "start",
        match: r.matchId,
        ...r.config,
        classes: r.classes,
        special: r.special,
        arsenal: r.arsenal,
        abilities: r.abilities,
        slot: v.spectator ? 0 : v.slot,
        spectator: v.spectator,
        hostTeam: 0,
        admin: v.id === r.owner,
      });
    r.sim.broadcastState(0.1);
  } catch (e) {
    console.error("simulation start failed", e);
    disposeRoomSimulation(r);
    r.phase = "lobby";
    reject(p, "Server could not start the match");
  }
}
function message(p, m) {
  if (
    !m ||
    typeof m !== "object" ||
    Array.isArray(m) ||
    typeof m.type !== "string"
  )
    return;
  if (m.type !== "input" && m.type !== "ability") {
    const now = performance.now();
    if (!p.controlAt || now - p.controlAt > 1000) { p.controlAt = now; p.controls = 0; }
    if (++p.controls > 18) return;
  }
  if (m.type === "ping") {
    if (Number.isFinite(m.stamp))
      send(p, { type: "pong", stamp: m.stamp, queue: p.ws.bufferedAmount });
    return;
  }
  if (m.type === "create" || m.type === "join")
    return enter(p, m, m.type === "create");
  if (m.type === "leave") { p.cancelEntry = true; return remove(p); }
  const r = p.room;
  if (!r) return;
  const admin = p.id === r.owner;
  switch (m.type) {
    case "hello":
      if (r.phase === "lobby") {
        if (
          p.name === nickname(m.name) &&
          p.style === (p.wallet ? p.wallet.selected : economy.enabled ? 0 : security.style(m.style)) &&
          p.pref === pref(m.pref)
        )
          return;
        p.name = nickname(m.name);
        p.style = p.wallet ? p.wallet.selected : economy.enabled ? 0 : security.style(m.style);
        p.pref = pref(m.pref);
        roster(r);
      }
      break;
    case "purchase":
      if (r.phase !== "lobby" || p.spectator || !p.account || p.purchasing) return;
      p.purchasing = true;
      { const account=p.account;
      economy.purchase(account,m.style).then(profile=>{
        if(p.account!==account || p.room!==r) return;
        p.wallet=profile; if(r.phase==="lobby") p.style=profile.selected;
        send(p,{type:"profile",profile}); roster(r);
      }).catch(()=>reject(p,"Purchase not authorized")).finally(()=>{p.purchasing=false;}); }
      break;
    case "ready":
      if (
        r.phase === "lobby" &&
        !p.spectator &&
        p.ready !== (m.ready === true)
      ) {
        p.ready = m.ready === true;
        roster(r);
      }
      break;
    case "configure":
      if (admin && r.phase === "lobby") {
        updateRules(r, m.config);
      }
      break;
    case "start":
      if (admin) {
        if (m.config && r.phase === "lobby") updateRules(r, m.config);
        start(p, r);
      }
      break;
    case "roomLobby":
      if (admin && r.phase !== "playing") {
        r.phase = "lobby";
        disposeRoomSimulation(r);
        for (const v of r.players.values()) v.ready = v.id === r.owner;
        broadcast(r, { type: "roomLobby" });
        roster(r);
      }
      break;
    case "rematch":
      if (r.phase === "ended" && !p.spectator && !p.ready) {
        p.ready = true;
        roster(r);
      }
      break;
    case "ability": {
      if (
        !r.abilities ||
        r.phase !== "playing" ||
        p.spectator ||
        !p.abilities ||
        !r.sim ||
        p.slot < 0 ||
        !security.epochOK(p,r,m) ||
        !security.nextSeq(m.seq,p.lastAbilitySeq) ||
        !(
          ["dash", "pulse", "clock"].includes(m.action) ||
          (r.special === 1 && p.special && m.action === "special")
        )
      )
        return;
      const now = performance.now();
      if (p.lastAbilityAt !== undefined && now - p.lastAbilityAt < 80) return;
      p.lastAbilityAt = now;
      p.lastAbilitySeq = m.seq;
      const c = r.sim.cars[p.slot];
      if (
        c &&
        c.dead <= 0 &&
        c.emp <= 0 &&
        !c.pendingAbility &&
        !c.specialTime &&
        (m.action !== "special" || handling.canUse(r.sim, c))
      )
        c.pendingAbility = m.action;
      break;
    }
    case "input":
      if (
        r.phase !== "playing" ||
        p.spectator ||
        !r.sim ||
        p.slot < 0 ||
        !security.epochOK(p,r,m) ||
        !security.nextSeq(m.seq,p.lastInput)
      )
        return;
      const controls = security.input(m,r.config.competitive);
      if (!controls) return;
      p.lastInput = m.seq;
      flow.feedback(p, m.rx, performance.now());
      const prior = r.sim.remoteInputs.get(p.slot);
      const car = r.sim.cars[p.slot];
      if (!car) return;
      // Preserve a tap that starts and ends between two physics ticks.
      const pending =
        car.dead <= 0 &&
        prior &&
        prior.seq > 0 &&
        prior.seq !== r.sim.cars[p.slot].inputAck &&
        performance.now() - prior.at < 100;
      r.sim.remoteInputs.set(p.slot, {
        ...controls,
        tapFire: !!(pending && (prior.f || prior.tapFire)),
        tapTrap: !!(pending && (prior.trap || prior.tapTrap)),
        at: performance.now(),
        seq: m.seq,
      });
      break;
  }
}
const server = http.createServer((req, res) => {
  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(
      JSON.stringify({
        status: "ok",
        service: "chaos-circuit-authoritative",
        protocol: 1,
        resume: 1,
        abilities: 1,
        rooms: rooms.size,
        active: [...rooms.values()].filter((r) => r.phase === "playing").length,
        tickHz: 60,
        snapshotHz: 20,
      }),
    );
    return;
  }
  res.writeHead(404);
  res.end();
});
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: 8192,
  perMessageDeflate: false,
});
server.on("upgrade", (req, socket, head) => {
  const o = req.headers.origin || "",
    allowed =
      o === "https://chaos-circuit-playtest.vercel.app" ||
      /^https:\/\/chaos-circuit-playtest-[a-z0-9-]+-anuj-f57c\.vercel\.app$/.test(
        o,
      ) ||
      !o;
  if (req.url !== "/ws" || !allowed || wss.clients.size >= MAX_CONNECTIONS) {
    socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
});
wss.on("connection", (ws) => {
  let p = {
    id: randomUUID(),
    ws,
    room: null,
    alive: true,
    dropped: 0,
    window: performance.now(),
    count: 0,
  };
  ws.on("pong", () => {
    if (p.ws === ws) p.alive = true;
  });
  ws.on("message", (data, binary) => {
    if (p.ws !== ws) return;
    if (binary) return ws.close(1003, "JSON required");
    const now = performance.now();
    if (now - p.window >= 1000) {
      p.window = now;
      p.count = 0;
    }
    if (++p.count > 90) return ws.close(1008, "Rate limit");
    let m;
    try {
      m = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (m?.type === "resume" && !p.room) {
      const room = rooms.get(security.roomCode(m.room));
      const old =
        room &&
        [...room.players.values()].find(
          (v) =>
            v.resumeEnabled &&
            security.sameToken(m.token,v.token) &&
            m.id === v.id,
        );
      if (!old) return reject(p, "Session expired. Rejoin the room.");
      neutralize(old);
      const previous = old.ws;
      clearTimeout(old.detachTimer);
      old.detachTimer = null;
      old.binary = m.binary === 1;
      old.ws = ws;
      old.alive = true;
      // Preserve the session rate window across socket replacement.
      flow.reset(old);
      old.lastStateAt = 0;
      p = old;
      if (previous && previous !== ws)
        try {
          previous.close(1000, "Connection replaced");
        } catch {}
      send(p, {
        type: "resumed",
        id: p.id,
        room: room.code,
        admin: p.id === room.owner,
        slot: p.slot,
        spectator: p.spectator,
        phase: room.phase,
        match: room.matchId,
        ...(p.wallet ? {profile:p.wallet,economy:true} : {}),
        lastInput: p.lastInput || 0,
        lastAbilitySeq: p.lastAbilitySeq || 0,
        config: {
          ...room.config,
          classes: room.classes,
          special: room.special,
          arsenal: room.arsenal,
          abilities: !!room.abilities,
        },
      });
      if (room.sim && room.arsenal) room.sim.supplyDirty = true;
      roster(room);
      // The next scheduled snapshot carries the current ACK. A reconnect
      // must not force a room-wide broadcast or advance the snapshot clock.
      if (room.sim && room.phase === "ended") room.sim.broadcastState(0.05);
      return;
    }
    try {
      message(p, m);
    } catch (e) {
      console.error("message error", e);
      reject(p, "Server message failed");
    }
  });
  const detach = () => {
    if (p.ws !== ws) return;
    p.ws = null;
    if (closed) return;
    if (!p.room) return;
    if (!p.resumeEnabled) {
      remove(p);
      return;
    }
    const r = p.room;
    neutralize(p);
    clearTimeout(p.detachTimer);
    p.detachTimer = setTimeout(() => {
      if (!p.ws) remove(p);
    }, RESUME_GRACE);
    p.detachTimer.unref();
    roster(r);
  };
  ws.on("close", detach);
  ws.on("error", detach);
  ws.heartbeat = () => {
    if (p.ws !== ws) return;
    if (!p.alive) return ws.terminate();
    p.alive = false;
    ws.ping();
  };
  send(p, {
    type: "connected",
    protocol: 1,
    id: p.id,
    resume: 1,
    abilities: 1,
    security: 1,
  });
});
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) ws.heartbeat();
}, 15000);
heartbeat.unref();
// Node truncates fractional intervals. Anchor wakeups to simulation time
// and yield between catch-up batches so input processing is never starved.
let loop = null,
  closed = false;
function schedule(deadline) {
  if (closed || !Number.isFinite(deadline)) return;
  loop = setTimeout(run, Math.max(1, Math.ceil(deadline - performance.now())));
  loop.unref();
}
function run() {
  loop = null;
  let deadline = Infinity;
  const now = performance.now();
  for (const r of rooms.values())
    if (r.phase === "playing" && r.sim) {
      try {
        const gap = Math.max(0, now - r.last),
          dt = gap / 1000;
        if (r.debt + dt + 1e-8 < STEP) {
          deadline = Math.min(deadline, r.last + (STEP - r.debt) * 1000);
          continue;
        }
        r.last = now;
        metrics.discarded += Math.max(0, r.debt + dt - 0.25);
        r.debt = Math.min(0.25, r.debt + dt);
        metrics.frames++;
        metrics.roomSeconds += dt;
        if (gap > 35) metrics.late++;
        metrics.maxDelay = Math.max(metrics.maxDelay, gap);
        r.gap = Math.max(gap, r.gap);
        let steps = 0;
        while (r.debt + 1e-8 >= STEP && steps < 3 && r.sim.active) {
          const start = performance.now();
          r.sim.update(STEP);
          metrics.simMax = Math.max(metrics.simMax, performance.now() - start);
          r.debt -= STEP;
          steps++;
          // Yield after an expensive tick when catching up, without changing
          // fixed-step physics or discarding accumulated debt.
          metrics.steps++;
          r.tickCount++;
          if (r.debt >= STEP && performance.now() - now >= 5) break;
        }
        metrics.maxBatch = Math.max(metrics.maxBatch, steps);
        r.snapDebt += steps;
        // Do not send stale intermediate catch-up states, or two world frames
        // back to back after a missed deadline. Always deliver final scores.
        if (
          !r.sim.active ||
          (r.debt + 1e-8 < STEP && r.snapDebt >= 3 && now - r.snapshotAt >= 32)
        ) {
          r.snapDebt = 0;
          const start = performance.now();
          r.snapshotAt = start;
          r.sim.broadcastState(0.05);
          r.gap = 0; // Reset only after publishing the true peak, including catch-up.
          metrics.sendMax = Math.max(
            metrics.sendMax,
            performance.now() - start,
          );
        }
        if (r.sim.active)
          deadline = Math.min(deadline, r.last + (STEP - r.debt) * 1000);
        if (now - r.tickStamp >= 1000) {
          r.hz = Math.round((r.tickCount * 1000) / (now - r.tickStamp));
          r.tickCount = 0;
          r.tickStamp = now;
        }
        if (!r.sim.active) {
          r.phase = "ended";
          if (!r.rewarded) {
            r.rewarded=true;
            const match=r.matchId;
            for (const p of r.players.values()) {
              if (!p.account || p.spectator) continue;
              const account=p.account, result=rewardFor(r.sim,r.sim.cars[p.slot]);
              if(!result) {send(p,{type:"reward",match,eligible:false});continue;}
              economy.award(account,match,result).then(profile=>{
                if(p.account!==account) return;
                p.wallet=profile; send(p,{type:"reward",match,eligible:true,coins:result.coins,xp:result.xp,profile});
              }).catch(()=>send(p,{type:"reward",match,eligible:false,unavailable:true}));
            }
          }
          for (const v of r.players.values()) v.ready = v.id === r.owner;
          r.debt = 0;
          roster(r);
        }
      } catch (e) {
        console.error("match tick failed", e);
        r.phase = "lobby";
        disposeRoomSimulation(r);
        for (const p of r.players.values()) p.ready = p.id === r.owner;
        broadcast(r, { type: "roomLobby", reason: "Server error" });
        roster(r);
      }
    }
  schedule(deadline);
}
const reporting = setInterval(report, 10000);
reporting.unref();
server.listen(Number(process.env.PORT || 10000), "0.0.0.0", () =>
  console.log(
    "Chaos Circuit authoritative server listening on " + server.address().port,
  ),
);
function shutdown() {
  if (closed) return;
  closed = true;
  for (const r of rooms.values()) {
    for (const p of r.players.values()) {
      clearTimeout(p.detachTimer);
      p.detachTimer = null;
      p.room = null;
    }
    disposeRoomSimulation(r);
  }
  rooms.clear();
  accounts.clear();
  clearTimeout(loop);
  clearInterval(heartbeat);
  clearInterval(reporting);
  for (const ws of wss.clients) ws.terminate();
  wss.close();
  server.close();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
module.exports = { server, wss, rooms, shutdown };

