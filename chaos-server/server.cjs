"use strict";
const http = require("node:http");
const { randomBytes, randomUUID } = require("node:crypto");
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
const nickname = (x) =>
  String(x || "Driver")
    .trim()
    .slice(0, 16) || "Driver";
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
      : pick(Number(x.duration), [120, 180, 300], 180),
    objective:
      mode === "ffa" ? "dm" : pick(x.objective, ["dm", "ctf", "dom"], "dm"),
    maxHealth: competitive
      ? 100
      : pick(Number(x.maxHealth), [60, 100, 150], 100),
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
    out[key] = m[key].map((o) =>
      keys.map((k) => {
        const v = o[k];
        return (key !== "cars" || k === "holdTime") &&
          key !== "shots" &&
          typeof v === "number"
          ? Math.round(v * 1000) / 1000
          : (v ?? null);
      }),
    );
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
function compactState(payload, binary) {
  const { prediction, medals, streak, human } = payload;
  let frame = packedFrames.get(payload.cars);
  if (!frame) {
    const common = pack(payload);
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
const metrics = {
  steps: 0,
  snapshots: 0,
  bytes: 0,
  drops: 0,
  maxDelay: 0,
  frames: 0,
  roomSeconds: 0,
  stamp: performance.now(),
  hz: 60,
};
function report() {
  const now = performance.now(),
    secs = (now - metrics.stamp) / 1000,
    active = [...rooms.values()].filter((r) => r.phase === "playing");
  if (metrics.frames || active.length)
    console.log(
      "NET5 " +
        JSON.stringify({
          activeRooms: active.length,
          physicsSteps: metrics.steps,
          averageRoomTickHz: Math.round(
            metrics.steps / Math.max(0.001, metrics.roomSeconds),
          ),
          schedulerMaxGapMs: Math.round(metrics.maxDelay),
          snapshots: metrics.snapshots,
          outKiB: Math.round(metrics.bytes / 1024),
          bufferDrops: metrics.drops,
          periodSec: Math.round(secs),
        }),
    );
  Object.assign(metrics, {
    steps: 0,
    snapshots: 0,
    bytes: 0,
    drops: 0,
    maxDelay: 0,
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
    if (ws.bufferedAmount > 24576) {
      p.dropped++;
      metrics.drops++;
      p.slowUntil = now + 1000;
      return false;
    }
    if (p.resumeEnabled && ws.bufferedAmount > 8192) p.slowUntil = now + 1000;
    if (
      p.resumeEnabled &&
      now < (p.slowUntil || 0) &&
      now - (p.lastStateAt || 0) < 95
    ) {
      p.dropped++;
      metrics.drops++;
      return false;
    }
  }
  if (ws.bufferedAmount > 262144) {
    ws.close(1013, "Slow connection");
    return false;
  }
  try {
    let payload = m;
    if (m.type === "state") {
      const r = p.room;
      payload = {
        ...m,
        serverHz: r?.hz ?? 60,
        serverGap: r?.gap ?? 0,
        ...(p.resumeEnabled && !p.spectator && r?.sim
          ? { streak: r.sim.cars[p.slot]?.streak ?? 0 }
          : {}),
      };
    }
    const data =
      m.type === "state" && p.wire === 3
        ? compactState(payload, p.binary && !m.ended)
        : JSON.stringify(payload);
    ws.send(data);
    if (m.type === "state") {
      p.lastStateAt = performance.now();
      metrics.snapshots++;
      metrics.bytes += Buffer.byteLength(data);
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
function remove(p) {
  clearTimeout(p.detachTimer);
  p.detachTimer = null;
  const r = p.room;
  if (!r) return;
  p.room = null;
  r.players.delete(p.id);
  if (r.sim) {
    r.sim.peers.delete(p.id);
    if (!p.spectator) {
      r.sim.remoteInputs.delete(p.slot);
      r.sim.humanMatch = false;
    }
  }
  if (!r.players.size) {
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
      for (const v of r.players.values()) v.room = null;
      rooms.delete(r.code);
      return;
    }
  }
  roster(r);
}
function enter(p, m, create) {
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
    const c = String(m.room || "")
      .trim()
      .toUpperCase();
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
  p.binary = m.binary === 1;
  p.special = m.special === 1;
  p.classSupport = m.classes === 1;
  p.wire = m.wire === 3 ? 3 : 0;
  p.resumeEnabled = m.resume === 1;
  p.abilities = m.abilities === 1;
  p.token = p.resumeEnabled ? randomUUID() : null;
  p.name = nickname(m.name);
  p.pref = pref(m.pref);
  p.style = Math.floor(clamp(Number(m.style), 0, 3));
  p.ready = create;
  p.slot = -1;
  p.room = r;
  r.players.set(p.id, p);
  send(p, {
    type: "welcome",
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
    v.lastInput = 0;
    v.lastAbilitySeq = 0;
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
    r.sim = createSimulation(
      {
        ...r.config,
        classes: r.classes,
        special: r.special,
        abilities: r.abilities,
      },
      members,
    );
    r.phase = "playing";
    r.debt = 0;
    r.last = performance.now();
    r.snapDebt = 0;
    r.hz = 60;
    r.gap = 0;
    r.tickCount = 0;
    r.tickStamp = r.last;
    for (const v of r.players.values())
      send(v, {
        type: "start",
        ...r.config,
        classes: r.classes,
        special: r.special,
        abilities: r.abilities,
        slot: v.spectator ? 0 : v.slot,
        spectator: v.spectator,
        hostTeam: 0,
        admin: v.id === r.owner,
      });
    r.sim.broadcastState(0.1);
  } catch (e) {
    console.error("simulation start failed", e);
    r.sim = null;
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
  if (m.type === "ping") {
    if (Number.isFinite(m.stamp)) send(p, { type: "pong", stamp: m.stamp });
    return;
  }
  if (m.type === "create" || m.type === "join")
    return enter(p, m, m.type === "create");
  if (m.type === "leave") return remove(p);
  const r = p.room;
  if (!r) return;
  if (m.type !== "input" && m.type !== "ability") {
    const now = performance.now();
    if (!p.controlAt || now - p.controlAt > 1000) {
      p.controlAt = now;
      p.controls = 0;
    }
    if (++p.controls > 18) return;
  }
  const admin = p.id === r.owner;
  switch (m.type) {
    case "hello":
      if (r.phase === "lobby") {
        if (
          p.name === nickname(m.name) &&
          p.style === Math.floor(clamp(Number(m.style), 0, 3)) &&
          p.pref === pref(m.pref)
        )
          return;
        p.name = nickname(m.name);
        p.style = Math.floor(clamp(Number(m.style), 0, 3));
        p.pref = pref(m.pref);
        roster(r);
      }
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
        r.sim = null;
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
        !Number.isSafeInteger(m.seq) ||
        m.seq <= p.lastAbilitySeq ||
        m.seq < 1 ||
        !(
          ["dash", "pulse", "clock"].includes(m.action) ||
          (r.special === 1 && p.special && m.action === "special")
        )
      )
        return;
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
        !Number.isSafeInteger(m.seq) ||
        m.seq < 1 ||
        m.seq <= p.lastInput
      )
        return;
      p.lastInput = m.seq;
      const prior = r.sim.remoteInputs.get(p.slot);
      // Preserve a tap that starts and ends between two physics ticks.
      const pending =
        prior &&
        prior.seq > 0 &&
        prior.seq !== r.sim.cars[p.slot].inputAck &&
        performance.now() - prior.at < 100;
      r.sim.remoteInputs.set(p.slot, {
        t: clamp(m.t, -1, 1),
        s: clamp(m.s, -1, 1),
        b: m.b === true,
        f: m.f === true,
        tapFire: !!(pending && (prior.f || prior.tapFire)),
        d: m.d === true,
        trap: m.trap === true,
        tapTrap: !!(pending && (prior.trap || prior.tapTrap)),
        assist: !r.config.competitive && m.assist === true,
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
      const room = rooms.get(
        String(m.room || "")
          .trim()
          .toUpperCase(),
      );
      const old =
        room &&
        [...room.players.values()].find(
          (v) =>
            v.resumeEnabled &&
            typeof m.token === "string" &&
            m.token === v.token &&
            m.id === v.id,
        );
      if (!old) return reject(p, "Session expired. Rejoin the room.");
      const previous = old.ws;
      clearTimeout(old.detachTimer);
      old.detachTimer = null;
      old.binary = m.binary === 1;
      old.ws = ws;
      old.alive = true;
      old.window = performance.now();
      old.count = 0;
      old.slowUntil = 0;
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
        lastInput: p.lastInput || 0,
        lastAbilitySeq: p.lastAbilitySeq || 0,
        config: {
          ...room.config,
          classes: room.classes,
          special: room.special,
          abilities: !!room.abilities,
        },
      });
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
    if (!p.room) return;
    if (!p.resumeEnabled) {
      remove(p);
      return;
    }
    const r = p.room;
    if (r.sim && p.slot >= 0 && r.sim.cars[p.slot])
      r.sim.cars[p.slot].pendingAbility = "";
    if (r.sim && p.slot >= 0)
      r.sim.remoteInputs.set(p.slot, {
        t: 0,
        s: 0,
        b: false,
        f: false,
        d: false,
        trap: false,
        assist: false,
        at: performance.now(),
        seq: p.lastInput || 0,
      });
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
  });
});
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) ws.heartbeat();
}, 15000);
heartbeat.unref();
const loop = setInterval(() => {
  const now = performance.now();
  for (const r of rooms.values())
    if (r.phase === "playing" && r.sim) {
      try {
        const gap = now - r.last,
          dt = Math.min(0.25, Math.max(0, gap / 1000));
        r.last = now;
        r.debt = Math.min(0.25, r.debt + dt);
        let steps = 0;
        metrics.frames++;
        metrics.roomSeconds += gap / 1000;
        metrics.maxDelay = Math.max(metrics.maxDelay, gap);
        r.gap = Math.max(gap, (r.gap || 0) * 0.96);
        while (r.debt + 1e-8 >= STEP && steps < 10 && r.sim.active) {
          r.sim.update(STEP);
          r.debt -= STEP;
          steps++;
          metrics.steps++;
          r.tickCount++;
        }
        r.snapDebt += steps;
        if (r.snapDebt >= 3 || !r.sim.active) {
          r.snapDebt %= 3;
          r.sim.broadcastState(0.05);
        }
        if (now - r.tickStamp >= 1000) {
          r.hz = Math.round((r.tickCount * 1000) / (now - r.tickStamp));
          r.tickCount = 0;
          r.tickStamp = now;
        }
        if (!r.sim.active) {
          r.phase = "ended";
          for (const v of r.players.values()) v.ready = v.id === r.owner;
          r.debt = 0;
          roster(r);
        }
      } catch (e) {
        console.error("match tick failed", e);
        r.phase = "lobby";
        r.sim = null;
        for (const p of r.players.values()) p.ready = p.id === r.owner;
        broadcast(r, { type: "roomLobby", reason: "Server error" });
        roster(r);
      }
    }
}, 1000 / 60);
loop.unref();
const reporting = setInterval(report, 10000);
reporting.unref();
server.listen(Number(process.env.PORT || 10000), "0.0.0.0", () =>
  console.log(
    "Chaos Circuit authoritative server listening on " + server.address().port,
  ),
);
function shutdown() {
  for (const r of rooms.values())
    for (const p of r.players.values()) clearTimeout(p.detachTimer);
  clearInterval(loop);
  clearInterval(heartbeat);
  clearInterval(reporting);
  for (const ws of wss.clients) ws.terminate();
  wss.close();
  server.close();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
module.exports = { server, wss, rooms, shutdown };
