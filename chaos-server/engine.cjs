"use strict";
const handling = require("./handling.cjs");
// Only presentation hooks and room lifecycle are replaced by headless adapters.
const document = { hidden: false };
const noop = () => {};
var W = [
    ["First blood", "Score the first elimination of a match.", "I"],
    ["Double kill", "Get two kills within five seconds.", "2"],
    [
      "Triple kill",
      "Chain three kills with up to five seconds between each.",
      "3",
    ],
    ["Quad kill", "Reach four kills in a rapid chain.", "4"],
    ["Chain reaction", "Reach five or more kills in a rapid chain.", "5+"],
    ["On fire", "Get three kills in one life.", "III"],
    ["Unstoppable", "Get five kills in one life.", "V"],
    ["Perfect ten", "Get ten kills in one life.", "X"],
    ["Payback", "Eliminate the driver who last wrecked you.", "\u21B6"],
    ["Shutdown", "End an opponent\u2019s streak of at least three.", "\xD7"],
    ["Last spark", "Score a kill with 10 HP or less while alive.", "!"],
    ["Wingman", "Earn three assists in one match.", "A"],
    ["Flag runner", "Bring an enemy flag home.", "F"],
    ["Anchor", "Spend 30 seconds on friendly zones in one match.", "D"],
    ["Photo finish", "Score in the final five seconds.", "5s"],
    ["Air strike", "Get an elimination while airborne.", "\u2191"],
    ["Guardian", "Defeat an opponent near a held zone or home flag.", "G"],
  ],
  xt = () => ({
    counts: [],
    peak: 0,
    fast: 0,
    chain: 0,
    latest: [],
    serial: 0,
  });
function Z(t, o) {
  if (o.length) {
    for (let n of o) t.counts[n] = (t.counts[n] || 0) + 1;
    ((t.latest = o), t.serial++);
  }
}
function bt(t, o, n) {
  let h = o.run,
    p = n.run,
    c = [];
  (t.firstWreck || (c.push(0), (t.firstWreck = !0)),
    o.dead <= 0 &&
      o.hp > 0 &&
      ((h.chain =
        h.last !== void 0 && t.elapsed - h.last <= 5.000001 ? h.chain + 1 : 1),
      (h.last = t.elapsed),
      (h.fast = Math.max(h.fast, h.chain)),
      o.streak++,
      (h.peak = Math.max(h.peak, o.streak)),
      o.streak === 3 && c.push(5),
      o.streak === 5 && c.push(6),
      o.streak === 10 && c.push(7),
      o.hp <= 10 && c.push(10),
      o.airborne && c.push(15),
      h.chain >= 2 && c.unshift(Math.min(4, h.chain - 1))),
    h.rival === n.i && (c.push(8), delete h.rival),
    (t.zones?.some((i) => i.owner === o.team && t.dist(i, n) <= 6) ||
      t.flags?.some(
        (i) => i.team === o.team && Math.hypot(i.bx - n.x, i.bz - n.z) <= 6,
      )) &&
      c.push(16),
    n.streak >= 3 && c.push(9),
    t.time <= 5 && c.push(14),
    (p.rival = o.i),
    (p.chain = 0),
    delete p.last,
    (n.streak = 0),
    Z(h, c));
}
function vt(t) {
  for (let o of t.cars) {
    let n = o.run;
    (o.assists >= 3 && !n.counts[11] && Z(n, [11]),
      t.objective === "ctf" && o.captures > (n.counts[12] || 0) && Z(n, [12]),
      o.holdTime >= 30 && !n.counts[13] && Z(n, [13]));
  }
}
function Mt(t) {
  return [t.serial, t.peak, t.fast, t.chain, t.latest, t.counts];
}
var ft = (t) => Number.isInteger(t) && t >= 0 && t <= 1e4;
function kt(t, o) {
  if (!t || !Array.isArray(o)) return;
  let [n, h, p, c, i, r] = o;
  ![n, h, p, c].every(ft) ||
    n < t.serial ||
    !Array.isArray(i) ||
    i.length > W.length ||
    !i.every((a) => ft(a) && a < W.length) ||
    !Array.isArray(r) ||
    r.length > W.length ||
    !r.every((a) => a === null || ft(a)) ||
    Object.assign(t, {
      serial: n,
      peak: h,
      fast: p,
      chain: c,
      latest: i,
      counts: r,
    });
}
function Q(t, o = !1) {
  let n = o ? t.humanMedalsV1 : t.medalsV1,
    h = (p) => (Number.isSafeInteger(p) && p >= 0 ? p : 0);
  return {
    peak: h(n?.peak),
    fast: h(n?.fast),
    counts: W.map((p, c) => h(n?.counts?.[c])),
  };
}
function wt(t, o, n = !1) {
  let h = Q(t, n);
  ((h.peak = Math.max(h.peak, o.peak)),
    (h.fast = Math.max(h.fast, o.fast)),
    h.counts.forEach((p, c) => (h.counts[c] = p + (o.counts[c] || 0))),
    (t[n ? "humanMedalsV1" : "medalsV1"] = h));
}
function Pt(t) {
  let o = ([f, u, ...y]) => [-f, -u, ...y],
    n = (f) => f.flatMap((u) => [u, o(u)]),
    h = (f, u, y, b, m, w) => ({
      x: f,
      z: u,
      a: y,
      w: b,
      flat: m,
      run: w,
      h: 3.8,
    }),
    p = (f, u, y) =>
      [
        { x: f, z: u, a: y },
        { x: -f, z: -u, a: y + Math.PI },
      ].map((b) => ({ ...b, w: 6.4, l: 4, h: 2.2 })),
    c = Math.PI / 2;
  t.tracks = {
    neon: {
      name: "Neon District",
      route: "Midnight Loop",
      tip: "Take the outer jumps or cut beneath the east\u2013west flyover.",
      accent: "#44efff",
      asphalt: "#142039",
      edge: "#36badd",
      base: "#242949",
      roads: [
        [
          [-20, -35],
          [20, -35],
          [35, -20],
          [35, 20],
          [20, 35],
          [-20, 35],
          [-35, 20],
          [-35, -20],
          [-20, -35],
        ],
        [
          [0, -44],
          [0, 44],
        ],
        [
          [-44, 0],
          [44, 0],
        ],
        [
          [-35, -21],
          [35, -21],
        ],
        [
          [-35, 21],
          [35, 21],
        ],
      ],
      blocks: n([
        [14, 11, 12, 8, 5.8],
        [-16, 11, 7, 9, 4.4],
        [20, 28, 12, 4, 3.1],
        [-10, 29, 5, 5, 3.6],
        [27, 8, 4, 7, 2.6],
      ]),
      decks: [h(0, 0, c, 7.8, 8, 12)],
      jumps: p(-35, -10, 0),
      pads: n([
        [-35, -19],
        [0, 27],
      ]),
      control: [-26, 0],
      spawn: n([
        [-35, -25],
        [35, -25],
        [-39, 3],
        [0, -37],
      ]),
      drops: n([
        [12, 21],
        [27, 21],
        [0, 12],
        [24, 0],
        [35, -8],
        [11, 35],
        [5, 17],
      ]),
    },
    desert: {
      name: "Dust Valley",
      route: "Split Canyon",
      tip: "Cross the twin viaducts or launch from the canyon rim into the central basin.",
      accent: "#ffd182",
      asphalt: "#aa6442",
      edge: "#efb96c",
      base: "#d99d62",
      roads: [
        [
          [-34, -38],
          [-34, -18],
          [-40, 0],
          [-34, 18],
          [-34, 38],
        ],
        [
          [34, -38],
          [34, -18],
          [40, 0],
          [34, 18],
          [34, 38],
        ],
        [
          [-36, -18],
          [36, -18],
        ],
        [
          [-36, 18],
          [36, 18],
        ],
        [
          [-42, 0],
          [42, 0],
        ],
        [
          [0, -43],
          [0, 43],
        ],
        [
          [-34, -36],
          [34, -36],
        ],
        [
          [-34, 36],
          [34, 36],
        ],
      ],
      blocks: n([
        [15, 29, 15, 6, 5.4],
        [-24, 28, 8, 7, 3.9],
        [14, 9, 9, 6, 4.7],
        [-25, 10, 6, 5, 3.8],
        [38, 27, 3, 7, 2.6],
      ]),
      decks: [h(0, -18, c, 7, 6, 11), h(0, 18, c, 7, 6, 11)],
      jumps: p(-26, 0, c),
      pads: n([
        [-36, 0],
        [21, 18],
      ]),
      control: [-26, -18],
      spawn: n([
        [-32, -35],
        [27, -36],
        [-36, 12],
        [0, -36],
      ]),
      drops: n([
        [8, 0],
        [30, 18],
        [0, 26],
        [17, 18],
        [32, 7],
        [12, 36],
        [0, 8],
      ]),
    },
    ice: {
      name: "Frozen Frontier",
      route: "Aurora Crossing",
      tip: "Ride the diagonal span for grip. The opposite diagonal crosses open ice.",
      accent: "#85ffdd",
      asphalt: "#b1d5e6",
      edge: "#4485a6",
      base: "#dce9f3",
      roads: [
        [
          [-32, -32],
          [32, 32],
        ],
        [
          [-32, 32],
          [32, -32],
        ],
        [
          [0, -39],
          [30, -30],
          [39, 0],
          [30, 30],
          [0, 39],
          [-30, 30],
          [-39, 0],
          [-30, -30],
          [0, -39],
        ],
        [
          [-30, -30],
          [-30, 30],
        ],
        [
          [30, -30],
          [30, 30],
        ],
      ],
      blocks: n([
        [0, 21, 10, 7, 4.4],
        [20, 0, 7, 12, 3.6],
        [11, 28, 5, 4, 2.8],
        [24, -10, 4, 6, 3.7],
        [-7, 12, 4, 4, 2.7],
      ]),
      decks: [h(0, 0, Math.PI / 4, 8, 8, 12)],
      jumps: p(-30, 7, 0),
      ice: [
        [-18, 18, 13, 10],
        [18, -18, 13, 10],
        [0, 29, 12, 6],
        [0, -29, 12, 6],
      ],
      pads: n([
        [-30, -3],
        [17, 17],
      ]),
      control: [-19, 19],
      spawn: n([
        [-29, -29],
        [31, -29],
        [-38, 0],
        [0, -36],
      ]),
      drops: n([
        [7, 15],
        [11, -11],
        [30, 20],
        [38, 10],
        [22, 32],
        [0, 30],
        [31, 13],
      ]),
    },
    factory: {
      name: "Ironworks",
      route: "Foundry Run",
      tip: "Use the parallel freight bridges. Amber grates warn of incoming steam.",
      accent: "#ffb347",
      asphalt: "#323c48",
      edge: "#d89439",
      base: "#52545a",
      roads: [
        [
          [-37, -32],
          [37, -32],
          [37, 32],
          [-37, 32],
          [-37, -32],
        ],
        [
          [-16, -33],
          [-16, 33],
        ],
        [
          [16, -33],
          [16, 33],
        ],
        [
          [0, -41],
          [0, 41],
        ],
        [
          [-40, 0],
          [40, 0],
        ],
        [
          [-37, 21],
          [37, 21],
        ],
        [
          [-37, -21],
          [37, -21],
        ],
      ],
      blocks: n([
        [8, 11, 5, 10, 4.4],
        [26, -12, 8, 9, 5.7],
        [28, 10, 7, 8, 3.2],
        [-8, 27, 7, 4, 3],
        [24, 26, 8, 3, 2.4],
      ]),
      decks: [h(-16, 0, 0, 7, 6, 10), h(16, 0, 0, 7, 6, 10)],
      jumps: p(-18, -21, c),
      pads: n([
        [-29, -21],
        [16, -24],
      ]),
      vents: [
        [-26, 0, 0],
        [26, 0, 0],
        [0, -13, 3],
        [0, 13, 3],
      ],
      control: [-31, 0],
      spawn: n([
        [-32, -32],
        [31, -32],
        [-38, 0],
        [0, -35],
      ]),
      drops: n([
        [7, 0],
        [37, 15],
        [16, 27],
        [0, 24],
        [11, 32],
        [31, 0],
        [23, -21],
      ]),
    },
  };
  for (let f of Object.values(t.tracks))
    ((f.zones = [f.control, [0, 0], o(f.control)]),
      (f.flags = [
        [0, -39],
        [0, 39],
      ]));
  function i() {
    let f = t.course;
    ((t.obstacles = f.blocks),
      (t.bridges = f.decks),
      (t.ramps = f.jumps),
      (t.icePatches = (f.ice || []).map(([y, b, m, w]) => ({
        x: y,
        z: b,
        w: m,
        d: w,
      }))),
      (t.vents = (f.vents || []).map(([y, b, m]) => ({
        x: y,
        z: b,
        phase: m,
      }))),
      (t.boostPads = f.pads.map(([y, b]) => ({ x: y, z: b }))));
    let u = ["Mine", "Oil", "EMP", "Rocket", "Shield", "Scatter", "Rapid"];
    t.crates = f.drops.map(([y, b], m) => ({
      x: y,
      z: b,
      y: 0,
      t: 0,
      kind: u[(m >> 1) % u.length],
    }));
    for (let y of t.bridges)
      t.crates.push({ x: y.x, z: y.z, y: y.h, t: 0, kind: "Rapid" });
    (t.crates.push({ x: 0, z: 0, y: 0, t: 0, kind: "Repair" }),
      (t.crates = t.crates.filter(
        (y) =>
          t.weaponRules === "all" ||
          (t.weaponRules === "noTraps" &&
            !["Mine", "Oil", "EMP"].includes(y.kind)),
      )),
      t.makeGrid(),
      t.drawPlan(t.radar, t.tracks[t.map], !1));
  }
  function r(f) {
    return (
      f.y - t.groundAt(f.x, f.z) < 0.9 &&
      t.icePatches.some(
        (u) => Math.abs(f.x - u.x) < u.w / 2 && Math.abs(f.z - u.z) < u.d / 2,
      )
    );
  }
  function a(f) {
    return (t.elapsed + f.phase) % 6;
  }
  function l(f) {
    return f.y < 1.3 && t.vents.some((u) => a(u) >= 4.5 && t.dist(f, u) < 3.1);
  }
  function e(f) {
    return (
      {
        neon: "Neon District",
        desert: "Dust Valley",
        ice: "Frozen Frontier",
        factory: "Ironworks",
      }[f] || "Neon District"
    );
  }
  Object.assign(t, {
    EW: c,
    buildArena: i,
    onIce: r,
    ventPhase: a,
    onSteam: l,
    mapName: e,
  });
}
var K = Object.freeze({
  duel: [2, 1, "1v1"],
  duo: [4, 1, "2v2"],
  squad: [8, 1.25, "4v4"],
  legion: [12, 1.5, "6v6"],
  ffa: [8, 1.25, "FFA"],
});
function et(t, o) {
  let n = K[o][1];
  if (n === 1) return t;
  let h = ([r, a, ...l]) => [r * n, a * n, ...l],
    p = ([r, a, l, e, ...f]) => [r * n, a * n, l * n, e * n, ...f],
    c = {
      ...t,
      scale: n,
      blocks: t.blocks.map(p),
      ice: t.ice?.map(p),
      roads: t.roads.map((r) => r.map(h)),
      zones: t.zones.map(h),
      flags: t.flags.map(h),
      decks: t.decks.map((r) => ({
        ...r,
        x: r.x * n,
        z: r.z * n,
        w: r.w * 1.12,
        flat: r.flat * n,
        run: r.run * n,
      })),
      jumps: t.jumps.map((r) => ({
        ...r,
        x: r.x * n,
        z: r.z * n,
        w: r.w * 1.12,
      })),
      vents: t.vents?.map(h),
      spawn: t.spawn.map(h),
      pads: t.pads.map(h),
      drops: t.drops.map(h),
    },
    i = [
      [-34, -42],
      [34, -42],
      [42, -34],
      [42, 34],
      [34, 42],
      [-34, 42],
      [-42, 34],
      [-42, -34],
      [-34, -42],
    ];
  c.roads.push(i.map(h));
  for (let r of [1, -1])
    (c.pads.push(h([42 * r, -17 * r]), h([17 * r, 42 * r])),
      c.drops.push(h([42 * r, 14 * r])));
  if (o === "legion")
    for (let r of [-1, 1])
      (c.spawn.push(h([r * 42, -21]), h([-r * 42, 21])),
        c.drops.push(h([27 * r, -42 * r])));
  return c;
}
function Te(t, o) {
  let n = (t ** 6 + o ** 6) ** 0.16666666666666666,
    h = Math.min(1, Math.max(0, (n - 29) / 15));
  return (
    0.32 * Math.exp(-(((Math.abs(t) - 35) / 5) ** 2)) * Math.sin(o * 0.41) +
    h *
      h *
      (3 - 2 * h) *
      (1.65 + 0.62 * Math.cos((t - o) * 0.21) + 0.38 * Math.sin(0.28 * (o + t)))
  );
}
function It(t, o) {
  if (t.dead <= 0 && !t.clock && !t.pulse)
    t.energy = Math.min(100, (t.energy || 0) + Math.max(0, o));
}
function $t(t, o, n, h = "") {
  if (handling.step(t, o, n, h)) return true;
  if (o.specialTime > 0) h = "";
  if (o.dead > 0) {
    o.energy = o.clock = o.dash = o.pulse = o.flight = 0;
    o.marker = null;
    o.pendingAbility = "";
    return false;
  }
  o.clock = Math.max(0, (o.clock || 0) - n);
  o.dash = Math.max(0, (o.dash || 0) - n);
  o.pulse = Math.max(0, (o.pulse || 0) - n);
  if (o.airborne) o.flight = (o.flight || 0) + n;
  else {
    if (o.flight > 0.29 && Math.abs(o.speed) > 7)
      It(o, Math.min(22, o.flight * 24));
    o.flight = 0;
    if (
      o.handbrake &&
      Math.abs(o.slip) > 2 &&
      o.speed > 6 &&
      (!o.marker || Math.hypot(o.marker.x - o.x, o.marker.z - o.z) > 8)
    ) {
      It(o, 12);
      o.marker = { x: o.x, z: o.z };
    }
  }
  if (o.clock) o.cd = Math.max(0, o.cd - n * 0.25);
  if (o.pulse) o.cd = Math.max(0, o.cd - n * 0.65);
  if (
    !h ||
    !["dash", "pulse", "clock"].includes(h) ||
    o.emp > 0 ||
    o.clock > 0 ||
    o[h] > 0
  )
    return false;
  const cost = { dash: 30, pulse: 45, clock: 100 }[h];
  if ((o.energy || 0) < cost) return false;
  o.energy -= cost;
  o[h] = { dash: 0.23, pulse: 2, clock: 5 }[h];
  o.abilitySerial = (o.abilitySerial || 0) + 1;
  o.lastAbility = h;
  if (o === t.me) {
    t.tone(540, 0.19);
    t.notify(
      { dash: "VECTOR DASH", pulse: "RAPID PULSE", clock: "OVERCLOCK" }[h],
    );
  }
  return true;
}
function Dt(t, o) {
  if (t === "factory") return (h, p) => Te(h / o, p / o);
  let n = (h) => ((h = Math.min(1, Math.max(0, h))), h * h * (3 - 2 * h));
  return (h, p) => {
    let c = h / o,
      i = p / o,
      r = Math.abs(c),
      a = Math.abs(i),
      l = (c ** 6 + i ** 6) ** (1 / 6);
    return t === "neon"
      ? n((l - 29) / 14) *
          (1.12 + 0.39 * Math.sin((c + i) * 0.23)) *
          n((Math.hypot(r - 35, a - 10) - 6) / 6)
      : t === "ice"
        ? n((l - 24) / 18) *
          (1.33 + 0.86 * Math.cos((c - i) * 0.23)) *
          n((Math.hypot(r - 30, a - 7) - 6) / 6)
        : n(Math.max(r - 18, Math.abs(a - 18) - 5) / 6) *
            n((Math.hypot(r - 26, a) - 6) / 6) *
            (0.53 +
              0.28 * Math.cos(c * 0.24 + i * 0.12) +
              0.23 * Math.sin(i * 0.33)) +
          n((l - 32) / 13) * (1.18 + 0.69 * Math.cos((c - i) * 0.25));
  };
}
function Lt(t) {
  function o(a) {
    ((t.message = a), (t.messageTime = 2));
  }
  function n(a, l) {
    if (t.objective !== "ctf") return t.course.spawn[a];
    let e = [
        [-19, -40],
        [19, -40],
        [-41, -33],
        [41, -33],
        [-8, -41],
        [8, -41],
      ][Math.floor(a / 2)],
      f = (l === 0 ? 1 : -1) * t.span;
    return [e[0] * f, e[1] * f];
  }
  function h(a, l) {
    return t.objective === "ctf" && t.map === "desert" && a < 4
      ? Math.atan2(Math.sign(l[0]) * 17, (-l[1] / t.span) * 0.34)
      : t.objective === "ctf"
        ? Math.atan2(-l[0] * 0.35, -l[1])
        : a < 4 && t.map === "neon"
          ? l[1] < 0
            ? 0
            : Math.PI
          : a < 4 && t.map === "factory"
            ? l[0] < 0
              ? t.EW
              : -t.EW
            : a < 4 && t.map === "desert"
              ? Math.atan2(
                  l[0] > 0 ? 34 * t.span - l[0] : -34 * t.span - l[0],
                  -l[1],
                )
              : Math.atan2(-l[0], -l[1]);
  }
  function p(a) {
    let l = t.mode === "ffa" ? a : ((a % 2) + t.hostTeam) % 2,
      e = n(a, l);
    return {
      i: a,
      team: l,
      name:
        a === 0
          ? t.$("nickname").value.trim().slice(0, 16) || "Player"
          : [
              "",
              "Vex",
              "Nova",
              "Bolt",
              "Jinx",
              "Echo",
              "Rift",
              "Drift",
              "Flux",
              "Luna",
              "Hex",
              "Jet",
            ][a],
      x: e[0],
      z: e[1],
      a: h(a, e),
      style: a === 0 ? t.kartChoice : a % 4,
      damageDone: 0,
      shotsFired: 0,
      shotsHit: 0,
      assists: 0,
      captures: 0,
      holdTime: 0,
      streak: 0,
      energy: 0,
      dash: 0,
      pulse: 0,
      clock: 0,
      flight: 0,
      abilitySerial: 0,
      lastAbility: "",
      pendingAbility: "",
      run: xt(),
      attackers: {},
      speed: 0,
      vx: 0,
      vz: 0,
      y: 0,
      vy: 0,
      bridge: -1,
      rampId: -1,
      pitch: 0,
      roll: 0,
      airborne: !1,
      spin: 0,
      steer: 0,
      boosting: !1,
      slip: 0,
      hitSeq: 0,
      damageSeq: 0,
      attackX: 0,
      attackZ: 0,
      defense: "Mine",
      defAmmo: t.weaponRules === "all" ? 1 : 0,
      trapCD: 0,
      oil: 0,
      emp: 0,
      driftCharge: 0,
      driftKick: 0,
      handbrake: !1,
      padCD: 0,
      hp: t.maxHealth,
      k: 0,
      d: 0,
      dead: 0,
      shield: 2,
      nitro: 100,
      weapon: "Blaster",
      ammo: 1 / 0,
      cd: 0,
      think: 0,
      strafe: 0,
      ai: t.rnd(0, t.TAU),
      color: t.mode === "ffa" ? t.colors[a] : t.colors[l],
    };
  }
  function c() {
    ((t.matchCompetitive = !!t.competitive),
      t.clearControls(),
      (t.lastHud = 0),
      (t.rewarded = !1),
      t.resetAwards(),
      (t.firstWreck = !1),
      (t.rewardedMedals = !1),
      (t.participation = 0),
      (t.$("rewardLine").textContent = ""),
      t.role === "offline" && (t.hostTeam = 0),
      t.rematchVotes.clear(),
      (t.$("rematchStatus").textContent = ""),
      (t.traps = []),
      (t.marks = []),
      (t.rearView = !1),
      (t.damageTimer = 0),
      t.setHidden("rearLabel", !0),
      t.setHidden("danger", !0),
      (t.interrupted = !1),
      (t.ping = null),
      (t.pingStamp = 0),
      (t.lastPing = 0),
      t.setHidden("netWarn", !0),
      (t.mode = document.querySelector(".mode.active").dataset.mode),
      (t.objective =
        t.mode === "ffa"
          ? "dm"
          : ["ctf", "dom"].includes(t.$("objective").value)
            ? t.$("objective").value
            : "dm"),
      (t.maxHealth = [60, 100, 150].includes(Number(t.$("maxHealth").value))
        ? Number(t.$("maxHealth").value)
        : 100),
      (t.weaponRules = ["basic", "noTraps"].includes(t.$("weaponRules").value)
        ? t.$("weaponRules").value
        : "all"),
      (t.map = t.$("arena").value),
      t.forge?.hide(),
      (t.works = t.map === "factory"),
      (t.sculpted = !0),
      (t.forgeActive = !!t.forge),
      (t.overdrive = t.abilitiesEnabled === true),
      (t.$("circuit").hidden = !0),
      t.prepareForge(),
      (t.forgeKey = ""),
      (t.course = et(t.tracks[t.map], t.mode)),
      (t.span = t.course.scale || 1),
      (t.LIMIT = 44 * t.span));
    let a = t.span;
    ((t.groundAt = Dt(t.map, a)),
      t.loadSky(t.map),
      (t.difficulty = t.$("difficulty").value),
      (t.time = Number(t.$("duration").value)),
      (t.ramPairs = null),
      (t.elapsed = 0),
      (t.scores = [0, 0]),
      (t.shots = []),
      (t.fx = []),
      (t.feed = []),
      (t.floaters = []),
      (t.hitMarker = 0),
      (t.shake = 0),
      (t.netClock = 0),
      t.resetNetworkPrediction?.(),
      (t.message = t.overdrive
        ? "DRIFT \u2022 JUMP \u2022 HIT TO CHARGE"
        : t.tracks[t.map].route.toUpperCase()),
      (t.messageTime = t.works ? 3 : 1.6),
      (t.hitFlash = 0),
      (t.keys = {}),
      (t.touch = { x: 0, y: 0, fire: !1, boost: !1 }),
      (t.$("knob").style.transform = "none"),
      (t.watchIndex = 0));
    let l = K[t.mode][0];
    if (
      ((t.cars = Array.from({ length: l }, (e, f) => p(f))),
      (t.me =
        t.cars[t.role === "guest" && !t.spectating ? t.clientSlot : 0] ||
        t.cars[0]),
      t.role === "host")
    )
      for (let e of t.peers.values())
        t.cars[e.slot] &&
          ((t.cars[e.slot].name = e.name),
          (t.cars[e.slot].style = e.style || 0));
    if (
      (t.role === "guest" && !t.spectating && (t.me.style = t.kartChoice),
      (t.humanMatch =
        t.role === "host" &&
        t.matchCompetitive &&
        new Set(
          [...t.peers.values()].filter((e) => !e.spectator).map((e) => e.slot),
        ).size ===
          l - 1),
      t.buildArena(),
      t.sculpted)
    )
      for (let e of [...t.cars, ...t.crates])
        e.y = Math.max(e.y || 0, t.groundAt(e.x, e.z));
    (t.initObjectives(),
      (t.cam.x = t.me.x - Math.sin(t.me.a) * 9),
      (t.cam.z = t.me.z - Math.cos(t.me.a) * 9),
      (t.cam.y = 4.63),
      (t.cam.a = t.me.a),
      (t.paused = !1),
      (t.active = !0),
      t.wake(),
      t.setHidden("trap", t.weaponRules !== "all"),
      t.size(),
      (t.$("pauseBtn").textContent = "Pause"));
    for (let e of ["menu", "end", "pause"]) t.setHidden(e, !0);
    for (let e of [
      "hud",
      "bottom",
      "cross",
      "minimap",
      "pauseBtn",
      "soundBtn",
      "touch",
      "feed",
      "fullBtn",
    ])
      t.setHidden(e, !1);
    ((t.last = performance.now()),
      t.setHidden("spectateBar", !t.spectating),
      t.spectating &&
        (t.setHidden("touch", !0),
        t.setHidden("bottom", !0),
        t.setHidden("cross", !0)),
      (t.$("watchName").textContent = "WATCHING " + t.me.name),
      t.setHidden("perf", !t.settings.showPerf),
      t.tone(520, 0.15));
  }
  function i(a) {
    ((a.travel = a.springV = a.loadPitch = 0),
      (a.way = null),
      (a.think = 0),
      (a.stuck = 0),
      (a.escape = 0));
    let l = n(a.i, a.team);
    ((a.x = l[0]),
      (a.z = l[1]),
      (a.a = h(a.i, l)),
      (a.hp = t.maxHealth),
      (a.attackers = {}),
      (a.streak = 0),
      (a.energy = a.dash = a.pulse = a.clock = a.flight = 0),
      (a.marker = null),
      (a.pendingAbility = ""),
      (a.speed = 0),
      (a.vx = 0),
      (a.vz = 0),
      (a.y = t.groundAt(a.x, a.z)),
      (a.vy = 0),
      (a.bridge = -1),
      (a.rampId = -1),
      (a.pitch = 0),
      (a.roll = 0),
      (a.airborne = !1),
      (a.spin = 0),
      (a.steer = 0),
      (a.slip = 0),
      (a.oil = 0),
      (a.emp = 0),
      (a.defense = "Mine"),
      (a.defAmmo = t.weaponRules === "all" ? 1 : 0),
      (a.trapCD = 0),
      (a.driftCharge = 0),
      (a.driftKick = 0),
      (a.handbrake = !1),
      (a.padCD = 0),
      (a.shield = 2.2),
      (a.weapon = "Blaster"),
      (a.ammo = 1 / 0),
      (a.nitro = 100),
      (a.cd = 0.3),
      (a.dead = 0));
  }
  function r(a) {
    if (
      !t.spectating &&
      t.me &&
      t.me.dead <= 0 &&
      !t.interrupted &&
      !document.hidden
    ) {
      let e = t.control();
      (Math.abs(e.t) > 0.1 || Math.abs(e.s) > 0.1 || e.f || e.trap) &&
        (t.participation += a);
    }
    (t.works &&
      t.overdrive &&
      t.elapsed < t.time &&
      t.elapsed + 2 * a >= t.time &&
      o("CIRCUIT SHIFT \u2022 SUPER PADS"),
      (t.elapsed += a),
      (t.time = Math.max(0, t.time - a)),
      (t.messageTime = Math.max(0, t.messageTime - a)),
      (t.hitFlash = Math.max(0, t.hitFlash - a)),
      (t.hitMarker = Math.max(0, t.hitMarker - a)),
      (t.damageTimer = Math.max(0, t.damageTimer - a)),
      (t.shake = Math.max(0, t.shake - a)));
    for (let e of t.feed) e.t -= a;
    t.feed = t.feed.filter((e) => e.t > 0);
    for (let e of t.floaters) ((e.t -= a), (e.y += a * 1.5));
    t.floaters = t.floaters.filter((e) => e.t > 0);
    for (let e of t.cars) {
      if (t.overdrive) {
        $t(t, e, a, e.pendingAbility || "");
        e.pendingAbility = "";
      }
      if (e.dead > 0) {
        ((e.dead -= a), e.dead <= 0 && i(e));
        continue;
      }
      if (
        ((e.cd = Math.max(0, e.cd - a)),
        (e.trapCD = Math.max(0, e.trapCD - a)),
        (e.padCD = Math.max(0, e.padCD - a)),
        (e.oil = Math.max(0, e.oil - a)),
        (e.emp = Math.max(0, e.emp - a)),
        (e.shield = Math.max(0, e.shield - a)),
        e === t.me || (t.role === "host" && t.remoteInputs.has(e.i)))
      ) {
        let f = e === t.me ? t.control() : t.remoteInputs.get(e.i);
        (e !== t.me &&
          performance.now() - f.at > 600 &&
          (f = { t: 0, s: 0, b: !1, f: !1, d: !1 }),
          t.drive(e, f.t, f.s, f.b, a, f.d),
          e !== t.me &&
            Number.isSafeInteger(f.seq) &&
            ((e.heldTicks = e.inputAck === f.seq ? (e.heldTicks || 0) + 1 : 0),
            (e.inputAck = f.seq)),
          f.f && t.fire(e, f.assist === !0),
          f.trap && t.deployTrap(e));
      } else t.bot(e, a);
      for (let f of t.boostPads)
        e.padCD <= 0 &&
          e.y - t.groundAt(e.x, e.z) < 0.8 &&
          t.dist(e, f) < 2.4 &&
          ((e.padCD = 4),
          (e.driftKick = t.works && t.time <= t.elapsed ? 2 : 1.2),
          (e.nitro = Math.min(100, e.nitro + 20)),
          e === t.me && o("BOOST PAD"));
      for (let f of t.crates)
        f.t <= 0 &&
          Math.abs(e.y - (f.y || 0)) < 1.2 &&
          t.dist(e, f) < 2.3 &&
          ((f.t = 8),
          ["Mine", "Oil", "EMP"].includes(f.kind)
            ? ((e.defense = f.kind),
              (e.defAmmo = 2),
              e === t.me && o(f.kind.toUpperCase() + " TRAPS ACQUIRED \xB7 E"))
            : f.kind === "Repair"
              ? ((e.hp = Math.min(t.maxHealth, e.hp + 35)),
                e === t.me && o("REPAIR +35 HP"))
              : f.kind === "Shield"
                ? ((e.shield = 5), e === t.me && o("SHIELD \xB7 5 SECONDS"))
                : ((e.weapon = f.kind),
                  (e.ammo =
                    f.kind === "Rocket" ? 4 : f.kind === "Rapid" ? 24 : 5),
                  e === t.me && o(f.kind.toUpperCase() + " ACQUIRED")),
          e === t.me && t.tone(780, 0.16));
    }
    for (let e = 0; e < t.cars.length; e++)
      for (let f = e + 1; f < t.cars.length; f++) {
        let u = t.cars[e],
          y = t.cars[f];
        if (u.dead > 0 || y.dead > 0 || Math.abs((u.y || 0) - (y.y || 0)) > 1.1)
          continue;
        let b = t.dist(u, y);
        if (b < 2.3 && b > 0.001) {
          let m = (u.x - y.x) / b,
            w = (u.z - y.z) / b,
            g = (2.3 - b) * 0.5;
          handling.collide(t, u, y, m, w);
          if (u.dead > 0 || y.dead > 0) continue;
          for (let [x, d] of [
            [u, handling.impact(t, u, y)],
            [y, -handling.impact(t, y, u)],
          ]) {
            let C = t.clamp(x.x + m * g * d, -t.LIMIT, t.LIMIT),
              z = t.clamp(x.z + w * g * d, -t.LIMIT, t.LIMIT);
            (t.vehicleBarrier(x, C, z) ||
              ((x.x = C), (x.z = z), t.terrainStep(x, 0), t.recoverKart(x)),
              (x.speed *= 0.94));
          }
        }
      }
    for (let e of t.traps)
      if (((e.life -= a), (e.arm -= a), !(e.arm > 0 || e.life <= 0))) {
        for (let f of t.cars)
          if (!(
            !t.enemy(e.owner, f) ||
            f.dead > 0 ||
            Math.abs(f.y - (e.y || 0)) > 1.1 ||
            f.shield > 0 ||
            t.dist(f, e) > 1.8
          )) {
            (e.kind === "Mine"
              ? (t.damage(f, 38, e.owner),
                (f.vx *= 0.65),
                (f.vz *= 0.65),
                t.explode(e.x, e.z, "#ffb75a", 20))
              : e.kind === "Oil"
                ? ((f.oil = 1.7), t.explode(e.x, e.z, "#657583", 8))
                : ((f.emp = 1.8),
                  handling.interrupt(f),
                  t.explode(e.x, e.z, "#c6a0ff", 15)),
              f === t.me &&
                o(
                  e.kind === "Oil"
                    ? "TIRES SLIPPING"
                    : e.kind === "EMP"
                      ? "WEAPONS DISABLED"
                      : "MINE HIT",
                ),
              (e.life = 0));
            break;
          }
      }
    t.traps = t.traps.filter((e) => e.life > 0);
    for (let e of t.crates) e.t = Math.max(0, e.t - a);
    for (let e of t.shots) {
      ((e.life -= a),
        (e.px = e.x),
        (e.pz = e.z),
        (e.x += Math.sin(e.a) * e.v * a),
        (e.z += Math.cos(e.a) * e.v * a));
      let f = e.x - e.px,
        u = e.z - e.pz,
        y = Math.hypot(f, u),
        b = f / (y || 1),
        m = u / (y || 1),
        w = t.rayWall(e.px, e.pz, b, m, e.y || 0.78, y + 1e-5),
        g = null,
        x = w;
      for (let C of t.cars) {
        if (
          !t.enemy(e.owner, C) ||
          C.dead > 0 ||
          Math.abs((C.y || 0) + 0.78 - (e.y || 0.78)) > 1.2
        )
          continue;
        let z = t.rayEnemy(e.px, e.pz, b, m, C);
        z < x && z <= y && ((g = C), (x = z));
      }
      let d = g !== null || w <= y;
      (d &&
        ((e.x = e.px + b * x),
        (e.z = e.pz + m * x),
        g && t.damage(g, e.damage, e.owner, !0)),
        d &&
          ((e.life = 0),
          t.explode(
            e.x,
            e.z,
            e.kind === "Rocket" ? "#ff8d45" : "#f5de92",
            e.kind === "Rocket" ? 17 : 5,
            e.y || 0,
          )));
    }
    t.shots = t.shots.filter((e) => e.life > 0);
    for (let e of t.fx)
      ((e.life -= a),
        (e.x += e.vx * a),
        (e.z += e.vz * a),
        (e.y = Math.max(0.1, e.y + e.vy * a)),
        (e.vy -= 9 * a));
    t.fx = t.fx.filter((e) => e.life > 0);
    let l =
      t.settings.quality === "low"
        ? 100
        : t.settings.quality === "high"
          ? 500
          : 250;
    (t.fx.length > l && (t.fx = t.fx.slice(-l)),
      t.objectiveUpdate(a),
      vt(t),
      t.updateCamera(a),
      t.time <= 0 && t.finish());
  }
  Object.assign(t, {
    notify: o,
    spawnFor: n,
    spawnAngle: h,
    car: p,
    start: c,
    resetCar: i,
    update: r,
  });
}
function Ht(t) {
  function o() {
    ((t.flags =
      t.objective === "ctf"
        ? t.course.flags.map(([i, r], a) => ({
            team: a,
            bx: i,
            bz: r,
            x: i,
            z: r,
            carrier: -1,
            drop: 0,
          }))
        : []),
      (t.zones =
        t.objective === "dom"
          ? t.course.zones.map(([i, r]) => ({
              x: i,
              z: r,
              owner: -1,
              progress: 0,
              claim: -1,
              contested: !1,
            }))
          : []),
      (t.zoneClock = 0));
  }
  function n(i) {
    ((i.x = i.bx), (i.z = i.bz), (i.carrier = -1), (i.drop = 0));
  }
  function h(i) {
    return i.carrier < 0 && i.drop <= 0;
  }
  function p(i) {
    if (t.objective === "ctf") {
      let r = t.flags[i.team],
        a = t.flags[1 - i.team];
      return a.carrier === i.i
        ? { x: r.bx, z: r.bz }
        : r.carrier >= 0
          ? t.cars.find((l) => l.i === r.carrier) || r
          : r.drop > 0
            ? r
            : a.carrier >= 0
              ? { x: r.bx, z: r.bz }
              : a;
    }
    return t.objective === "dom"
      ? [...t.zones].sort(
          (r, a) =>
            (r.owner === i.team ? 35 : 0) +
            t.dist(i, r) -
            (a.owner === i.team ? 35 : 0) -
            t.dist(i, a),
        )[0]
      : null;
  }
  function c(i) {
    if (t.objective === "ctf") {
      for (let r of t.flags)
        if (r.carrier >= 0) {
          let a = t.cars.find((l) => l.i === r.carrier);
          !a || a.dead > 0
            ? ((r.carrier = -1), (r.drop = 12))
            : ((r.x = a.x), (r.z = a.z));
        } else
          r.drop > 0 &&
            ((r.drop = Math.max(0, r.drop - i)), r.drop === 0 && n(r));
      for (let r of t.cars) {
        if (r.dead > 0 || r.y - t.groundAt(r.x, r.z) > 1.2) continue;
        let a = t.flags[r.team],
          l = t.flags[1 - r.team];
        (a.carrier < 0 &&
          a.drop > 0 &&
          t.dist(r, a) < 2.7 &&
          (n(a), r === t.me && t.notify("FLAG RETURNED")),
          l.carrier < 0 &&
            t.dist(r, l) < 2.7 &&
            r.shield <= 0 &&
            ((l.carrier = r.i),
            (l.drop = 0),
            (l.x = r.x),
            (l.z = r.z),
            r === t.me && t.notify("FLAG STOLEN \xB7 RETURN TO BASE")),
          l.carrier === r.i &&
            h(a) &&
            Math.hypot(r.x - a.bx, r.z - a.bz) < 3.3 &&
            (t.scores[r.team]++,
            r.captures++,
            n(l),
            t.feed.unshift({ text: r.name + " captured the flag!", t: 5 }),
            (t.feed = t.feed.slice(0, 4)),
            r === t.me && t.notify("FLAG CAPTURED +1")));
      }
    } else if (t.objective === "dom") {
      for (let r of t.zones) {
        let a = t.cars.filter(
            (e) =>
              e.dead <= 0 &&
              e.y - t.groundAt(e.x, e.z) < 1.2 &&
              t.dist(e, r) < 5,
          ),
          l = [...new Set(a.map((e) => e.team))];
        if (((r.contested = l.length > 1), l.length === 1)) {
          let e = l[0];
          if (r.owner === e) ((r.progress = 0), (r.claim = -1));
          else if (
            (r.claim !== e && ((r.claim = e), (r.progress = 0)),
            (r.progress += i),
            r.progress >= 3)
          ) {
            ((r.owner = e), (r.progress = 0), (r.claim = -1));
            for (let f of a) f.captures++;
            (t.feed.unshift({
              text:
                (e === 0 ? "Blue" : "Red") +
                " captured zone " +
                String.fromCharCode(65 + t.zones.indexOf(r)),
              t: 4,
            }),
              (t.feed = t.feed.slice(0, 4)));
          }
          for (let f of a) r.owner === f.team && (f.holdTime += i);
        } else
          l.length ||
            ((r.progress = Math.max(0, r.progress - i * 0.5)),
            r.progress === 0 && (r.claim = -1));
      }
      if (((t.zoneClock += i), t.zoneClock >= 2)) {
        t.zoneClock -= 2;
        for (let r of t.zones)
          r.owner >= 0 && !r.contested && t.scores[r.owner]++;
      }
    }
  }
  Object.assign(t, {
    initObjectives: o,
    returnFlag: n,
    flagHome: h,
    objectiveGoal: p,
    objectiveUpdate: c,
  });
}
function jt(t) {
  function o(a, l, e) {
    let f = l - a.x,
      u = e - a.z;
    return {
      u: f * Math.cos(a.a) - u * Math.sin(a.a),
      v: f * Math.sin(a.a) + u * Math.cos(a.a),
    };
  }
  function n(a, l) {
    return a.h * t.clamp((a.flat + a.run - Math.abs(l)) / a.run, 0, 1);
  }
  function h(a, l, e, f) {
    return [
      a.x + l * Math.cos(a.a) + f * Math.sin(a.a),
      e,
      a.z - l * Math.sin(a.a) + f * Math.cos(a.a),
    ];
  }
  function p(a, l) {
    return a.h * t.clamp((l + a.l) / (2 * a.l), 0, 1);
  }
  function c(a) {
    for (let l = 0; l < t.bridges.length; l++) {
      let e = t.bridges[l],
        f = o(e, a.x, a.z),
        u = Math.abs(f.u) < e.w / 2 && Math.abs(f.v) < e.flat + e.run;
      if (a.bridge === l && u) return n(e, f.v);
      if (
        u &&
        ((Math.abs(f.v) > e.flat + e.run - 1.5 && a.y < 0.65) ||
          (a.y >= n(e, f.v) - 0.2 && a.vy <= 0))
      )
        return ((a.bridge = l), n(e, f.v));
    }
    return ((a.bridge = -1), t.works || t.sculpted ? t.groundAt(a.x, a.z) : 0);
  }
  function i(a, l) {
    let e = a.rampId,
      f = a.y || 0,
      u = c(a),
      y = 0,
      b = !1;
    if (e >= 0 && t.ramps[e]) {
      let g = t.ramps[e],
        x = o(g, a.x, a.z);
      if (Math.abs(x.u) <= g.w / 2 && x.v >= -g.l && x.v <= g.l)
        ((u = Math.max(u, p(g, x.v))),
          (y = Math.atan2(g.h, 2 * g.l) * Math.cos(a.a - g.a)));
      else {
        a.rampId = -1;
        let d = a.vx * Math.sin(g.a) + a.vz * Math.cos(g.a);
        x.v > g.l &&
          Math.abs(x.u) < g.w / 2 + 0.5 &&
          d > 1 &&
          ((a.y = Math.max(f, g.h)),
          (a.vy = Math.max(1.2, (d * g.h) / (2 * g.l))),
          (b = !0),
          (a.airborne = !0),
          a === t.me && d > 7 && t.notify("AIRBORNE!"));
      }
    }
    if (a.rampId < 0 && !b)
      for (let g = 0; g < t.ramps.length; g++) {
        let x = t.ramps[g],
          d = o(x, a.x, a.z);
        if (Math.abs(d.u) < x.w / 2 && d.v >= -x.l && d.v <= x.l) {
          let C = p(x, d.v);
          if (
            (d.v < -x.l + 0.8 && f < 0.65 && a.vy <= 0) ||
            (f >= C - 0.12 && a.vy <= 0)
          ) {
            ((a.rampId = g),
              (u = Math.max(u, C)),
              (y = Math.atan2(x.h, 2 * x.l) * Math.cos(a.a - x.a)));
            break;
          }
        }
      }
    if (a.bridge >= 0) {
      let g = t.bridges[a.bridge],
        x = o(g, a.x, a.z);
      Math.abs(x.v) > g.flat &&
        (y = Math.atan2(g.h, g.run) * -Math.sign(x.v) * Math.cos(a.a - g.a));
    }
    let m = 0;
    if (
      (t.works || t.sculpted) &&
      a.bridge < 0 &&
      a.rampId < 0 &&
      !b &&
      a.vy <= 0 &&
      !a.airborne
    ) {
      let g = t.groundAt,
        x = (g(a.x + 1, a.z) - g(a.x - 1, a.z)) / 2,
        d = (g(a.x, a.z + 1) - g(a.x, a.z - 1)) / 2;
      ((y = Math.atan(x * Math.sin(a.a) + d * Math.cos(a.a))),
        (m = Math.atan(x * Math.cos(a.a) - d * Math.sin(a.a))),
        Math.abs(f - u) < 0.32 && (a.y = u));
    }
    ((a.bank = m),
      !b && a.rampId >= 0 && a.vy <= 0 && f <= u + 0.6
        ? ((a.y = u), (a.vy = 0))
        : a.y > u + 0.025 || a.vy > 0
          ? ((a.y = Math.max(u, a.y + a.vy * l)),
            (a.vy -= 12 * l),
            a.y <= u
              ? (a.airborne && a === t.me && a.vy < -2 && (t.shake = 0.1),
                (a.vy = 0),
                (a.airborne = !1))
              : ((a.airborne = !0),
                (y = Math.atan2(a.vy, Math.max(5, Math.abs(a.speed))))))
          : ((a.y = u), (a.vy = 0), (a.airborne = !1)),
      (a.rampId >= 0 || (a.bridge >= 0 && Math.abs(a.y - u) < 0.05)) &&
        (a.airborne = !1),
      (a.pitch = (a.pitch || 0) + (y - (a.pitch || 0)) * Math.min(1, l * 15)));
    let w = t.clamp(-(a.steer || 0) * Math.abs(a.speed) * 0.008, -0.18, 0.18);
    a.roll = (a.roll || 0) + (w - (a.roll || 0)) * Math.min(1, l * 10);
  }
  function r(a, l, e = 1.2) {
    return t.obstacles.some(
      (f) =>
        Math.abs(a - f[0]) < f[2] / 2 + e && Math.abs(l - f[1]) < f[3] / 2 + e,
    );
  }
  Object.assign(t, {
    bridgeLocal: o,
    bridgeHeight: n,
    bridgeWorld: h,
    rampHeight: p,
    surface: c,
    terrainStep: i,
    blocked: r,
  });
}
function Ft(t) {
  let o = { depth: 1 / 0, nx: 0, nz: 0 },
    n = new WeakMap();
  function h(f) {
    let u = n.get(f);
    return (
      (!u || f.a !== u.angle) &&
        ((u = { angle: f.a, cos: Math.cos(f.a), sin: Math.sin(f.a) }),
        n.set(f, u)),
      u
    );
  }
  function p(f, u, y) {
    f > 0 && f < o.depth && ((o.depth = f), (o.nx = u), (o.nz = y));
  }
  function c(f, u, y, b, m, w = 1, g = 0) {
    if (Math.abs(f) >= y || u <= b || u >= m) return;
    let x = f > 0 ? 1 : -1;
    (p(y - Math.abs(f), x * w, -x * g), p(u - b, -g, -w), p(m - u, g, w));
  }
  function i(f, u, y, b) {
    o.depth = 1 / 0;
    for (let m of t.obstacles) {
      if (f.y >= m[4] - 0.12) continue;
      let w = m[2] * 0.5 + 1.05,
        g = m[3] * 0.5 + 1.05;
      c(u - m[0], y - m[1], w, -g, g);
    }
    for (let m = 0; m < t.ramps.length; m++) {
      let w = t.ramps[m];
      if (f.rampId === m || f.y >= w.h - 0.04) continue;
      let g = u - w.x,
        x = y - w.z,
        d = w.l + w.w * 0.5 + 1;
      if (Math.abs(g) > d || Math.abs(x) > d) continue;
      let { cos: C, sin: z } = h(w),
        v = g * C - x * z,
        k = g * z + x * C,
        M = (f.x - w.x) * z + (f.z - w.z) * C;
      if (b && M <= 0.7 - w.l && k >= M && Math.abs(v) < w.w * 0.5 - 0.22)
        continue;
      let T = Math.max(0.66, (2 * w.l * (f.y + 0.12)) / w.h) - w.l;
      c(v, k, w.w * 0.5 + 0.72, T, w.l + 0.72, C, z);
    }
    for (let m = 0; m < t.bridges.length; m++) {
      let w = t.bridges[m],
        g = w.flat + w.run,
        x = w.w * 0.5,
        d = u - w.x,
        C = y - w.z;
      if (Math.abs(d) > g + x + 1 || Math.abs(C) > g + x + 1) continue;
      let { cos: z, sin: v } = h(w),
        k = d * z - C * v,
        M = d * v + C * z,
        T = f.x - w.x,
        A = f.z - w.z;
      if (f.bridge === m) {
        if (Math.abs(M) < w.flat - 0.1 && Math.abs(T * z - A * v) < x) {
          let R = Math.sign(k);
          p(Math.abs(k) - x + 0.38, -R * z, R * v);
        }
        continue;
      }
      if (f.y < w.h - 0.3) {
        let R = k - (k < 0 ? 0.45 - x : x - 0.45),
          I = M - (M < 0 ? 1 - w.flat : w.flat - 1);
        c(R, I, 0.95, -0.95, 0.95, z, v);
      }
      if (f.y >= w.h - 0.1) continue;
      let S = Math.abs(T * v + A * z);
      if (b && S > g - 1.6 && Math.abs(M) <= S && Math.abs(k) < x - 0.28)
        continue;
      let P = g - w.run * t.clamp((f.y + 2.25) / w.h, 0, 1),
        E = g - w.run * t.clamp((f.y + 0.25) / w.h, 0, 1);
      c(k, M, x + 0.68, M < 0 ? -E : P, M < 0 ? -P : E, z, v);
    }
    return o.depth !== 1 / 0;
  }
  let r = (f) => t.clamp(f, -t.LIMIT, t.LIMIT);
  function a(f) {
    let u = f.vx * o.nx + f.vz * o.nz;
    return (u < 0 && ((f.vx -= 1.12 * u * o.nx), (f.vz -= 1.12 * u * o.nz)), u);
  }
  function l(f) {
    let u = 0;
    for (; u < 8 && i(f, f.x, f.z, !1);)
      ((f.x = r(f.x + o.nx * (o.depth + 0.018))),
        (f.z = r(f.z + o.nz * (o.depth + 0.018))),
        a(f),
        u++);
    return u > 0;
  }
  function e(f, u) {
    l(f);
    let y = Math.max(1, Math.ceil((Math.hypot(f.vx, f.vz) * u) / 0.2)),
      b = u / y;
    for (let m = 0; m < y; m++) {
      let w = r(f.x + f.vx * b),
        g = r(f.z + f.vz * b);
      if (i(f, w, g, !0)) {
        let x = a(f);
        ((w = r(f.x + f.vx * b)),
          (g = r(f.z + f.vz * b)),
          i(f, w, g, !0) && ((w = f.x), (g = f.z)),
          f === t.me && x < -6 && (t.shake = 0.1));
      }
      ((f.x = w),
        (f.z = g),
        t.terrainStep(f, b),
        l(f),
        Math.abs(w) >= t.LIMIT && (f.vx *= 0.2),
        Math.abs(g) >= t.LIMIT && (f.vz *= 0.2));
    }
  }
  Object.assign(t, {
    moveKart: e,
    recoverKart: l,
    vehicleBarrier: (f, u, y) => i(f, u, y, !0),
  });
}
function Nt(t) {
  function o(r, a) {
    return r !== a && (t.mode === "ffa" || r.team !== a.team);
  }
  function n(r) {
    let a = 0,
      l = 1 / 0;
    for (let e of t.cars) {
      if (
        !o(r, e) ||
        handling.hidden(t, r, e) ||
        e.dead > 0 ||
        e.shield > 0 ||
        Math.abs((e.y || 0) - (r.y || 0)) > 1.2
      )
        continue;
      let f = t.dist(r, e),
        u = t.angle(Math.atan2(e.x - r.x, e.z - r.z) - r.a);
      if (f < 4 || f > 26 || Math.abs(u) > 0.12) continue;
      let y = r.a + u;
      t.rayWall(r.x, r.z, Math.sin(y), Math.cos(y), (r.y || 0) + 0.78, f) >=
        f - 0.1 &&
        Math.abs(u) < l &&
        ((a = u), (l = Math.abs(u)));
    }
    return t.clamp(a, -0.08, 0.08);
  }
  function h(r, a = !1) {
    if (r.cd > 0 || r.dead > 0 || r.emp > 0) return;
    r.ammo === 0 && ((r.weapon = "Blaster"), (r.ammo = 1 / 0));
    let l = r.weapon,
      e = l === "Scatter" ? [-0.2, -0.1, 0, 0.1, 0.2] : [0];
    handling.attack(r);
    r.shotsFired += e.length;
    for (let f of e) {
      let u =
          r.a + f + (a ? n(r) : 0) + (l === "Rapid" ? t.rnd(-0.025, 0.025) : 0),
        y = l === "Rocket" ? 29 : l === "Rapid" ? 56 : 48;
      t.shots.push({
        x: r.x + Math.sin(r.a) * 1.9,
        z: r.z + Math.cos(r.a) * 1.9,
        px: r.x,
        pz: r.z,
        y: (r.y || 0) + 0.78,
        a: u,
        v: y,
        life: l === "Rocket" ? 2.7 : 1.25,
        owner: r,
        damage:
          l === "Rocket" ? 60 : l === "Scatter" ? 13 : l === "Rapid" ? 11 : 20,
        kind: l,
      });
    }
    ((r.cd =
      l === "Rocket"
        ? 0.85
        : l === "Scatter"
          ? 0.65
          : l === "Rapid"
            ? 0.115
            : 0.27),
      Number.isFinite(r.ammo) && r.ammo--);
    for (let f = 0; f < 3; f++)
      t.fx.push({
        x: r.x + Math.sin(r.a) * 2,
        z: r.z + Math.cos(r.a) * 2,
        y: (r.y || 0) + 0.78,
        vx: Math.sin(r.a) * 3,
        vz: Math.cos(r.a) * 3,
        vy: 0,
        life: 0.12,
        color: "#fff2a0",
      });
    (t.sfx?.("weapon:" + l, r.x, r.z),
      r === t.me &&
        (t.sfx ||
          t.tone(
            l === "Rocket"
              ? 110
              : l === "Rapid"
                ? 480
                : l === "Scatter"
                  ? 180
                  : 360,
            l === "Rapid" ? 0.05 : 0.1,
            l === "Rocket" || l === "Scatter" ? "sawtooth" : "triangle",
          ),
        (t.shake = l === "Rocket" ? 0.16 : 0.04)));
  }
  function p(r) {
    if (
      t.weaponRules !== "all" ||
      r.dead > 0 ||
      r.trapCD > 0 ||
      r.emp > 0 ||
      !r.defAmmo
    )
      return !1;
    let a = r.x - Math.sin(r.a) * 2.8,
      l = r.z - Math.cos(r.a) * 2.8;
    return t.blocked(a, l, 0.3) ||
      Math.abs(a) > t.LIMIT ||
      Math.abs(l) > t.LIMIT
      ? !1
      : (handling.attack(r),
        t.traps.push({
          x: a,
          z: l,
          y: r.y || 0,
          kind: r.defense,
          owner: r,
          arm: 0.4,
          life: 12,
        }),
        t.traps.length > 32 && t.traps.shift(),
        r.defAmmo--,
        (r.trapCD = 2.5),
        r === t.me &&
          (t.notify(r.defense.toUpperCase() + " DEPLOYED"), t.tone(220, 0.12)),
        !0);
  }
  function c(r, a, l, e = 14, f = 0) {
    t.sfx?.(
      l === "#ffbd65"
        ? "wreck"
        : l === "#ff8d45" || l === "#ffb75a"
          ? "explosion"
          : l === "#c6a0ff"
            ? "emp"
            : "impact",
      r,
      a,
    );
    for (let u = 0; u < e; u++) {
      let y = t.rnd(0, t.TAU),
        b = t.rnd(2, 12);
      t.fx.push({
        x: r,
        z: a,
        y: f + t.rnd(0.3, 1.7),
        vx: Math.sin(y) * b,
        vz: Math.cos(y) * b,
        vy: t.rnd(1, 5),
        life: t.rnd(0.25, 0.8),
        color: l,
      });
    }
  }
  function i(r, a, l, e = !1, ram = false) {
    if (r.dead > 0 || r.shield > 0) return !1;
    let f = Math.min(handling.damage(t, r, l, a, e, ram), r.hp);
    if (
      ((r.hp -= f),
      (l.damageDone += f),
      t.overdrive && It(l, f * 0.38),
      e && l.shotsHit++,
      (r.attackers[l.i] = t.elapsed),
      (r.damageSeq = (r.damageSeq || 0) + 1),
      (r.attackX = l.x),
      (r.attackZ = l.z),
      r === t.me && (t.damageTimer = 1.25),
      (l.hitSeq = (l.hitSeq || 0) + 1),
      t.floaters.push({ x: r.x, z: r.z, y: 2.6 + (r.y || 0), n: a, t: 0.8 }),
      l === t.me && ((t.hitMarker = 0.32), t.tone(820, 0.055, "sine", 0.025)),
      r === t.me && ((t.hitFlash = 0.2), t.tone(90, 0.12, "square", 0.025)),
      r.hp <= 0)
    ) {
      ((r.hp = 0),
        (r.dead = 2.2),
        handling.interrupt(r),
        (r.boosting = !1),
        (r.speed = 0),
        (r.vx = 0),
        (r.vz = 0),
        r.d++,
        bt(t, l, r),
        l.k++);
      for (let [u, y] of Object.entries(r.attackers)) {
        let b = t.cars.find((m) => m.i === Number(u));
        b && b !== l && o(b, r) && t.elapsed - y <= 8 && b.assists++;
      }
      for (let u of t.flags)
        u.carrier === r.i &&
          ((u.carrier = -1), (u.x = r.x), (u.z = r.z), (u.drop = 12));
      (t.feed.unshift({ text: l.name + " \u25B8 " + r.name, t: 5 }),
        (t.feed = t.feed.slice(0, 4)),
        t.mode !== "ffa" && t.objective === "dm" && t.scores[l.team]++,
        c(r.x, r.z, "#ffbd65", 30, r.y || 0),
        l === t.me &&
          (t.notify(
            l.streak >= 3
              ? "KILL STREAK \xD7" + l.streak
              : "ELIMINATED " + r.name.toUpperCase(),
          ),
          t.tone(650, 0.22)),
        r === t.me &&
          (t.notify("WRECKED \xB7 RESPAWNING"),
          t.tone(58, 0.3, "sawtooth", 0.05)));
    }
  }
  Object.assign(t, {
    enemy: o,
    assistAngle: n,
    fire: h,
    deployTrap: p,
    explode: c,
    damage: i,
  });
}
function Ot(t, o, n, h, p) {
  let c = p && !t.airborne ? Math.min(12, Math.max(0, -h)) : 0,
    i = (t.speed - n) / Math.max(0.001, o),
    r = t.airborne ? 0 : Math.max(-0.069, Math.min(0.044, i * 0.00155));
  t.loadPitch =
    (t.loadPitch || 0) + (r - (t.loadPitch || 0)) * Math.min(1, o * 10);
  let a = t.airborne ? 0.052 : 0,
    l = t.travel || 0,
    e = (t.springV || 0) - c * 0.29;
  ((e += ((a - l) * 245 - 16 * e) * o),
    (l += e * o),
    (l < -0.123 || l > 0.075) &&
      ((l = Math.max(-0.123, Math.min(0.075, l))), (e *= 0.2)),
    (t.travel = l),
    (t.springV = e));
}
function qt(t) {
  function o(h, p, c, i, r, a = !1, predict = !1) {
    const tune = handling.profile(t, h);
    let l = h.speed,
      e = h.vy,
      f = h.airborne;
    h.steer = c;
    let u = Math.hypot(h.vx || 0, h.vz || 0),
      y = Math.sin(h.a) * (h.vx || 0) + Math.cos(h.a) * (h.vz || 0),
      b = a && u > 2,
      m = b && Math.abs(c) > 0.15;
    ((h.driftKick = Math.max(0, (h.driftKick || 0) - r)),
      h.handbrake &&
        !a &&
        (h.driftCharge >= 0.45 &&
          ((h.driftKick = 0.8),
          (h.nitro = Math.min(100, h.nitro + 12)),
          !predict && h === t.me && t.notify("DRIFT BOOST")),
        (h.driftCharge = 0)),
      (h.handbrake = a),
      m &&
        u > 4 &&
        (h.driftCharge = Math.min(1.1, h.driftCharge + r * Math.abs(c))));
    let w = i && h.nitro > 1 && p > 0 && !b,
      g = h.oil > 0,
      x = t.onIce(h),
      d = t.onSteam(h),
      C = (w ? 25 : h.driftKick > 0 ? 21 : 15) * (d ? 0.58 : 1) * tune.speed,
      z = (g ? 0.75 : x ? (m ? 1.4 : 2.4) : m ? 3.5 : 10) * tune.grip,
      v = p >= 0 ? p * C : p * 8;
    ((h.boosting = w || h.driftKick > 0),
      (h.spin = (h.spin + u * r * 2.3) % t.TAU),
      w
        ? (h.nitro = Math.max(0, h.nitro - 34 * r))
        : (h.nitro = Math.min(100, h.nitro + (m ? 22 : 10) * r)),
      b && (v = m ? Math.min(5.5, Math.max(0, p) * 6) : 0));
    let k = m
      ? 4.8
      : (0.95 + Math.min(1, u / 6) * 1.5) / (1 + Math.max(0, u - 13) * 0.045);
    (g ? (k *= 0.55) : x && (k *= 0.82),
      (h.a = t.angle(h.a + c * (y < -0.5 && !m ? -1 : 1) * r * k * tune.turn)));
    let M = b
      ? 7
      : p
        ? Math.sign(v) !== Math.sign(y) && Math.abs(y) > 1
          ? 10
          : w || h.driftKick > 0
            ? 5
            : 3.1
        : 2;
    y += (v - y) * Math.min(1, r * M * (p > 0 && !b ? tune.accel : 1));
    let T = Math.cos(h.a) * (h.vx || 0) - Math.sin(h.a) * (h.vz || 0);
    if (
      ((T *= Math.exp(-z * r)),
      h.dash > 0
        ? (y = 30)
        : h.clock > 0 && p > 0 && !b && (y += (24 - y) * Math.min(1, r * 6)),
      (h.vx = Math.sin(h.a) * y + Math.cos(h.a) * T),
      (h.vz = Math.cos(h.a) * y - Math.sin(h.a) * T),
      (h.speed = y),
      (h.slip = T),
      t.moveKart(h, r),
      Ot(h, r, l, e, f),
      predict)
    )
      return;
    if (
      t.settings.quality !== "low" &&
      h.y - t.groundAt(h.x, h.z) < 0.1 &&
      (Math.abs(T) > 2 || (b && u > 5)) &&
      Math.random() < r * 18
    ) {
      for (let A of [-0.88, 0.88]) {
        let S = t.local(h, A, -1.15);
        t.marks.push({ x: S[0], z: S[1], a: h.a, t: t.elapsed });
      }
      t.marks.length > 180 && t.marks.splice(0, t.marks.length - 180);
    }
    (w || h.driftKick > 0 || (a && Math.abs(T) > 1.5)) &&
      Math.random() < r * 20 &&
      t.fx.push({
        x: h.x - Math.sin(h.a) * 1.6,
        z: h.z - Math.cos(h.a) * 1.6,
        y: 0.3 + (h.y || 0),
        vx: 0,
        vz: 0,
        vy: 0.2,
        life: 0.35,
        color: w || h.driftKick > 0 ? "#66eaff" : "#a9b5c4",
      });
  }
  function n() {
    return t.spectating || t.portrait || t.interrupted || document.hidden
      ? { t: 0, s: 0, b: !1, f: !1, d: !1, assist: !1 }
      : {
          t: t.clamp(
            (t.keys.KeyW || t.keys.ArrowUp ? 1 : 0) -
              (t.keys.KeyS || t.keys.ArrowDown ? 1 : 0) -
              t.touch.y,
            -1,
            1,
          ),
          s: t.clamp(
            (((t.keys.KeyD || t.keys.ArrowRight ? 1 : 0) -
              (t.keys.KeyA || t.keys.ArrowLeft ? 1 : 0) +
              t.touch.x) *
              t.settings.sensitivity) /
              100,
            -1,
            1,
          ),
          b: !!(t.keys.ShiftLeft || t.keys.ShiftRight || t.touch.boost),
          f: !!(t.keys.Space || t.touch.fire),
          d: !!(t.keys.ControlLeft || t.keys.ControlRight || t.touch.drift),
          trap: !!(t.keys.KeyE || t.touch.trap),
          assist: !!(!t.matchCompetitive && t.touchDevice && t.settings.assist),
        };
  }
  Object.assign(t, { drive: o, control: n });
}
function Ut(t) {
  let o = 45,
    n = new Uint8Array(o * o),
    h = new Int16Array(o * o),
    p = new Int16Array(o * o),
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
  }
  function l(m, w) {
    let g = r(m, w);
    if (n[g]) return g;
    let x = 1 / 0;
    for (let d = 0; d < n.length; d++)
      if (n[d]) {
        let C = (m - c(d)) ** 2 + (w - i(d)) ** 2;
        C < x && ((g = d), (x = C));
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
      let v = p[z],
        k = v % o;
      for (let M = 0; M < 8; M++) {
        let T = v + f[M];
        !n[T] ||
          h[T] >= 0 ||
          Math.abs((T % o) - k) > 1 ||
          (M > 3 && (!n[v + ((T % o) - k)] || !n[T - ((T % o) - k)])) ||
          ((h[T] = v), (p[d++] = T));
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
          ((m.way = u(m, w)), (m.think = 0.22 + m.i * 0.013)),
        m.way || w);
  }
  function b(m, w) {
    let g,
      x = 1 / 0;
    for (let P of t.cars) {
      if (P.dead > 0 || !t.enemy(m, P) || handling.hidden(t, m, P)) continue;
      let E = (m.x - P.x) ** 2 + (m.z - P.z) ** 2;
      E < x && ((x = E), (g = P));
    }
    handling.bot(t, m, x);
    if (!g) {
      t.drive(m, 0.5, 0.5, !1, w);
      return;
    }
    let d,
      C = 196;
    if (m.weapon === "Blaster" && x > 144)
      for (let P of t.crates) {
        if (P.t > 0 || Math.abs(m.y - P.y) >= 1.2) continue;
        let E = (m.x - P.x) ** 2 + (m.z - P.z) ** 2;
        E < C && ((C = E), (d = P));
      }
    let z =
        t.objectiveGoal(m) ||
        (m.weapon === "Blaster" && d && t.dist(m, g) > 12 ? d : g),
      v = y(m, z, w),
      k = t.angle(Math.atan2(v.x - m.x, v.z - m.z) - m.a),
      M = t.dist(m, g),
      T = t.difficulty === "hard" ? 1 : t.difficulty === "easy" ? 0.4 : 0.72,
      A =
        t.objective === "dom" &&
        t.dist(m, z) < 3 &&
        m.y - t.groundAt(m.x, m.z) < 1.2,
      S = t.vehicleBarrier(
        m,
        m.x + Math.sin(m.a) * 2.2,
        m.z + Math.cos(m.a) * 2.2,
      );
    if (
      ((m.stuck =
        !A && Math.hypot(m.vx, m.vz) < 1.4 && S ? (m.stuck || 0) + w : 0),
      m.stuck > 0.4 &&
        ((m.stuck = 0),
        (m.escape = 0.52),
        (m.ai = k < 0 ? -1 : 1),
        (m.think = 0)),
      m.escape > 0)
    )
      ((m.escape -= w), t.drive(m, -0.84, -m.ai, !1, w));
    else {
      let P = Math.abs(k) > 0.72 || S,
        E = A
          ? 0
          : S
            ? 0.23
            : Math.abs(k) > 1.5
              ? 0.33
              : P
                ? 0.55
                : 0.72 + T * 0.23;
      t.drive(
        m,
        E,
        t.clamp(k * 2.25, -1, 1),
        !P && T > 0.8 && M > 23 && v === z,
        w,
        Math.abs(k) > 1.15 && T > 0.6,
      );
    }
    (m.defAmmo > 0 &&
      M < 8 &&
      Math.abs(t.angle(Math.atan2(g.x - m.x, g.z - m.z) - m.a)) > 2.4 &&
      Math.random() < w * 2 * T &&
      t.deployTrap(m),
      !(m.style === 2 && m.specialTime > 1 && M > 7) &&
        M < 34 &&
        Math.abs(t.angle(Math.atan2(g.x - m.x, g.z - m.z) - m.a)) <
          0.14 + T * 0.12 &&
        Math.random() < w * (4 + T * 13) &&
        t.fire(m));
  }
  Object.assign(t, {
    makeGrid: a,
    nearestNode: l,
    sight: e,
    routePoint: u,
    steerGoal: y,
    bot: b,
  });
}
function Jt(t) {
  function o(c, i, r, a, l, e) {
    let f = e;
    for (let u of t.obstacles) {
      if (l >= u[4] + 0.1) continue;
      let y = 0,
        b = f;
      for (let [m, w, g, x] of [
        [c, r, u[0] - u[2] / 2 - 0.15, u[0] + u[2] / 2 + 0.15],
        [i, a, u[1] - u[3] / 2 - 0.15, u[1] + u[3] / 2 + 0.15],
      ])
        if (Math.abs(w) < 1e-8) {
          if (m < g || m > x) {
            y = 1 / 0;
            break;
          }
        } else {
          let d = (g - m) / w,
            C = (x - m) / w;
          ((y = Math.max(y, Math.min(d, C))),
            (b = Math.min(b, Math.max(d, C))));
        }
      y <= b && y >= 0 && (f = Math.min(f, y));
    }
    for (let u of t.ramps) {
      let y = t.bridgeLocal(u, c, i),
        b = r * Math.cos(u.a) - a * Math.sin(u.a),
        m = r * Math.sin(u.a) + a * Math.cos(u.a),
        w = -u.l + 2 * u.l * t.clamp((l - 0.06) / u.h, 0, 1);
      if (l > u.h + 0.06) continue;
      let g = 0,
        x = f;
      for (let [d, C, z, v] of [
        [y.u, b, -u.w / 2, u.w / 2],
        [y.v, m, w, u.l],
      ])
        if (Math.abs(C) < 1e-8) {
          if (d < z || d > v) {
            g = 1 / 0;
            break;
          }
        } else {
          let k = (z - d) / C,
            M = (v - d) / C;
          ((g = Math.max(g, Math.min(k, M))),
            (x = Math.min(x, Math.max(k, M))));
        }
      g <= x && g >= 0 && (f = Math.min(f, g));
    }
    for (let [u, y] of [
      [c, r],
      [i, a],
    ])
      if (Math.abs(y) > 1e-8) {
        let b = ((y > 0 ? t.LIMIT + 2 : -t.LIMIT - 2) - u) / y;
        b >= 0 && (f = Math.min(f, b));
      }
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
  Object.assign(t, { rayWall: o, rayEnemy: n });
}
// The dedicated runtime sends state only. Guest presentation lives in app/client.js.
function te(t) {
  let ss = 0;
  function o(p) {
    let c = performance.now();
    if (c - t.lastPing > 2e3) {
      t.lastPing = c;
      for (let a of t.peers.values())
        ((a.pingStamp = Math.round(c)),
          t.send(a.conn, { type: "ping", stamp: Math.round(c) }));
      let r = [...t.peers.values()].map((a) => a.rtt).filter(Number.isFinite);
      t.ping = r.length ? Math.max(...r) : null;
    }
    if (((t.netClock += p), t.netClock < 0.05 && t.active)) return;
    t.netClock %= 0.05;
    let i = {
      type: "state",
      stateSeq: ++ss,
      ...(handling.supported(t)
        ? {
            specialState: t.cars.map((c) =>
              c.specialCD > 0
                ? [
                    Math.ceil((c.specialTime || 0) * 1000),
                    Math.ceil(c.specialCD * 1000),
                    Math.ceil((c.revealTime || 0) * 1000),
                  ]
                : null,
            ),
          }
        : {}),
      ...(t.overdrive
        ? {
            abilityState: t.cars.map((c) => [
              Math.round((c.energy || 0) * 10) / 10,
              Math.round((c.dash || 0) * 1000) / 1000,
              Math.round((c.pulse || 0) * 1000) / 1000,
              Math.round((c.clock || 0) * 1000) / 1000,
              c.abilitySerial || 0,
              c.lastAbility || "",
            ]),
          }
        : {}),
      cars: t.cars.map((r) => ({
        i: r.i,
        team: r.team,
        name: r.name,
        x: r.x,
        z: r.z,
        a: r.a,
        y: r.y,
        pitch: r.pitch,
        bank: r.bank || 0,
        airborne: !!r.airborne,
        travel: Math.round((r.travel || 0) * 1e3) / 1e3,
        loadPitch: Math.round((r.loadPitch || 0) * 1e3) / 1e3,
        roll: r.roll,
        rampId: r.rampId,
        bridge: r.bridge,
        style: r.style,
        speed: r.speed,
        spin: r.spin,
        steer: r.steer,
        boosting: r.boosting,
        handbrake: r.handbrake,
        hp: r.hp,
        k: r.k,
        d: r.d,
        damageDone: r.damageDone,
        shotsFired: r.shotsFired,
        shotsHit: r.shotsHit,
        assists: r.assists,
        captures: r.captures,
        holdTime: r.holdTime,
        dead: r.dead,
        shield: r.shield,
        nitro: r.nitro,
        weapon: r.weapon,
        ammo: Number.isFinite(r.ammo) ? r.ammo : -1,
        color: r.color,
        hitSeq: r.hitSeq || 0,
        damageSeq: r.damageSeq || 0,
        attackX: r.attackX,
        attackZ: r.attackZ,
        defense: r.defense,
        defAmmo: r.defAmmo,
        trapCD: r.trapCD,
        oil: r.oil,
        emp: r.emp,
      })),
      traps: t.traps.map((r) => ({
        x: r.x,
        z: r.z,
        y: r.y,
        kind: r.kind,
        arm: r.arm,
        life: r.life,
      })),
      crates: t.crates.map((r) => r.t),
      shots: t.shots
        .slice(0, 110)
        .map((r) => ({ x: r.x, z: r.z, y: r.y, a: r.a, kind: r.kind })),
      fx: t.fx.slice(-40),
      flags: t.flags,
      zones: t.zones,
      scores: t.scores,
      time: t.time,
      elapsed: t.elapsed,
      feed: t.feed,
      floaters: t.floaters.slice(0, 20),
      ended: !t.active,
    };
    for (let r of i.cars)
      for (let k of [
        "x",
        "y",
        "z",
        "a",
        "pitch",
        "bank",
        "roll",
        "speed",
        "spin",
        "steer",
        "attackX",
        "attackZ",
        "nitro",
        "shield",
        "dead",
        "oil",
        "emp",
        "trapCD",
      ])
        Number.isFinite(r[k]) && (r[k] = Math.round(r[k] * 1000) / 1000);
    for (let r of i.shots)
      for (let k of ["x", "y", "z", "a"])
        Number.isFinite(r[k]) && (r[k] = Math.round(r[k] * 100) / 100);
    for (let r of t.peers.values()) {
      if (r.spectator) {
        t.send(r.conn, i);
        continue;
      }
      const car = t.cars[r.slot];
      if (!car) continue;
      const prediction = { ack: car.inputAck || 0, held: car.heldTicks || 0 };
      for (const k of [
        "vx",
        "vy",
        "vz",
        "driftKick",
        "driftCharge",
        "springV",
        "dash",
        "clock",
      ])
        prediction[k] = Number.isFinite(car[k])
          ? Math.round(car[k] * 1000) / 1000
          : 0;
      t.send(r.conn, {
        ...i,
        human: t.humanMatch,
        medals: Mt(car.run),
        prediction,
      });
    }
  }
  t.broadcastState = o;
  t.resetNetworkPrediction = () => {
    ss = 0;
  };
}
function createSimulation(config, players, clock = () => performance.now()) {
  const els = new Map(),
    doc = {
      hidden: false,
      querySelector: () => ({ dataset: { mode: config.mode } }),
    };
  // Lt and qt read document from their own module scope; querySelector is needed only during synchronous start.
  document.querySelector = doc.querySelector;
  const values = {
    nickname: "Server",
    objective: config.objective,
    maxHealth: config.maxHealth,
    weaponRules: config.weaponRules,
    arena: config.map,
    difficulty: config.difficulty,
    duration: config.duration,
  };
  const t = {
    authoritative: true,
    specialVersion: config.special === 1 && !config.competitive ? 1 : 0,
    classVersion: config.classes === 1 && !config.competitive ? 1 : 0,
    $: (id) => {
      if (!els.has(id))
        els.set(id, {
          value: String(values[id] ?? ""),
          style: {},
          dataset: {},
        });
      return els.get(id);
    },
    TAU: Math.PI * 2,
    clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
    rnd: (a, b) => a + Math.random() * (b - a),
    dist: (a, b) => Math.hypot(a.x - b.x, a.z - b.z),
    angle: (x) => Math.atan2(Math.sin(x), Math.cos(x)),
    colors: [
      "#5abdfd",
      "#ff6578",
      "#a7ed66",
      "#bc91ff",
      "#ffd15a",
      "#ff9762",
      "#5ff4cf",
      "#d7e2ec",
      "#ffabdc",
      "#80d0aa",
      "#a6bdfd",
      "#dfcbaf",
    ],
    cam: { x: 0, y: 0, z: 0, a: 0 },
    cars: [],
    crates: [],
    shots: [],
    fx: [],
    marks: [],
    flags: [],
    zones: [],
    remoteInputs: new Map(),
    peers: new Map(),
    rematchVotes: new Set(),
    role: "host",
    hostTeam: 0,
    abilitiesEnabled: config.abilities === true,
    competitive: config.competitive,
    kartChoice: 0,
    spectating: false,
    settings: { quality: "low", sensitivity: 100 },
    LIMIT: 44,
    clearControls: noop,
    resetAwards: noop,
    setHidden: noop,
    prepareForge: noop,
    loadSky: noop,
    drawPlan: noop,
    wake: noop,
    size: noop,
    tone: noop,
    updateCamera: noop,
    finish: () => {
      t.active = false;
    },
    send: (conn, msg) => conn?.send?.(msg),
  };
  Pt(t);
  Lt(t);
  Ht(t);
  jt(t);
  Ft(t);
  Nt(t);
  qt(t);
  Ut(t);
  Jt(t);
  te(t);
  for (const p of players) {
    t.peers.set(p.id, {
      slot: p.slot,
      name: p.name,
      style: p.style,
      conn: p.conn,
      spectator: !!p.spectator,
    });
    if (!p.spectator)
      t.remoteInputs.set(p.slot, {
        t: 0,
        s: 0,
        b: false,
        f: false,
        d: false,
        trap: false,
        at: clock(),
        seq: 0,
      });
  }
  t.start();
  t.me = null;
  t.humanMatch =
    !!config.competitive &&
    players.filter((p) => !p.spectator).length === t.cars.length;
  // The owner is an ordinary remote player, including slot zero.
  return t;
}
module.exports = { createSimulation, K };
